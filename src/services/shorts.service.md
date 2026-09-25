# Shorts Service (`shorts.service.ts`)

## Overview & Architecture

The `ShortsService` is the core orchestrator for transforming finalized 16:9 long-form video projects into 9:16 vertical Reels and YouTube Shorts. It bridges the REST API layer, the database models (`ShortsProject`, `ShortsClip`), local AI inference engines (Whisper ASR and Lemonade LLM), and the CPU FFmpeg media rendering pipelines.

---

## Service Responsibilities

1. **Project Initiation**: Validates existence of the parent `VideoProject` and creates initial `ShortsProject` records with `status: PENDING`.
2. **Audio Transcription**: Extracts sample-accurate word timestamps (`[start - end] word`) from the parent video's audio using embedded local Whisper ONNX inference.
3. **LLM Viral Discovery (Multi-Segment Mix & Match)**: Constructs targeted prompts for the local Lemonade LLM to discover 30–60s clips, explicitly empowering it to mix and match multiple non-contiguous segments from anywhere in the video (e.g. hook injection from late climax, fluff/tangent removal, non-chronological storytelling) for maximum viewer retention.
4. **LLM Verification Pass**: Audits discovered candidate shorts against the source transcript for timestamp sanity, narrative flow, and verbatim matching.
5. **Database Population**: Parses resilient JSON responses and generates child `ShortsClip` entries.
6. **Segment Carving & 9:16 Center-Cropping**: Cuts segments from the master 1440p/1080p video, applies Lanczos center-crop scaling to 1080x1920, and stitches multi-segment clips via FFmpeg.
7. **Safe-Zone Subtitle Burning**: Invokes `burnVerticalShortSubtitles` to burn dynamic per-word highlighted captions with a bottom margin of 440px to clear mobile UI clutter.
8. **Cascading State Management**: Tracks clip-level and project-level lifecycles, marking the parent `ShortsProject` as `COMPLETED` when all child clips finish.

---

## Core Methods

### `createShortsProject(videoProjectId: number)`
* **Input**: ID of an existing `VideoProject`.
* **Output**: Newly created `ShortsProject` in `PENDING` state.
* **Validation**:
  * Throws an error if `videoProjectId` is non-positive or does not exist in the database.
  * Resolves the export directory (`storage/assets/project_<id>`).

### `processPendingShortsProject(shortsProjectId: number)`
Executes the Phase 1 extraction and LLM discovery pass within `WorkerDaemon`:
1. **Transcribe**: Reconstructs ground-truth word timestamps directly from `VideoPart` records (`getTranscriptFromVideoParts`) when available; otherwise falls back to `extractWordTimestamps` on `stitched_audio.mp3` or video master.
2. **Phase Lock**: Verifies that the GPU environment is set to `LLM` via `gpuCoordinator.ensurePhaseEnvironment("LLM")`.
3. **LLM Discovery (Multi-Segment Mix & Match)**: Prompts the Lemonade LLM with the word-timestamped transcript. The LLM is instructed to extract 3–7 candidate shorts, with full creative freedom to combine 1 to 4 segments from anywhere in the video (e.g. injecting a late-video climax quote as the opening hook, removing awkward tangents) while maintaining a natural spoken narrative flow.
4. **Verification Pass**: Prompts the LLM with the candidate JSON and transcript to audit timestamps, verify narrative coherence of the spliced segments, and guarantee verbatim transcript integrity.
5. **JSON Extraction**: Uses `parseOrRepairShortsJson` to safely extract structured JSON from raw LLM completions, stripping Markdown code fences or trailing conversational text.
6. **Persistence**: Creates child `ShortsClip` records (`status: PENDING`) and updates `ShortsProject` to `CLIPS_IN_PROGRESS`.

### `refineWordBoundaryLocally(mediaPath, targetWord, approxTime, mode)`
Probes a localized audio slice (< 10 seconds) using FFmpeg and Whisper Small to identify the millisecond-exact physical acoustic start or end time of a target word directly in the compiled master video. Bypasses the 0.7s–1.0s chunking/striding drift that accumulates when transcribing long videos (> 5 minutes) via `@xenova/transformers`.

