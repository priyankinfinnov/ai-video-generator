# Background Worker Daemon & GPU Coordinator Documentation

This directory contains the background execution system and hardware orchestration logic responsible for executing video generation projects on single-GPU setups without hardware resource contention or out-of-memory (OOM) failures.

---

## 1. Architecture Overview

The background processing system runs as an independent daemon process ([src/worker.ts](file:///e:/Video%20creation/src/worker.ts), started via `npm run dev:worker` or `npm run start:worker`), completely decoupled from the REST API server ([src/server.ts](file:///e:/Video%20creation/src/server.ts)).

It consists of two primary services working together:

1. **`WorkerDaemon` ([worker.ts](file:///e:/Video%20creation/src/cron/worker.ts))**: A background worker loop that processes video projects step-by-step through database status tracking. It schedules tasks, maintains phase stickiness, recovers stuck/failed tasks, and triggers video stitching upon project completion.
2. **`GpuCoordinator` ([gpuCoordinator.ts](file:///e:/Video%20creation/src/cron/gpuCoordinator.ts))**: A single-GPU resource manager that coordinates Docker containers (Fish Speech TTS, ComfyUI MiniMax H3) and local Lemonade Server model loads/unloads (LLM, ImageGen) dynamically based on the current pipeline phase.

```mermaid
flowchart TD
    WorkerDaemon["WorkerDaemon (worker.ts)"] -->|Requests Phase Prep| GpuCoordinator["GpuCoordinator (gpuCoordinator.ts)"]
    GpuCoordinator -->|Stop/Start| Docker["Docker Containers\n(Fish Speech / ComfyUI / FlashHead)"]
    GpuCoordinator -->|Load/Unload| Lemonade["Lemonade Server\n(LLM / ImageGen Models)"]
    WorkerDaemon -->|Phase 1: LLM| LLMTask["Script Gen / Chapter Split / Video Planning"]
    WorkerDaemon -->|Phase 2: TTS| TTSTask["Audio Generation (Fish Speech)"]
    WorkerDaemon -->|Phase 3: ImageGen| ImageGenTask["Image Asset Generation (Lemonade)"]
    WorkerDaemon -->|Phase 4: VideoGen| VideoGenTask["Video Asset Generation (ComfyUI)"]
    WorkerDaemon -->|Phase 5: FlashHead| FlashHeadTask["Talking Head Video (FlashHead)"]
    WorkerDaemon -->|All Assets Done| Stitcher["FFmpeg Stitcher (stitched_video.mp4 480p)"]
    Stitcher -->|Status: UPSCALING_PENDING| WorkerDaemon
    WorkerDaemon -->|Phase 6: Upscaling| UpscaleTask["AI 2x RealESRGAN + 1.5x Lanczos (ComfyUI Docker)"]
    UpscaleTask -->|Status: COMPLETED| FinalMaster["Final 1440p Master Export"]
```

---

## 2. GPU Coordinator ([gpuCoordinator.ts](file:///e:/Video%20creation/src/cron/gpuCoordinator.ts))

`GpuCoordinator` handles single-GPU VRAM isolation by dynamically switching environments between 6 distinct pipeline phases (`LLM`, `TTS`, `IMAGEGEN`, `VIDEOGEN`, `FLASHHEAD`, `UPSCALING`).

### Pipeline Phases & Hardware State

| Phase | Docker Containers | Lemonade Models Loaded | Description |
| :--- | :--- | :--- | :--- |
| **`LLM`** | Stops `fish-speech-s2pro`, `comfyui_minimax_h3_api`, `comfyui_flashhead_api` | `config.LLM_MODEL` (unloads all other models) | Executes script generation, chapter splitting, video asset planning, and prompt generation. |
| **`TTS`** | Starts `fish-speech-s2pro` (verifies HTTP health); Stops ComfyUI containers | Unloads **all** Lemonade models | Synthesizes voiceover audio using Fish Speech S2 Pro with persona voice cloning. |
| **`IMAGEGEN`** | Stops `fish-speech-s2pro`, `comfyui_minimax_h3_api`, `comfyui_flashhead_api` | `config.IMAGEGEN_MODEL` (unloads all other models) | Synthesizes 16:9 widescreen image assets via Lemonade Server. |
| **`VIDEOGEN`** | Starts `comfyui_minimax_h3_api` (verifies HTTP health); Stops TTS & FlashHead | Unloads **all** Lemonade models | Generates video assets using ComfyUI MiniMax H3 workflow. |
| **`FLASHHEAD`** | Starts `comfyui_flashhead_api` (verifies HTTP health); Stops TTS & MiniMax | Unloads **all** Lemonade models | Generates talking head video clips using ComfyUI SoulX FlashHead workflow. |
| **`UPSCALING`** | Starts `comfyui_minimax_h3_api` (verifies HTTP health); Stops TTS & FlashHead | Unloads **all** Lemonade models | Executes high-throughput 2x AI super-resolution (RealESRGAN_x2plus) + inline 1.5x Lanczos scaling to 1440p via `scripts/upscale_video.py`. |

### Health Check & Polling Mechanics
- **Recursive Polling**: Every 10 seconds (`POLL_INTERVAL_MS = 10000`), up to 30 attempts (5 minutes max timeout per transition).
- **Health Verification**:
  - Container health checked via HTTP endpoints (`TTS_API_URL`, `COMFYUI_API_URL`, `COMFYUI_FLASHHEAD_API_URL`).
  - Model load verification via Lemonade Server `/api/v1/health` and `/v1/models`.
- **Mock Mode**: Bypasses container operations when `MOCK_AI=true` or `NODE_ENV=test`.

---

## 3. Worker Daemon ([worker.ts](file:///e:/Video%20creation/src/cron/worker.ts))

`WorkerDaemon` continuously runs a background tick loop (`processTick`) to process task queues step-by-step.

### Loop Execution Rules
1. **Single-GPU Task Isolation**: Executes strictly **1 task per tick** to prevent concurrent GPU workload overlaps.
2. **Phase Stickiness (Thrashing Prevention)**: Checks pending tasks for the currently active phase first (`UPSCALING` -> `VIDEOGEN` -> `FLASHHEAD` -> `IMAGEGEN` -> `TTS` -> `LLM`) to complete entire batches before switching models/containers.
3. **Sequential Fallback Order**:
   - **Phase 1 (LLM)**: Process `PENDING` projects -> `VIDEO_PLANNING_PENDING` projects -> Assets missing prompts.
   - **Phase 2 (TTS)**: Process pending/retryable `VideoPart` audio generation (`aud_001.mp3`).
   - **Phase 3 (ImageGen)**: Process pending/retryable `VideoPartAsset` image generation (`img_001.png`).
   - **Phase 4 (VideoGen)**: Process pending/retryable `VideoPartAsset` video generation (`vid_001_1.mp4`).
   - **Phase 5 (FlashHead)**: Process pending/retryable `VideoPartAsset` talking head generation.
   - **Phase 6 (Upscaling)**: Process pending/retryable projects in `UPSCALING_PENDING`.
   - **Phase 7 (Subtitle Burning)**: Process pending/retryable projects in `BURNING_SUBTITLES_PENDING`.

### Failure Recovery & Thresholds
- **Stuck Task Threshold (`STUCK_THRESHOLD_MS`)**: `10 minutes`. Tasks stuck in `GENERATING` state for >10m are auto-recovered.
- **Retry Cooldown (`FAILED_COOLDOWN_MS`)**: `2 minutes`. Failed tasks back off for 2 minutes before retrying.
- **Maximum Retries (`MAX_RETRIES`)**: `3`. After 3 failed attempts, task stays in `FAILED` state.

---

## 4. Post-Generation Completion, Stitching, Upscaling & Subtitle Pipeline

When all audio parts and video/image assets for a project reach `COMPLETED` status (`checkProjectCompletion`):

### Step A: Automated Video Stitching
1. Invokes `FFmpegStitcher.stitchProjectVideo(projectId, projectAssetDir)` to generate base 480p output variants:
   - `stitched_video_480p.mp4`: Base full video with 100% TTS voiceover (guaranteed input source for upscaler).
   - `stitched_video_only_480p.mp4`: Base 480p visual track with audio stripped.
   - `stitched_video.mp4` / `stitched_video_only.mp4`: Default ready-to-play copies for media players.
   - `stitched_audio.mp3`: Concatenated voiceover audio track.
2. Records aggregate execution metrics:
   - `totalAudioGenSec`: Sum of TTS audio generation time across all parts.
   - `totalVideoGenSec`: Sum of visual asset generation time across all assets.
3. **Project Status Transition**:
   - For `AUDIOBOOK` projects: Marks `status = COMPLETED`.
   - For video projects (`FULL_AI_GENERATED_VIDEO`, `TALKING_HEAD_VIDEO`): Transitions `status = UPSCALING_PENDING`.

### Step B: Post-Stitch AI 1440p Upscaling (Phase 6)
1. `WorkerDaemon` queries projects in `UPSCALING_PENDING`, transitions status to `UPSCALING_IN_PROGRESS`.
2. `GpuCoordinator` prepares Phase `UPSCALING` (ensures `video_upscaler_api` container is active and running).
3. Invokes `FFmpegStitcher.upscaleProjectVideo(projectId, projectAssetDir)` which executes `scripts/upscale_video.py` inside the `video_upscaler_api` container:
   - Always reads immutable base file `stitched_video_480p.mp4` as input (100% idempotent; prevents re-upscaling 1440p).
   - Runs `realesr-general-x4v3.pth` (SRVGGNetCompact) in FP16 on CUDA with batch size 16 to perform 2x super-resolution (e.g. 864x480 -> 1728x960).
   - Directly interpolates tensors on CUDA (`torch.nn.functional.interpolate`) to standard YouTube 1440p QHD (2560x1440) at memory-bandwidth speeds (<0.5ms per batch).
   - Muxes original voiceover audio with `-c:a copy` for sample-accurate audio sync to produce `stitched_video_1440p.mp4`.
   - Generates `stitched_video_only_1440p.mp4` (`-an -c:v copy`), and establishes master copies at `stitched_video.mp4` and `stitched_video_only.mp4`.
4. Updates `VideoProject` status to `BURNING_SUBTITLES_PENDING` and records upscaling duration in `upscaleGenSec`.

### Step C: Automated Subtitle Burning (Phase 7)
1. `WorkerDaemon` queries projects in `BURNING_SUBTITLES_PENDING`, transitions status to `BURNING_SUBTITLES_IN_PROGRESS`.
2. `GpuCoordinator` prepares Phase `BURNING_SUBTITLES` (unloads Lemonade models and frees GPU memory).
3. Directly invokes `burnSubtitlesToVideo`:
   - Input video: `stitched_video_1440p.mp4` (or fallback to `stitched_video.mp4`).
   - Configuration: `highlightWords: false`, `style: "youtube-box"` (YouTube box style, static cues).
   - Generates: `stitched_video_1440p_subtitled.mp4` and standard YouTube `stitched_video_1440p_subtitles.srt`.
   - Establishes master copy at `stitched_video_subtitled.mp4`.
4. Updates `VideoProject` status to `COMPLETED` and records subtitle generation duration in `subtitlesGenSec`.

---

## 5. Dedicated Shorts Clip Worker ([shortsClipWorker.ts](file:///e:/Video%20creation/src/cron/shortsClipWorker.ts))

To convert completed long-form video projects into 9:16 vertical reels without contending for single-GPU VRAM with primary generation models:

1. **Phase 1 Coordination in `WorkerDaemon`**:
   - `WorkerDaemon` checks for `ShortsProject` records in `PENDING` status.
   - Executes local Whisper speech-to-text transcription via `extractWordTimestamps` ([whisperTranscriber.ts](file:///e:/Video%20creation/src/utils/whisperTranscriber.ts)).
   - Locks the `LLM` phase (`gpuCoordinator.ensurePhaseEnvironment("LLM")`), prompts the LLM to identify 30–60s viral shorts with chronological segments, executes an automated LLM verification pass, and inserts child entries into `ShortsClip` with `status: PENDING`.
2. **Dedicated Background Loop (`ShortsClipWorker`)**:
   - Runs independently every 3 seconds (`src/cron/shortsClipWorker.ts`) using CPU FFmpeg resources:
   - Queries `ShortsClip` where `status: PENDING` (or failed clips exceeding cooldown).
   - **9:16 Center-Cropping**: Cuts segments using exact timestamps and applies center-crop scaling to 1080x1920:
     ```bash
     crop='2*trunc(ih*9/32)':'ih':'2*trunc((iw-ow)/4)':0,scale=1080:1920:flags=lanczos
     ```
   - **Segment Concatenation**: Combines multiple segments into a continuous vertical clip via the FFmpeg concat demuxer.
   - **Vertical Subtitle Burning**: Invokes `burnVerticalShortSubtitles` ([subtitleBurner.ts](file:///e:/Video%20creation/src/utils/subtitleBurner.ts)) with `PlayResX: 1080, PlayResY: 1920`, safe-zone vertical margin `MarginV: 440` (safely clearing Shorts/Reels bottom UI buttons and caption overlays), and dynamic word-by-word highlighting.
   - **Completion & Cascading**: Updates `ShortsClip.status = COMPLETED`. When all sibling clips finish, updates parent `ShortsProject.status = COMPLETED`.
3. **Resilience & Backoff**:
   - Auto-recovers clips stuck in `CARVING_IN_PROGRESS` or `BURNING_SUBTITLES_IN_PROGRESS` for >10 minutes.
   - Retries failed clips up to 3 times with a 2-minute backoff cooldown.

For the dedicated architectural guide, lifecycle state transitions, and concurrency details, refer to [Shorts Clip Worker Documentation (`src/cron/shortsClipWorker.md`)](file:///e:/Video%20creation/src/cron/shortsClipWorker.md).