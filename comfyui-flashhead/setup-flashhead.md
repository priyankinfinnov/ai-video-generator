# ComfyUI SoulX-FlashHead-1_3B-Pro Setup & Model Management Guide

This document details the exact PowerShell commands to organize and download the required model weights into `E:\Comfy_Data\models`, build and run the optimized Docker container, and execute the **SoulX-FlashHead-1_3B (Pro Model)** workflow in ComfyUI.

---

## Reference Repositories & Documentation

- **Custom Node Repository**: [HM-RunningHub/ComfyUI_RH_FlashHead](https://github.com/HM-RunningHub/ComfyUI_RH_FlashHead)
- **SoulX-FlashHead Model Repository**: [Soul-AILab/SoulX-FlashHead-1_3B](https://huggingface.co/Soul-AILab/SoulX-FlashHead-1_3B)
- **Wav2Vec2 Audio Encoder**: [facebook/wav2vec2-base-960h](https://huggingface.co/facebook/wav2vec2-base-960h)
- **Wan2.1 VAE**: [alibaba-pai/Wan2.1-Fun-V1.1-1.3B-InP](https://huggingface.co/alibaba-pai/Wan2.1-Fun-V1.1-1.3B-InP)

---

## Folder Structure Overview (`E:\Comfy_Data\models`)

```text
📂 E:\Comfy_Data\models\
├── 📂 Soul-AILab/
│   └── 📂 SoulX-FlashHead-1_3B/
│       ├── config.json
│       ├── 📂 model_pro/
│       │   ├── model.safetensors (or diffusion weights)
│       │   └── config.json
│       └── 📂 model_lite/
│           └── ...
├── 📂 wav2vec/
│   └── 📂 facebook/
│       └── 📂 wav2vec2-base-960h/
│           ├── config.json
│           ├── model.safetensors (or pytorch_model.bin)
│           ├── preprocessor_config.json
│           └── vocab.json
└── 📂 vae/
    └── Wan2.1_VAE.pth                                    (~320 MB)
```

---

## Step 1: Create Directories & Download Models via Hugging Face CLI

Run the following PowerShell commands to create the target directory structure and download the complete model files using `huggingface-cli` (`hf`):

```powershell
# 1. Create target model directories
mkdir -Force E:\Comfy_Data\models\Soul-AILab\SoulX-FlashHead-1_3B
mkdir -Force E:\Comfy_Data\models\wav2vec\facebook\wav2vec2-base-960h
mkdir -Force E:\Comfy_Data\models\vae

# 2. Download SoulX-FlashHead-1_3B Pro & Lite weights + configs (~2.6 GB)
hf download Soul-AILab/SoulX-FlashHead-1_3B --local-dir E:\Comfy_Data\models\Soul-AILab\SoulX-FlashHead-1_3B

# 3. Download Wav2Vec2 Base Audio Encoder (~360 MB)
hf download facebook/wav2vec2-base-960h --local-dir E:\Comfy_Data\models\wav2vec\facebook\wav2vec2-base-960h

# 4. Download Wan2.1 VAE (~320 MB)
hf download alibaba-pai/Wan2.1-Fun-V1.1-1.3B-InP Wan2.1_VAE.pth --local-dir E:\Comfy_Data\models\vae
```

---

## Step 2: Build & Launch Docker Container

Build and launch the container with Docker BuildKit caching enabled:

```powershell
cd "E:\Video creation\comfyui-flashhead"

# Enable Docker BuildKit for pip & apt layer caching
$env:DOCKER_BUILDKIT=1
docker compose up -d --build

# View container logs
docker logs -f comfyui_flashhead_api

# To restart an existing container:
docker compose restart
```

> [!NOTE]
> **Automatic Node & Wav2Vec2 Patching**:
> The build process automatically executes `patch_nodes.py` to:
> 1. Inject `OUTPUT_NODE = True` into `RunningHub_FlashHead_Sampler` so ComfyUI recognizes the end-to-end video synthesis node as a valid output terminal.
> 2. Patch `flash_head/audio_analysis/wav2vec2.py` for complete 12-layer `hidden_states` extraction, resolving transformers v4.48+ compatibility issues (`TypeError: 'NoneType' object is not subscriptable`).
> 3. Enforce PyTorch `2.5.1+cu124` and `torchvision` `0.20.1+cu124` locking (`--no-deps`) to prevent C++ ABI operator errors (`torchvision::nms`).
>
> If modifying custom nodes manually inside the container, re-apply the patch via:
> ```powershell
> docker exec comfyui_flashhead_api python3 /app/ComfyUI/patch_nodes.py
> docker restart comfyui_flashhead_api
> ```

---

## Step 3: Web UI Access & API Execution

### Option A: Web UI Execution

1. Open [http://localhost:8191](http://localhost:8191) in your browser.
2. Load the pre-configured workflow from:
   `E:\Video creation\comfyui-flashhead\workflows\flashhead_pro_workflow_api.json`
3. Place your reference portrait image in `LoadImage` (`ref_1.png`) and your speech audio file in `LoadAudio` (`aud_001.mp3`).
4. Verify that `RunningHub SoulX-FlashHead Loader` is configured with `model_type: pro`.
5. Click **Queue Prompt** to generate high-fidelity talking-head video output directly into `E:\Comfy_Data\output`.

### Option B: API Integration Test Script

Run the automated Python test script to submit the API workflow prompt and verify video generation:

```powershell
cd "E:\Video creation\comfyui-flashhead"
python test_flashhead_api.py
```

The script polls `/history/{prompt_id}` and confirms that the output `.mp4` file is written to `E:\Comfy_Data\output`.

### Option C: 4-Run Un-cached Benchmark Suite

Run the automated 4-run un-cached benchmark script with randomized seeds to measure exact seconds per second of video output:

```powershell
cd "E:\Video creation\comfyui-flashhead"
python benchmark_flashhead.py
```

---

## Inference Benchmark & Performance Metrics (RTX 4090)

| Metric / Parameter | Value | Details |
| :--- | :--- | :--- |
| **Generation Speed (RTF)** | **`2.471 s` per sec of video** | `2.471 seconds` of GPU generation time required per `1.0 second` of video output. |
| **Pipeline Speed** | **`10.12 generated FPS`** | End-to-end processing speed across all sliding window chunks and FFmpeg stitching. |
| **Audio Denoise Step** | **`0.307 s` / step** | Accelerated via **SageAttention** (`sageattn` Triton kernel). |
| **Average 28-Frame Chunk** | **`2.534 s` / chunk** | 1.12 seconds of video synthesized per chunk. |
| **Total 11.24s Run Time** | **`27.77 s`** | Average runtime to generate an 11.24-second / 280-frame H.264 video. |

---

## Multi-Worker vs. Single-Worker Execution Architecture

| Execution Strategy | Wall-Clock Time (2 Videos) | Total Video Duration | Real-Time Factor (RTF) | Overall Throughput | GPU VRAM Used |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Single Worker (Sequential)** | **`55.32 s`** | `22.48 s` | **⚡ `2.460 s` per sec video** | **⚡ `10.16 FPS`** | `~8.2 GB` |
| **2. Single Container (Internal Queue)** | **`78.66 s`** | `22.48 s` | **`3.499 s` per sec video** | **`7.14 FPS`** | `~8.2 GB` |
| **3. Dual Containers (Concurrent Parallel)** | **`99.56 s`** | `22.48 s` | **`4.429 s` per sec video** | **`5.65 FPS`** | `~14.8 GB` |

> [!IMPORTANT]
> **Single GPU Architecture Rule**:
> - **Single Worker Sequential Execution** is **42% faster** than parallel/queued modes on a single GPU.
> - While 2 instances fit in VRAM (~14.8 GB out of 24.5 GB), the FlashHead 1.3B DiT + 3D VAE model **100% saturates the GPU's CUDA compute cores**. Parallel execution causes hardware CUDA time-slicing and reduces overall throughput.
> - **Conclusion**: Always use **1 single worker container per GPU** for maximum throughput (`10.16 FPS` / `2.46s` RTF). Scale parallel containers only across separate physical GPUs.

---

## VRAM Optimization & Recommended Parameters

| Parameter | Recommended Value | Description |
| :--- | :--- | :--- |
| **`model_type`** | `pro` | Selects SoulX-FlashHead 1.3B Pro model for high fidelity and expression depth. |
| **`sample_steps`** | `20` | Default diffusion inference steps for Pro model. |
| **`tgt_fps`** | `25` | Output video frame rate. |
| **`height` / `width`** | `512x512` | Native resolution for SoulX-FlashHead 1.3B. |
| **`cached_audio_duration`** | `8` | Sliding audio window duration in seconds. |



