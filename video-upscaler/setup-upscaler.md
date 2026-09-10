# Dedicated Video Upscaler Service (`video-upscaler`)

## Overview

The `video-upscaler` service is an isolated, dedicated GPU container for Phase 6 of the video generation pipeline: Post-Stitch Neural Video Super-Resolution & 1440p Master Upscaling.

By decoupling upscaling from generative diffusion containers (such as `comfyui_minimax_h3_api` and `comfyui_flashhead_api`), the upscaler maintains a lightweight footprint, isolated dependencies, and zero conflict with other AI models.

---

## Architecture & Model Details

* **Container Name**: `video_upscaler_api`
* **Base Image**: `pytorch/pytorch:2.5.1-cuda12.4-cudnn9-runtime`
* **Model**: Compact Super-Resolution (`realesr-general-x4v3.pth` - SRVGGNetCompact, 4.88 MB)
  * Stored on Host: `E:/Comfy_Data/models/upscale_models/realesr-general-x4v3.pth`
  * Mounted in Container: `/app/models/realesr-general-x4v3.pth`
* **Scaling Strategy**:
  * Step 1: High-throughput neural super-resolution via `spandrel` + PyTorch CUDA FP16 channels-last streaming.
  * Step 2: Inline GPU bicubic interpolation directly to 2560x1440 (QHD) 16:9 master resolution.
  * Step 3: Passthrough direct stream copy for audio (`-c:a copy`).
* **Throughput**: ~35–60+ FPS on NVIDIA GeForce RTX 4090 (<5 GB VRAM footprint).

---

## Directory Structure

```text
video-upscaler/
├── Dockerfile              # PyTorch 2.5.1 + CUDA 12.4 + cuDNN 9 + spandrel + FFmpeg
├── docker-compose.yml      # Service definitions, GPU reservations, host volume mounts
├── keep_alive.py           # Container daemon waiting for docker exec tasks
├── .dockerignore           # Excluded files from build context
└── setup-upscaler.md       # Setup, execution, and benchmarking documentation
```

---

## Volume Mounts

| Host Path | Container Path | Purpose |
| :--- | :--- | :--- |
| `E:/Video creation/storage` | `/app/storage` | Access project stitched videos and output assets |
| `E:/Video creation/scripts` | `/app/scripts` | Execution scripts (`upscale_video.py`) |
| `E:/Comfy_Data/models/upscale_models` | `/app/models` | Upscale weights (`realesr-general-x4v3.pth`, `RealESRGAN_x2plus.pth`) |

---

## Quick Commands

### 1. Build and Start Container

```powershell
docker compose -f "video-upscaler/docker-compose.yml" up -d --build
```

### 2. View Logs

```powershell
docker logs -f video_upscaler_api
```

### 3. Stop Container

```powershell
docker compose -f "video-upscaler/docker-compose.yml" down
```

### 4. Run Manual Upscale Test

```powershell
docker exec video_upscaler_api python /app/scripts/upscale_video.py `
  --input /app/storage/assets/project_63/stitched_video_480p.mp4 `
  --output /app/storage/assets/project_63/stitched_video_1440p.mp4 `
  --model /app/models/realesr-general-x4v3.pth `
  --target-width 2560 `
  --target-height 1440 `
  --batch-size 16
```

---

## Performance & Benchmark Results (RTX 4090)

Tested on **Project 63** (2,613 frames, 108.88s video length at 864x480 native resolution):

| Metric | Heavy RRDBNet (`RealESRGAN_x2plus.pth`) | Compact SRVGGNet (`realesr-general-x4v3.pth`) | Improvement |
| :--- | :--- | :--- | :--- |
| **Model Size** | 67.06 MB (~345 conv2d layers) | 4.88 MB (16 conv-prelu layers) | **92.7% smaller** |
| **Throughput (FPS)** | 10.8 FPS | **49.45 FPS** | **4.6x faster** |
| **Per-Frame Latency** | 92.6 ms | **20.2 ms** | **78% reduction** |
| **Wall Clock Time** | 242.0 seconds | **52.84 seconds** | **4.6x faster** |
| **Relative to Real-Time** | 0.45x (slower than playback) | **2.06x faster than real-time** | **Real-time capable** |
| **Peak GPU VRAM** | 5.8 GB | **4.39 GB** | **24% lower VRAM** |
| **Hardware Video Encoder** | `libx264` (CPU bottleneck) | `h264_nvenc` + pinned host DMA | **100% GPU Saturation** |
| **Master Resolution** | 2560x1440 (QHD) | 2560x1440 (QHD) | Identical target |

