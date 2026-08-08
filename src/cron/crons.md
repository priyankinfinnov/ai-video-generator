# Background Worker Daemon & GPU Coordinator Documentation

This directory contains the background execution system and hardware orchestration logic responsible for executing video generation projects on single-GPU setups without hardware resource contention or out-of-memory (OOM) failures.

---

## 1. Architecture Overview

The background processing system consists of two primary services working together:

1. **`WorkerDaemon` ([worker.ts](file:///e:/Video%20creation/src/cron/worker.ts))**: A background worker loop that processes video projects step-by-step through database status tracking. It schedules tasks, maintains phase stickiness, recovers stuck/failed tasks, and triggers video stitching upon project completion.
2. **`GpuCoordinator` ([gpuCoordinator.ts](file:///e:/Video%20creation/src/cron/gpuCoordinator.ts))**: A single-GPU resource manager that coordinates Docker containers (Fish Speech TTS, ComfyUI MiniMax H3) and local Lemonade Server model loads/unloads (LLM, ImageGen) dynamically based on the current pipeline phase.

```mermaid
flowchart TD
    WorkerDaemon["WorkerDaemon (worker.ts)"] -->|Requests Phase Prep| GpuCoordinator["GpuCoordinator (gpuCoordinator.ts)"]
    GpuCoordinator -->|Stop/Start| Docker["Docker Containers\n(Fish Speech / ComfyUI)"]
    GpuCoordinator -->|Load/Unload| Lemonade["Lemonade Server\n(LLM / ImageGen Models)"]
    WorkerDaemon -->|Phase 1: LLM| LLMTask["Script Gen / Chapter Split / Video Planning"]
    WorkerDaemon -->|Phase 2: TTS| TTSTask["Audio Generation (Fish Speech)"]
    WorkerDaemon -->|Phase 3: ImageGen| ImageGenTask["Image Asset Generation (Lemonade)"]
    WorkerDaemon -->|Phase 4: VideoGen| VideoGenTask["Video Asset Generation (ComfyUI)"]
    WorkerDaemon -->|All Completed| Stitcher["FFmpeg Stitcher (stitched_video.mp4)"]
```

---

## 2. GPU Coordinator ([gpuCoordinator.ts](file:///e:/Video%20creation/src/cron/gpuCoordinator.ts))

`GpuCoordinator` handles single-GPU VRAM isolation by dynamically switching environments between 4 distinct pipeline phases (`LLM`, `TTS`, `IMAGEGEN`, `VIDEOGEN`).

### Pipeline Phases & Hardware State

| Phase | Docker Containers | Lemonade Models Loaded | Description |
| :--- | :--- | :--- | :--- |
| **`LLM`** | Stops `fish-speech-s2pro` & `comfyui_minimax_h3_api` | `config.LLM_MODEL` (unloads all other models) | Executes script generation, chapter splitting, video asset planning, and prompt generation. |
| **`TTS`** | Starts `fish-speech-s2pro` (verifies HTTP health) | Unloads **all** Lemonade models | Synthesizes voiceover audio using Fish Speech S2 Pro with persona voice cloning. |
| **`IMAGEGEN`** | Stops `fish-speech-s2pro` & `comfyui_minimax_h3_api` | `config.IMAGEGEN_MODEL` (unloads all other models) | Synthesizes 16:9 widescreen image assets via Lemonade Server. |
| **`VIDEOGEN`** | Starts `comfyui_minimax_h3_api` (verifies HTTP health) | Unloads **all** Lemonade models | Generates video assets using ComfyUI MiniMax H3 workflow. |

### Health Check & Polling Mechanics
- **Recursive Polling**: Every 10 seconds (`POLL_INTERVAL_MS = 10000`), up to 30 attempts (5 minutes max timeout per transition).
- **Health Verification**:
  - Container health checked via HTTP endpoints (`TTS_API_URL`, `COMFYUI_API_URL`).
  - Model load verification via Lemonade Server `/api/v1/health` and `/v1/models`.
- **Mock Mode**: Bypasses container operations when `MOCK_AI=true` or `NODE_ENV=test`.

---

## 3. Worker Daemon ([worker.ts](file:///e:/Video%20creation/src/cron/worker.ts))

`WorkerDaemon` continuously runs a background tick loop (`processTick`) to process task queues step-by-step.

### Loop Execution Rules
1. **Single-GPU Task Isolation**: Executes strictly **1 task per tick** to prevent concurrent GPU workload overlaps.
2. **Phase Stickiness (Thrashing Prevention)**: Checks pending tasks for the currently active phase first (`VIDEOGEN` -> `IMAGEGEN` -> `TTS`) to complete entire batches before switching models/containers.
3. **Sequential Fallback Order**:
   - **Phase 1 (LLM)**: Process `PENDING` projects -> `VIDEO_PLANNING_PENDING` projects -> Assets missing prompts.
   - **Phase 2 (TTS)**: Process pending/retryable `VideoPart` audio generation (`aud_001.mp3`).
   - **Phase 3 (ImageGen)**: Process pending/retryable `VideoPartAsset` image generation (`img_001.png`).
   - **Phase 4 (VideoGen)**: Process pending/retryable `VideoPartAsset` video generation (`vid_001_1.mp4`).

### Failure Recovery & Thresholds
- **Stuck Task Threshold (`STUCK_THRESHOLD_MS`)**: `10 minutes`. Tasks stuck in `GENERATING` state for >10m are auto-recovered.
- **Retry Cooldown (`FAILED_COOLDOWN_MS`)**: `2 minutes`. Failed tasks back off for 2 minutes before retrying.
- **Maximum Retries (`MAX_RETRIES`)**: `3`. After 3 failed attempts, task stays in `FAILED` state.

---

## 4. Post-Generation Completion & Stitching

When all audio parts and video/image assets for a project reach `COMPLETED` status (`checkProjectCompletion`):
1. Invokes `stitchProjectVideo(projectId, projectAssetDir)` to generate output variants (`stitched_video.mp4`, `stitched_audio.mp3`, `stitched_video_only.mp4`).
2. Calculates aggregate duration metrics:
   - `totalAudioGenSec`: Sum of TTS audio generation time across all parts.
   - `totalVideoGenSec`: Sum of visual asset generation time across all assets.
3. Updates `VideoProject` status to `COMPLETED` with `exportDirectory`, `totalAudioGenSec`, and `totalVideoGenSec`.