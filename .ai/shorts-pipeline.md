# Reels & YouTube Shorts Conversion Pipeline

This document provides a comprehensive operational guide and architectural reference for converting long-form AI videos into viral 9:16 vertical shorts for YouTube Shorts and Instagram Reels.

---

## 1. Pipeline Overview & Data Flow

```mermaid
flowchart TD
    API["POST /api/shorts-projects\n(videoProjectId)"] --> DB_Create["Create ShortsProject\n(status: PENDING)"]

    subgraph PrimaryWorker ["Primary WorkerDaemon (LLM Phase / Single-GPU)"]
        DB_Create --> CheckPending["Query PENDING ShortsProject"]
        CheckPending --> Transcribe["1. Whisper Speech Transcription\n(extractWordTimestamps -> wordTimestamps JSON)"]
        Transcribe --> GPU_Prep["2. GpuCoordinator.ensurePhaseEnvironment('LLM')\n(Stops TTS/ComfyUI/Upscaler, loads LLM)"]
        GPU_Prep --> LLM_Discover["3. LLM Candidate Discovery\n(Extracts 30-60s viral hooks with segments)"]
        LLM_Discover --> LLM_Verify["4. LLM Verification Pass\n(Audits timestamps, flow & verbatim parity)"]
        LLM_Verify --> PopulateClips["5. Insert ShortsClip records\n(status: PENDING)\nUpdate ShortsProject (CLIPS_IN_PROGRESS)"]
    end

    subgraph ClipWorker ["Dedicated ShortsClipWorker (Background Daemon)"]
        PopulateClips --> PollClip["6. Polls next PENDING ShortsClip"]
        PollClip --> ResolveMaster["7. Resolve master video\n(stitched_video_1440p.mp4 or stitched_video.mp4)"]
        ResolveMaster --> FFmpegCrop["8. FFmpeg 9:16 Center-Crop & Carve\n(crop='2*trunc(ih*9/32)':'ih'..., scale=1080:1920)"]
        FFmpegCrop --> FFmpegConcat["9. FFmpeg Concat Demuxer\n(Produces raw stitched 9:16 video)"]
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

Mounted under `/api` ([src/routes/api.routes.ts](file:///e:/Video%20creation/src/routes/api.routes.ts)):

### 1. Create Shorts Project
* **Endpoint**: `POST /api/shorts-projects`
* **Request Body**:
  ```json
  {
    "videoProjectId": 81
  }
  ```
* **Validation**:
  * `videoProjectId` must be a positive integer.
  * The referenced `VideoProject` must exist.
* **Response** (`201 Created`):
  ```json
  {
    "shortsProject": {
      "id": 1,
      "videoProjectId": 81,
      "status": "PENDING",
      "exportDirectory": "storage/assets/project_81",
      "createdAt": "2026-09-24T17:30:00.000Z",
      "updatedAt": "2026-09-24T17:30:00.000Z"
    }
  }
  ```

### 2. Get Shorts Project Details
* **Endpoint**: `GET /api/shorts-projects/:id`
* **Response** (`200 OK`):
  Returns the `ShortsProject` along with its parent `VideoProject` and child `ShortsClip` array.

### 3. List Shorts Projects
* **Endpoint**: `GET /api/shorts-projects?videoProjectId=81`
* **Response** (`200 OK`):
  Returns an array of `ShortsProject` records ordered by creation date descending.

### 4. Get Individual Shorts Clip
* **Endpoint**: `GET /api/shorts-clips/:id`
* **Response** (`200 OK`):
  Returns clip status, segment timestamps, title, virality reason, and local video paths (`videoPath`, `rawVideoPath`, `subtitlesPath`).

---

## 4. Local Whisper Speech Transcription

1. **Audio Source Selection**:
   Checks for the highest quality available audio track in `storage/assets/project_<id>/`:
   * `stitched_audio.mp3` (fastest)
   * `stitched_video_1440p.mp4`
   * `stitched_video.mp4`
   * `stitched_video_480p.mp4`
2. **ONNX Whisper Pipeline**:
   * Uses `@xenova/transformers` (`Xenova/whisper-tiny`) via `extractWordTimestamps` ([whisperTranscriber.ts](file:///e:/Video%20creation/src/utils/whisperTranscriber.ts)).
   * Extracts sample-accurate word boundaries: `{ word: string, start: number, end: number }`.
3. **Structured Formatting**:
   * Chunks words into readable sentence segments with second timestamps:
     ```text
     [0.00s - 3.40s] If you wake up tired every single morning...
     [3.50s - 7.20s] here is the counter-intuitive biological reason why.
     ```
   * Saved directly to `ShortsProject.transcript` for LLM auditing and review.

---

## 5. Single-GPU LLM Candidate Discovery & Verification

To avoid single-GPU VRAM conflicts, all LLM calls are coordinated through `WorkerDaemon` in Phase 1 (`gpuCoordinator.ensurePhaseEnvironment("LLM")`):

### Candidate Discovery Prompt
* **Duration**: 30 to 60 seconds per short (minimum 20s, maximum 60s).
* **Hook**: Pattern interrupt or curiosity gap in the first 3 seconds.
* **Standalone Value**: Full thought or story arc requiring no prior context.
* **Chronological Ordering**: Segments within each short must appear in non-decreasing order (`seg[i].end_time <= seg[i+1].start_time`).
* **Verbatim Parity**: The concatenation of `segment_transcript`s must exactly match `shorts_transcript`.

### Verification Audit Prompt
* Audits proposed candidate JSON against the source transcript.
* Verifies numerical timestamp sanity (`start_time < end_time`, no segment overlaps).
* Confirms verbatim transcript matching and repairs minor drift.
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

### FFmpeg Filter Chain
```bash
-vf "crop='2*trunc(ih*9/32)':'ih':'2*trunc((iw-ow)/4)':0,scale=1080:1920:flags=lanczos"
```

1. **Resolution Transformations**:
   * For **2560x1440** (1440p): Crops center $810 \times 1440$, then scales via Lanczos to standard Full HD vertical **1080x1920**.
   * For **1920x1080** (1080p): Crops center $608 \times 1080$, then scales via Lanczos to **1080x1920**.
2. **Audio Sync**: Audio is copied or re-encoded to AAC 192kbps (`-c:a aac -b:a 192k`) with exact start (`-ss`) and duration (`-t`) bounds.
3. **Multi-Segment Concatenation**: If a short consists of multiple non-contiguous segments, intermediate clips are concatenated via the FFmpeg concat demuxer (`-f concat -safe 0`).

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
* **Lifecycle**: Automatically started on server boot in [src/index.ts](file:///e:/Video%20creation/src/index.ts) and gracefully stopped on `SIGINT` / `SIGTERM`.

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
