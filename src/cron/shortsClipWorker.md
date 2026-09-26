# Shorts Clip Worker (`shortsClipWorker.ts`)

## Overview & Purpose

The `ShortsClipWorker` is a dedicated, persistent background daemon designed to process pending `ShortsClip` records. It operates independently from the primary `WorkerDaemon`, utilizing CPU FFmpeg threads to perform video cropping, scaling, concatenation, and subtitle burning without contending for single-GPU VRAM or blocking generation pipelines (TTS, VideoGen, Upscaling).

---

## Architectural Role & Hardware Decoupling

In the single-GPU architecture of this platform:
* **GPU-Heavy Workloads**: Model loading and generation phases (LLM, TTS, ComfyUI MiniMax H3, FlashHead, AI Super-Resolution) are strictly serialized and coordinated by `WorkerDaemon` through `GpuCoordinator`.
* **CPU-Bound Shorts Rendering**: Carving 9:16 center-crops, concatenating clips with the FFmpeg demuxer, and burning ASS subtitles using `libass` are strictly CPU and RAM bound. By delegating these operations to `ShortsClipWorker`, short-form video generation proceeds continuously in the background without evicting models or pausing long-form generation pipelines.

```mermaid
flowchart TD
    subgraph PrimaryWorker ["Primary WorkerDaemon (Single-GPU)"]
        PendingProj["PENDING ShortsProject"] --> Transcribe["Whisper Word Timestamps"]
        Transcribe --> LockLLM["gpuCoordinator.ensurePhaseEnvironment('LLM')"]
        LockLLM --> LLMGen["Lemonade LLM Discovery & Verification"]
        LLMGen --> CreateClips["Insert PENDING ShortsClip Records"]
    end

    subgraph IndependentWorker ["ShortsClipWorker (CPU-Bound / Independent Daemon)"]
        CreateClips -.-> PollDB["Poll Next PENDING ShortsClip\n(Every 3s, Lock-Free)"]
        PollDB --> Carve["FFmpeg 9:16 Center-Crop & Carve Segments"]
        Carve --> Concat["FFmpeg Concat Demuxer"]
        Concat --> BurnSubs["burnVerticalShortSubtitles\n(PlayResX: 1080, PlayResY: 1920, MarginV: 440)"]
        BurnSubs --> MarkComplete["Update ShortsClip (COMPLETED)"]
        MarkComplete --> CheckAll{"All Clips for Project Finished?"}
        CheckAll -- "Yes" --> CloseProj["Update ShortsProject (COMPLETED)"]
        CheckAll -- "No" --> WaitMore["Await Remaining Sibling Clips"]
    end
```

---

## Daemon Lifecycle & Polling Mechanics

### 1. Polling Interval
* The daemon executes an asynchronous loop every **3,000ms (3 seconds)** by default (`intervalMs`).
* If a clip is processed, the loop immediately checks for additional pending work without delaying.

### 2. Auto-Recovery of Stuck Tasks
Before querying for new tasks, the worker checks for clips that may have stalled due to an ungraceful server termination or process crash:
* Any clip with status `CARVING_IN_PROGRESS` or `BURNING_SUBTITLES_IN_PROGRESS` that has not updated for more than **10 minutes** is automatically reset to `PENDING`.

### 3. Retry Limits & Backoff Cooldown
* If rendering fails, `ShortsClip.retries` is incremented.
* The clip enters a **2-minute backoff cooldown** (`RETRY_COOLDOWN_MS = 120_000`).
* Clips exceeding **3 retries** (`MAX_RETRIES = 3`) are permanently marked `FAILED` with an error message in `lastError`.

---

## Processing Workflow

For each eligible `ShortsClip`:
1. **Transition to `CARVING_IN_PROGRESS`**:
   Atomically updates the database to prevent duplicate processing by parallel workers.
2. **Segment Carving & Cropping**:
   * Evaluates the short's segment list (`clip.segments`).
   * For each segment, cuts the exact time range (`-ss <start> -t <duration>`) from `stitched_video_1440p.mp4` (or master fallback).
   * Applies the even-pixel 9:16 centering filter chain:
     ```bash
     crop='2*trunc(ih*9/32)':'ih':'2*trunc((iw-ow)/4)':0,scale=1080:1920:flags=lanczos
     ```
   * Enforces AAC 192kbps audio encoding (`-c:a aac -b:a 192k`).
3. **Multi-Segment Concatenation**:
   * If the clip contains $>1$ segment, intermediate clips are stitched using FFmpeg's concat demuxer (`-f concat -safe 0`).
   * Saves the intermediate vertical video to `storage/assets/project_<id>/shorts/clip_<id>_raw_9x16.mp4`.
4. **Transition to `BURNING_SUBTITLES_IN_PROGRESS`**:
   Updates status to reflect the active subtitle pass.
5. **Vertical Safe-Zone Subtitle Burning**:
   * Calls `burnVerticalShortSubtitles` with `aspectRatio: "9:16"`, `style: "shorts-box"`, and `highlightWords: true`.
   * Positions subtitles at `MarginV: 440` (safely clear of YouTube Shorts and Instagram Reels native app UI overlays).
   * Generates `clip_<id>_subtitled.mp4`, `clip_<id>_subtitles.ass`, and `clip_<id>_subtitles.srt`.
6. **Completion & Project Cascading**:
   * Updates `ShortsClip.status = COMPLETED`, saving `videoPath`, `rawVideoPath`, and `subtitlesPath`.
   * Checks if any sibling clips in the parent `ShortsProject` are still unfinished.
   * If all clips have reached `COMPLETED`, marks `ShortsProject.status = COMPLETED`.

---

## Worker Server Integration & Graceful Shutdown

Integrated directly into the dedicated Worker Server ([src/worker.ts](file:///e:/Video%20creation/src/worker.ts)):
```typescript
import { shortsClipWorker } from "./cron/shortsClipWorker";
import { workerDaemon } from "./cron/worker";

// On worker server startup (npm run dev:worker or npm run start:worker):
workerDaemon.start();
shortsClipWorker.start();

// On SIGINT / SIGTERM graceful shutdown:
export const gracefulWorkerShutdown = async () => {
  shortsClipWorker.stop();
  workerDaemon.stop();
  await disconnectDb();
  process.exit(0);
};
```

---

## Verification & Unit Testing

The worker is verified by unit tests in [src/cron/shortsClipWorker.test.ts](file:///e:/Video%20creation/src/cron/shortsClipWorker.test.ts):
* Stuck clip auto-recovery (>10 minutes).
* Retry backoff enforcement and max-retry failure locking.
* Successful carving and subtitle burning pipeline flow.
* Graceful start and stop state handling.
