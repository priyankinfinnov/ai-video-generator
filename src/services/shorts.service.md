# Shorts Service (`shorts.service.ts`)

## Overview & Architecture

The `ShortsService` is the core orchestrator for transforming finalized 16:9 long-form video projects into 9:16 vertical Reels and YouTube Shorts. It bridges the REST API layer, the database models (`ShortsProject`, `ShortsClip`), local AI inference engines (Whisper ASR and Lemonade LLM), and the CPU FFmpeg media rendering pipelines.

---

## Service Responsibilities

1. **Project Initiation**: Validates existence of the parent `VideoProject` and creates initial `ShortsProject` records with `status: PENDING`.
2. **Audio Transcription**: Extracts sample-accurate word timestamps (`[start - end] word`) from the parent video's audio using embedded local Whisper ONNX inference.
3. **LLM Viral Discovery**: Constructs targeted prompts for the local Lemonade LLM to identify high-retention 30–60s segments with strong curiosity hooks.
4. **LLM Verification Pass**: Audits discovered candidate shorts against the source transcript for timestamp sanity, chronological order, and verbatim matching.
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
1. **Transcribe**: Resolves the best available audio file (`stitched_audio.mp3` or video master) and calls `extractWordTimestamps` from [whisperTranscriber.ts](file:///e:/Video%20creation/src/utils/whisperTranscriber.ts).
2. **Phase Lock**: Verifies that the GPU environment is set to `LLM` via `gpuCoordinator.ensurePhaseEnvironment("LLM")`.
3. **LLM Discovery**: Prompts the Lemonade LLM with the word-timestamped transcript, instructing it to find 30–60 second segments with compelling hooks.
4. **Verification Pass**: Prompts the LLM with the candidate JSON and transcript to audit timestamps, verify chronological ordering, and guarantee verbatim transcript integrity.
5. **JSON Extraction**: Uses `parseOrRepairShortsJson` to safely extract structured JSON from raw LLM completions, stripping Markdown code fences or trailing conversational text.
6. **Persistence**: Creates child `ShortsClip` records (`status: PENDING`) and updates `ShortsProject` to `CLIPS_IN_PROGRESS`.

### `carveAndStitchClip(shortsClipId: number)`
Executes the CPU FFmpeg segment carving, stitching, and subtitle pass in `ShortsClipWorker`:
1. **Source Video Resolution**: Resolves `stitched_video_1440p.mp4` (or `stitched_video.mp4` / `stitched_video_480p.mp4`).
2. **Crop & Scale Math**: Cuts segments using exact timestamps and center-crops 16:9 widescreen to 9:16 vertical full HD:
   $$\text{crop} = 2 \times \lfloor \frac{ih \times 9}{32} \rfloor : ih : 2 \times \lfloor \frac{iw - ow}{4} \rfloor : 0$$
   $$\text{scale} = 1080 \times 1920 \quad (\text{flags=lanczos})$$
3. **Concatenation**: If the short comprises multiple non-contiguous segments, writes an absolute path file list and concatenates them with the FFmpeg concat demuxer (`-f concat -safe 0`).
4. **Subtitle Burning**: Auto-transcribes the carved vertical clip and burns ASS subtitles with `PlayResX: 1080, PlayResY: 1920, MarginV: 440` and dynamic word highlighting (`burnVerticalShortSubtitles`).
5. **Completion**: Updates `ShortsClip` to `COMPLETED` and checks sibling clips; if all are completed, sets `ShortsProject.status = COMPLETED`.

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
