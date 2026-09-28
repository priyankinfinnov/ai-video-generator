# Reels & YouTube Shorts Conversion Pipeline

This document provides a comprehensive operational guide and architectural reference for converting long-form AI videos into viral 9:16 vertical shorts for YouTube Shorts and Instagram Reels.

---

## 1. Pipeline Overview & Data Flow

```mermaid
flowchart TD
    API["POST /api/shorts-projects\n(videoProjectId, teamId)"] --> DB_Create["Create ShortsProject\n(status: PENDING)"]

    subgraph PrimaryWorker ["Primary WorkerDaemon in src/worker.ts (LLM Phase / Single-GPU)"]
        DB_Create --> CheckPending["Query PENDING ShortsProject"]
        CheckPending --> Transcribe["1. Whisper Speech Transcription\n(extractWordTimestamps -> wordTimestamps JSON)"]
        Transcribe --> GPU_Prep["2. GpuCoordinator.ensurePhaseEnvironment('LLM')\n(Stops TTS/ComfyUI/Upscaler, loads LLM)"]
        GPU_Prep --> LLM_Discover["3. LLM Candidate Discovery\n(Extracts 30-60s viral hooks with segments)"]
        LLM_Discover --> LLM_Verify["4. LLM Verification Pass\n(Audits timestamps, flow & verbatim parity)"]
        LLM_Verify --> PopulateClips["5. Insert ShortsClip records\n(status: PENDING)\nUpdate ShortsProject (CLIPS_IN_PROGRESS)"]
    end

    subgraph ClipWorker ["Dedicated ShortsClipWorker in src/worker.ts (Background Daemon)"]
        PopulateClips --> PollClip["6. Polls next PENDING ShortsClip"]
        PollClip --> ResolveMaster["7. Resolve master video\n(stitched_video_1440p.mp4 or stitched_video.mp4)"]
        ResolveMaster --> SmartReframe["8. CPU Smart Reframing & Carving\n(scripts/smart_reframe.py: YuNet 15% pad, DOUBLE_SPLIT, BLUR_STACK)"]
        SmartReframe --> FFmpegConcat["9. FFmpeg Concat Demuxer\n(Produces raw stitched 9:16 video)"]
        FFmpegConcat --> BurnVertSubs["10. 9:16 Vertical Subtitle Burner\n(PlayResX: 1080, PlayResY: 1920, MarginV: 440)"]
        BurnVertSubs --> CompleteShort["11. Update ShortsClip (COMPLETED)\nCheck if all clips done -> ShortsProject (COMPLETED)"]
    end
```

---

## 2. Database Models & Status Lifecycles