### `snapSegmentsToGroundTruth(segments, allWords, mediaPath?)`
Snaps raw LLM candidate segment timestamps to exact word-level ground-truth boundaries from the master video transcript, permanently preventing missing words and trailing extra words:
1. **Verbatim Sequence Alignment**: Matches segment text against normalized ground-truth tokens with $\ge 70\%$ verbatim match ratio.
2. **Plosive / Vocal Attack Pre-roll Safety Buffer**: Starts 0.15s–0.25s before the first spoken word into pre-speech silence, ensuring human speech vocal attacks and AAC packet alignment (23.2ms) do not clip leading consonants.
3. **Silence-Aware Terminal Trimming**: For the short's final segment (or non-contiguous cuts), uses FFmpeg `silencedetect=noise=-30dB:d=0.08` around the boundary to identify the true acoustic silence pause preceding the next sentence/chapter in the master video, setting the cut point to the exact midpoint of that silence. If no silence gap is detected, falls back to a 0.50s acoustic pullback before `nextWord.start`.
4. **Local Acoustic Micro-Refinement**: When `mediaPath` is provided, automatically runs `refineWordBoundaryLocally` for the first word and last word of non-contiguous segments, finding exact acoustic physical boundaries and shifting `matchedWords` so both the cut audio and burned subtitle cues are 100% synchronized with millisecond accuracy.
5. **Parity Word Slicing**: Binds `matchedWords` directly to each segment, guaranteeing 100% audio-subtitle sync with zero trailing words bleeding in from subsequent sentences.

### `carveAndStitchClip(shortsClipId: number)`
Executes the CPU FFmpeg segment carving, stitching, and subtitle pass in `ShortsClipWorker`:
1. **Source Video Resolution**: Resolves `stitched_video_1440p.mp4` (or `stitched_video.mp4` / `stitched_video_480p.mp4`).
2. **Silence-Aware Snapping**: Evaluates `snapSegmentsToGroundTruth` with the master video to clamp terminal boundaries into silence.
3. **Crop & Scale Math**: Cuts segments using exact timestamps and center-crops 16:9 widescreen to 9:16 vertical full HD:
   $$\text{crop} = 2 \times \lfloor \frac{ih \times 9}{32} \rfloor : ih : 2 \times \lfloor \frac{iw - ow}{4} \rfloor : 0$$
   $$\text{scale} = 1080 \times 1920 \quad (\text{flags=lanczos})$$
4. **Concatenation**: If the short comprises multiple segments, writes an absolute path file list and concatenates them with the FFmpeg concat demuxer (`-f concat -safe 0`).
5. **Subtitle Burning**: Slices exact relative word timestamps directly from matched words and burns ASS subtitles with dynamic per-word highlight captions (`burnVerticalShortSubtitles`).
6. **Completion**: Updates `ShortsClip` to `COMPLETED` and checks sibling clips; if all are completed, sets `ShortsProject.status = COMPLETED`.

---

## File System & Storage Structure

All output files are saved under the parent project's asset directory in a dedicated `shorts/` subdirectory:

```text
storage/assets/project_<id>/shorts/
├── clip_<clipId>_seg_0.mp4           # Individual carved segment (temp)
├── clip_<clipId>_concat_list.txt     # Concat demuxer file list (temp)
├── clip_<clipId>_raw_9x16.mp4        # Stitched vertical video without subtitles
├── clip_<clipId>_subtitled.mp4       # Final production video with burned captions
├── clip_<clipId>_subtitles.ass       # Dynamic word-highlight ASS subtitle file
└── clip_<clipId>_subtitles.srt       # Standard clean YouTube SRT subtitle file
```

---

## Resilient JSON Parsing (`parseOrRepairShortsJson`)

LLM responses often include Markdown wrappers (````json ... ````) or leading/trailing conversational text. `parseOrRepairShortsJson` provides multi-stage fallback parsing:
1. Strips triple-backtick Markdown code blocks.
2. Direct `JSON.parse` attempt.
3. Regex extraction of outermost brackets (`[...]` or `{...}`).
4. If an object with a `shorts` or `clips` array is returned, extracts the inner array.
5. If parsing fails, throws a descriptive error to prompt the retry loop.

---

## Verification & Unit Testing

The `ShortsService` is covered by comprehensive unit tests in [src/services/shorts.service.test.ts](file:///e:/Video%20creation/src/services/shorts.service.test.ts):
* Project creation with valid and invalid IDs.
* Whisper audio file resolution precedence.
* LLM candidate discovery, verification pass, and child clip creation.
* FFmpeg center-crop filter string generation and execution.
* Multi-segment concat demuxer handling.
* Cascading project completion logic.