Managed via Prisma ([prisma/schema.prisma](file:///e:/Video%20creation/prisma/schema.prisma)).

### `ShortsProject` Lifecycle
* **`PENDING`**: Project created via REST API, awaiting worker pickup.
* **`TRANSCRIBING`**: Audio/video is being transcribed with local Whisper into word-level timestamps.
* **`SEGMENT_SEARCH_IN_PROGRESS`**: LLM is discovering 30–60s viral candidate shorts.
* **`VERIFYING`**: LLM is executing a verification pass against the source transcript.
* **`CLIPS_IN_PROGRESS`**: Verified shorts have been populated into `ShortsClip`, awaiting rendering.
* **`COMPLETED`**: All child `ShortsClip` records have reached `COMPLETED` status.
* **`FAILED`**: An unrecoverable error occurred (e.g. source media missing).

### `ShortsClip` Lifecycle
* **`PENDING`**: Short concept created, awaiting FFmpeg segment carving.
* **`CARVING_IN_PROGRESS`**: FFmpeg is carving 9:16 center-cropped segments and concatenating them.
* **`BURNING_SUBTITLES_IN_PROGRESS`**: Subtitles are being burned in the vertical safe zone.
* **`COMPLETED`**: Final subtitled vertical short is rendered and ready for publication.
* **`FAILED`**: Render failed (subject to automatic retry up to 3 times after a 2-minute cooldown).

---

## 3. REST API Reference

Mounted under `/api` ([src/routes/api.routes.ts](file:///e:/Video%20creation/src/routes/api.routes.ts)). All endpoints require Bearer JWT authentication (`authenticateJwt`) and verified team access (`requireTeamAccess`). Every request must supply `teamId` via request body, query parameter, or `X-Team-ID` header. All errors return `StandardErrorResponse` (`{ error, message, statusCode, details? }`).

### 1. Create Shorts Project
* **Endpoint**: `POST /api/shorts-projects`
* **Headers**: `Authorization: Bearer <token>`, `X-Team-ID: <teamId>` (optional if `teamId` in body)
* **Request Body**:
  ```json
  {
    "videoProjectId": 81,
    "teamId": 1
  }
  ```
* **Validation**:
  * `teamId` must belong to the authenticated user.
  * `videoProjectId` must be a positive integer belonging to the specified `teamId`.
  * The referenced `VideoProject` must exist and have finalized assets (`stitched_audio.mp3` or `stitched_video_1440p.mp4`).
* **Response** (`201 Created`):
  ```json
  {
    "shortsProject": {
      "id": 1,
      "teamId": 1,
      "videoProjectId": 81,
      "status": "PENDING",
      "exportDirectory": "storage/assets/project_81",
      "createdAt": "2026-09-24T17:30:00.000Z",
      "updatedAt": "2026-09-24T17:30:00.000Z"
    }
  }
  ```

### 2. List Shorts Projects
* **Endpoint**: `GET /api/shorts-projects?teamId=1&videoProjectId=81&page=1&limit=20`
* **Response** (`200 OK`):
  Returns a paginated list of `ShortsProject` records with standard envelope:
  ```json
  {
    "data": [...],
    "pagination": {
      "page": 1,
      "pageSize": 20,
      "totalCount": 5,
      "totalPages": 1,
      "hasNextPage": false,
      "hasPrevPage": false
    }
  }
  ```

### 3. Get Shorts Project Details
* **Endpoint**: `GET /api/shorts-projects/:id?teamId=1`
* **Response** (`200 OK`):
  Returns the `ShortsProject` along with its parent `VideoProject` and child `ShortsClip` array.

### 4. Delete Shorts Project
* **Endpoint**: `DELETE /api/shorts-projects/:id?teamId=1`
* **Response** (`200 OK`):
  ```json
  {
    "message": "Shorts project deleted successfully"
  }
  ```

### 5. List Generated Shorts Clips for Project
* **Endpoint**: `GET /api/shorts-projects/:id/clips?teamId=1&page=1&limit=20`
* **Response** (`200 OK`):
  Returns a paginated list of child `ShortsClip` records for the specified project.

### 6. Get Individual Shorts Clip
* **Endpoint**: `GET /api/shorts-clips/:id?teamId=1`
* **Response** (`200 OK`):
  Returns clip status, segment timestamps, title, virality reason, and local video paths (`videoPath`, `rawVideoPath`, `subtitlesPath`).

---

## 4. Local Whisper Speech Transcription & Ground-Truth Alignment

1. **Audio Source Selection & Cache Invalidation**:
   Checks for the highest quality available audio track in `storage/assets/project_<id>/`:
   * `stitched_video_1440p.mp4`
   * `stitched_video.mp4`
   * `stitched_video_480p.mp4`
   * `stitched_audio.mp3`
   * Cached transcript (`master_video_transcript.json`): Automatically validated against `config.WHISPER_MODEL` (`Xenova/whisper-small`). If the cached model does not match the active model, the cache is automatically invalidated and re-transcribed to maintain timestamp precision.
2. **ONNX Whisper Pipeline**:
   * Uses `@xenova/transformers` (`Xenova/whisper-small` by default, configurable via `WHISPER_MODEL`) via `extractWordTimestamps` ([whisperTranscriber.ts](file:///e:/Video%20creation/src/utils/whisperTranscriber.ts)).
   * Extracts sample-accurate word boundaries: `{ word: string, start: number, end: number, probability: number }`.
3. **Structured Formatting**:
   * Chunks words into readable sentence segments with second timestamps:
     ```text
     [0.00s - 3.40s] If you wake up tired every single morning...
     [3.50s - 7.20s] here is the counter-intuitive biological reason why.
     ```
   * Saved directly to `ShortsProject.transcript` for LLM candidate extraction and verification pass.

### Acoustic Boundary Micro-Refinement & Drift Elimination
When transcribing long-form continuous audio (5–10 minutes), `@xenova/transformers` processes audio in 30-second overlapping chunks with 4-second strides. Across 10–15 chunk boundaries, small striding alignment errors accumulate into a **+0.7s to +1.0s forward timestamp drift** at late positions in the master video.

To achieve 100% acoustic perfection on all cuts:
1. **Local Boundary Probing (`refineWordBoundaryLocally`)**:
   Instead of blindly trusting the drifted master transcript, `snapSegmentsToGroundTruth` runs a rapid, localized probe (< 10s audio slice) using FFmpeg and Whisper Small around the candidate start and end points directly from the compiled video file. Because a snippet under 10 seconds fits entirely into a single unchunked Whisper inference window, the resulting word timestamps are physically sample-accurate to within 10–20 milliseconds.
2. **Plosive / Vocal Attack Pre-roll**:
   Human speech acoustic energy (especially plosive onsets like "N", "D", "W", "B") begins 150–250ms before the peak energy detected by speech-to-text models. Furthermore, FFmpeg AAC audio packet seeking aligns to 1024-sample frames (~23.2ms). The pipeline provides up to **0.20s pre-roll** into pre-speech silence, ensuring the leading syllable is never clipped.
3. **Strict Terminal Silence Clamping**:
   For the final segment (or non-contiguous cuts), the end boundary is clamped into acoustic silence between the last word of the short and the first word of the following master sentence, enforcing the strict safety invariant:
   $$\text{candidateEnd} \le \text{nextWordStart} - 0.08\text{s}$$
   This guarantees that trailing words or stray opening phonemes from subsequent sentences are never heard.
4. **Synchronized Subtitle Shift**:
   When acoustic refinement shifts the physical cut boundary (`start_time`), all word timestamps in `matchedWords` are adjusted by the exact measured delta:
   $$\Delta = \text{exactStart} - \text{firstWord.start}$$
   This guarantees that dynamic word-highlighting subtitle cues in `.ass` and `.srt` remain 100% synchronized with the physical cut audio.

---

## 5. Single-GPU LLM Candidate Discovery & Verification

To avoid single-GPU VRAM conflicts, all LLM calls are coordinated through `WorkerDaemon` in Phase 1 (`gpuCoordinator.ensurePhaseEnvironment("LLM")`):

### Candidate Discovery Prompt & Multi-Segment Mix & Match
The discovery prompt instructs the Lemonade LLM to act as an elite viral content strategist and retention editor. It is explicitly empowered to **mix and match multiple segments** from across the entire video:

* **Multi-Segment Composition**: Each short can consist of 1 to 4 distinct segments spliced together.
* **Mix-and-Match Flexibility**: Segments do NOT need to follow strict chronological order. The LLM can pull a climactic moment, shocking statement, or high-energy quote from later in the video (e.g. at 04:30) to serve as Segment 1 (the 0–3 second hook), then transition to Segment 2 (e.g. at 00:45) for setup/context, and Segment 3 (e.g. at 05:10) for the payoff or lesson.
* **Fluff & Tangent Removal**: The LLM can splice multiple non-contiguous segments to eliminate dead air, awkward pauses, or rambling tangents between high-value statements.
* **Spoken Narrative Flow**: Spliced segments must flow naturally and grammatically when heard consecutively, sounding like a seamless spoken thought.
* **Target Duration**: Total combined duration across all segments in the clip must be between 30 and 60 seconds (minimum 20s, maximum 60s).
* **Word Boundary Precision**: Every segment's `start_time` and `end_time` must align with exact word boundaries in the transcript (never cutting off words mid-syllable).
* **Transcript Parity**: `shorts_transcript` must equal the exact concatenated text of all `segment_transcript`s in playback order.

### Verification Audit Prompt
* Audits proposed candidate JSON against the source timestamped transcript.
* Verifies multi-segment coherence: confirms that spliced segments create a compelling, cohesive story arc with high viewer retention.
* Verifies numerical timestamp sanity (`start_time < end_time`, no self-overlapping segments within the clip).
* Confirms verbatim transcript matching and repairs minor drift.
* Checks total duration bounds (20s to 60s) and filters out non-viable candidates.
* Auto-repairs JSON output via `parseOrRepairShortsJson` to prevent syntax failures.

---

## 6. FFmpeg 9:16 Video Carving & Aspect Ratio Mechanics

### The Aspect Ratio Challenge
Long-form master videos are 16:9 widescreen (e.g. 2560x1440 QHD or 1920x1080 Full HD). Shorts require 9:16 vertical video.

### Centering Math & Even-Pixel Dimensions
In YUV420p video encoding, odd dimensions or odd crop offsets cause macroblock artifacts or encoder failures. The pipeline enforces even dimensions and even offsets:

* **Cropped Width**: $W_{crop} = 2 \times \lfloor \frac{ih \times 9}{32} \rfloor$
* **Cropped Height**: $H_{crop} = ih$
* **Centering X-Offset**: $X_{offset} = 2 \times \lfloor \frac{iw - W_{crop}}{4} \rfloor$
* **Y-Offset**: $0$

### Content-Aware Smart Reframing (`scripts/smart_reframe.py`)
Rather than blindly center-cropping all frames, the pipeline executes content-aware analysis on CPU using OpenCV Zoo models:
1. **Face & Person Tracking (`YuNet`) with 15% Bounding Box Padding**: Detects the speaker's horizontal position with sensitive confidence (0.40) to catch side-profiles, tilted, or moving faces. Estimates the subject's upper-body bounding box across the shot and applies **15% padding** to provide natural breathing room and prevent cramped crops. Includes boundary checks strictly clamping offsets within $[0, video\_w - crop\_w]$ to avoid exceeding the screen dimensions, and applies a **2% deadband** so centered subjects maintain broadcast stability without jitter.
2. **True Two-Up Split Screen Layout (`DOUBLE_SPLIT`)**: When BOTH a presenter AND wide external slide/screen content are detected simultaneously on separate parts of the screen, splits into a true two-up vertical layout where **each section has its own unique content without duplication**:
   * **Top section (1080x960)**: Crops tightly around the **PRESENTER only** (`topCropX`, `topCropY`, `topCropW`, `topCropH`) with 15% headroom padding.
   * **Bottom section (1080x960)**: Crops the **EXTERNAL CONTENT / SLIDE only** (`bottomCropX`, `bottomCropY`, `bottomCropW`, `bottomCropH`) with subtle darkened blur backing to guarantee no speaker duplication.
3. **Wide Screen / Slide Detection (`BLUR_STACK`)**: When wide text/diagrams span $>35\%$ of screen width across $\ge 2$ lines without a presenter on screen, triggers **Blurred Stack Mode** so full-screen graphics are never cut off.
4. **Shot Boundary Reset & Over-Fragmentation Prevention**: Detects genuine scene transitions (`diff > 0.18`, face scale jump, or face position jump $> 16\%$ width). Enforces a minimum shot length of $\ge 1.2$s (3 sample frames at 2.5 sample fps) to prevent walking motion, panning, or rotating animations from creating micro-cuts with jumping coordinates or strobe flicker.

### Dynamic FFmpeg Filter Chains

#### A. Smart / Centered Subject Crop (`mode: CROP`)
```bash
-vf "crop='2*trunc(ih*9/32)':'ih':'${cropX}':0,scale=1080:1920:flags=lanczos"
```

#### B. Double Split Screen (`mode: DOUBLE_SPLIT`)
```bash
-filter_complex "[0:v]crop=${topCropW}:${topCropH}:${topCropX}:${topCropY},scale=1080:960:flags=lanczos[top];[0:v]crop=${bottomCropW}:${bottomCropH}:${bottomCropX}:${bottomCropY},scale=1080:960:force_original_aspect_ratio=decrease[bot_fg];[0:v]crop=${bottomCropW}:${bottomCropH}:${bottomCropX}:${bottomCropY},scale=1080:960:force_original_aspect_ratio=increase,crop=1080:960,boxblur=20:5,eq=brightness=-0.15[bot_bg];[bot_bg][bot_fg]overlay=(W-w)/2:(H-h)/2[bottom];[top][bottom]vstack=inputs=2[outv]" -map "[outv]"
```

#### C. Blurred Background Stack (`mode: BLUR_STACK`)
```bash
-vf "split[v1][v2];[v1]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=25:5,eq=brightness=-0.15[bg];[v2]scale=1080:-2[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2-100"
```

1. **Resolution Transformations**:
   * For **2560x1440** (1440p): Crops center or target $810 \times 1440$, then scales via Lanczos to standard Full HD vertical **1080x1920**.
   * For **1920x1080** (1080p): Crops center or target $608 \times 1080$, then scales via Lanczos to **1080x1920**.
2. **Segment-Level Unbroken Continuous Audio Carving**:
   * Inside each candidate segment `i`, speech is delivered as an unbroken thought. Audio is extracted from the source video in **one single continuous pass** (`-vn -c:a aac -b:a 192k`) from `seg.start_time` to `seg.end_time`, never sliced across internal visual shots.
   * Visual shots within that segment are rendered video-only (`-an`) and joined losslessly with `-c:v copy`.
   * Video and unbroken audio are muxed together for each segment.
3. **Seamless Multi-Segment Concatenation**: When stitching multiple segments together into the raw vertical clip, intermediate segment files are concatenated with `-c:v copy -c:a aac -b:a 192k`. Re-encoding audio at segment boundaries ensures sample-accurate PCM joining without dropped AAC priming frames or audible boundary jumps.


---

## 7. Vertical Subtitle Burning & Platform Safe Zones

Standard 16:9 subtitles cannot be applied directly to 9:16 vertical video because:
1. **Geometric Distortion**: A standard 1920x1080 ASS canvas (`PlayResX: 1920, PlayResY: 1080`) squishes text horizontally by $0.56\times$ and stretches it vertically by $1.78\times$ on a vertical video.
2. **Platform UI Clutter**: YouTube Shorts and Instagram Reels display channel names, descriptions, sound titles, and like/comment buttons across the bottom 25% of the screen. Subtitles placed at `marginV: 28` or `marginV: 65` are completely hidden behind UI controls.

### Vertical Subtitle Configuration (`burnVerticalShortSubtitles`)
* **ASS Canvas Geometry**:
  ```text
  PlayResX: 1080
  PlayResY: 1920
  ```
* **Safe-Zone Vertical Margin**:
  `MarginV: 440` (positions subtitles in the lower-middle third, safely above all platform UI buttons and caption overlays).
* **Cue Pacing**:
  `maxWordsPerCue: 4`, `maxDurationPerCue: 2.2s` (high-velocity, punchy mobile captions).
* **Dynamic Highlighting**:
  Highlights the exact spoken word in vibrant yellow (`&H0000FFFF&`) with a bold dark box or outline.
* **Auto-Transcription on Stitched Clip**:
  Auto-transcribes the stitched 9:16 short with Whisper to guarantee sample-accurate word alignment across segment cut points.

---

## 8. Dedicated Background Worker (`ShortsClipWorker`)

Located at [src/cron/shortsClipWorker.ts](file:///e:/Video%20creation/src/cron/shortsClipWorker.ts):

* **Loop Interval**: Ticks every 3 seconds (configurable via `this.intervalMs`).
* **Workload Isolation**: Runs independently from `WorkerDaemon`. FFmpeg CPU encoding does not lock or conflict with GPU VRAM.
* **Auto-Recovery**: Recovers tasks stuck in `CARVING_IN_PROGRESS` or `BURNING_SUBTITLES_IN_PROGRESS` for >10 minutes, resetting status to `PENDING`.
* **Retry Backoff**: Failed clips back off for 2 minutes and retry up to 3 times before locking in `FAILED` status.
* **Lifecycle**: Automatically started inside the dedicated background worker server ([src/worker.ts](file:///e:/Video%20creation/src/worker.ts), launched via `npm run dev:worker`) and gracefully stopped on `SIGINT` / `SIGTERM`. The REST API HTTP server (`src/server.ts`) operates purely statelessly without background worker loops.

---

## 9. Storage Layout

Generated assets are organized hierarchically under the parent video project's asset directory:

```text
storage/assets/project_<id>/
├── stitched_video_1440p.mp4          # Master long-form 1440p video
├── stitched_audio.mp3                # Full voiceover audio track
└── shorts/                           # Output directory for vertical reels
    ├── clip_1_raw_9x16.mp4           # Carved & stitched vertical video (no subs)
    ├── clip_1_subtitled.mp4          # Final 1080x1920 video with burned subtitles
    ├── clip_1_subtitles.ass          # Dynamic word-highlight ASS subtitles
    └── clip_1_subtitles.srt          # Standard YouTube SRT subtitles
```
