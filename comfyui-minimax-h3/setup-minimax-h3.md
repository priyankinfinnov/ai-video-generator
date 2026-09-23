# ComfyUI MiniMax H3 GGUF Model Management & Setup Guide

This document details the exact PowerShell commands to organize your existing downloaded GGUF models, download missing VAEs & text encoders into `E:\Comfy_Data\models`, build/run the Docker container, and use the pre-configured MiniMax H3 workflows.

---

## Reference Repositories & Documentation

- **Turbo & Cache Setup Guide**: [EtherCoins Guide on X](https://x.com/EtherCoins/status/2086467050718036250) (Implementation guide for 4-step Turbo LoRA & EasyCache acceleration)
- **Experimental Model Weights Repository**: [Kijai/MiniMax-H3-experimental](https://huggingface.co/Kijai/MiniMax-H3-experimental) (Source for model weights such as `minimax_h3_ref2va_pruned_w4a8_mixed.safetensors` and `minimax_h3_video_vae_int8_convrot.safetensors`)
- **Turbo LoRA Repository**: [larryvrh/MiniMax-H3-Turbo-Lora](https://huggingface.co/larryvrh/MiniMax-H3-Turbo-Lora) (Source for Turbo LoRA weights such as `minimax_h3_turbo_v4_step600_ema.safetensors`)
- **GGUF Model Download Repo**: [molbal/MiniMax-H3-GGUF](https://huggingface.co/molbal/MiniMax-H3-GGUF)
- **Main Model Repository**: [MiniMaxAI/MiniMax-H3](https://huggingface.co/MiniMaxAI/MiniMax-H3)
- **Official Prompting Guide**: [MiniMax-H3 Prompting Guide & Documentation](https://huggingface.co/MiniMaxAI/MiniMax-H3/tree/main/docs)

---

## Folder Structure Overview (`E:\Comfy_Data\models`)

```text
📂 E:\Comfy_Data\models\
├── 📂 vae/
│   ├── minimax_h3_video_vae_fp16.safetensors          (~320 MB)
│   ├── minimax_h3_video_vae_int8_convrot.safetensors  (~160 MB, from Kijai/MiniMax-H3-experimental)
│   └── minimax_h3_audio_vae_fp32.safetensors          (~2.7 GB)
├── 📂 loras/
│   └── minimax_h3_turbo_v4_step600_ema.safetensors    (from larryvrh/MiniMax-H3-Turbo-Lora)
├── 📂 diffusion_models/
│   ├── minimax_h3_fl2va_pruned_fp8_Q8_0.gguf          (~15 GB)
│   ├── minimax-h3-ref2va-Q8_0.gguf                    (~15 GB)
│   ├── minimax_h3_ref2va_pruned_w4a8_mixed.safetensors (from Kijai/MiniMax-H3-experimental)
│   └── minimax_h3_fastvideo_vsa_datafree_1300step_4step_int8_convrot.safetensors (~22.9 GB, 4-step distilled INT8 ConvRot from Kijai/MiniMax-H3-experimental)
├── 📂 unet/
│   ├── minimax_h3_fl2va_pruned_fp8_Q8_0.gguf          (~15 GB, hard-linked)
│   ├── minimax-h3-ref2va-Q8_0.gguf                    (~15 GB, hard-linked)
│   └── minimax_h3_fastvideo_vsa_datafree_1300step_4step_int8_convrot.safetensors (~22.9 GB, hard-linked)
└── 📂 text_encoders/
    └── qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors   (~18 GB)
```

---

## Step 1: Download or Link GGUF Models

GGUF models should be present in both `diffusion_models/` and `unet/` directories so custom node loaders can discover them regardless of configuration.

### Option A: Download GGUF Models via Hugging Face Hub

If downloading directly from Hugging Face, use `huggingface-cli` or the `huggingface_hub` Python package, then link them to `unet/`:

**Hugging Face CLI (`huggingface-cli`):**
```powershell
# Ensure target folders exist
mkdir -Force E:\Comfy_Data\models\diffusion_models
mkdir -Force E:\Comfy_Data\models\unet

# Download GGUF models directly into diffusion_models
huggingface-cli download molbal/MiniMax-H3-GGUF minimax_h3_fl2va_pruned_fp8_Q8_0.gguf --local-dir E:\Comfy_Data\models\diffusion_models
huggingface-cli download molbal/MiniMax-H3-GGUF minimax-h3-ref2va-Q8_0.gguf --local-dir E:\Comfy_Data\models\diffusion_models

# Hardlink into unet directory (Instant & 0 Extra Disk Space)
New-Item -ItemType HardLink -Path "E:\Comfy_Data\models\unet\minimax_h3_fl2va_pruned_fp8_Q8_0.gguf" -Value "E:\Comfy_Data\models\diffusion_models\minimax_h3_fl2va_pruned_fp8_Q8_0.gguf"
New-Item -ItemType HardLink -Path "E:\Comfy_Data\models\unet\minimax-h3-ref2va-Q8_0.gguf" -Value "E:\Comfy_Data\models\diffusion_models\minimax-h3-ref2va-Q8_0.gguf"
```

**Python `huggingface_hub` One-Liner:**
```powershell
python -c "from huggingface_hub import hf_hub_download; hf_hub_download(repo_id='molbal/MiniMax-H3-GGUF', filename='minimax_h3_fl2va_pruned_fp8_Q8_0.gguf', local_dir='E:\\Comfy_Data\\models\\diffusion_models')"
```

### Option B: Hard Link Already Downloaded GGUF Models (HF Cache)

If you already downloaded models via Hugging Face Hub cache (`E:\Hugging-Face-Models\hub\models--molbal--MiniMax-H3-GGUF`), run these PowerShell commands:

```powershell
# Create target folders
mkdir -Force E:\Comfy_Data\models\diffusion_models
mkdir -Force E:\Comfy_Data\models\unet

# Hard Link to diffusion_models & unet (Instant & 0 Extra Disk Space — Recommended)
New-Item -ItemType HardLink -Path "E:\Comfy_Data\models\diffusion_models\minimax_h3_fl2va_pruned_fp8_Q8_0.gguf" -Value "E:\Hugging-Face-Models\hub\models--molbal--MiniMax-H3-GGUF\snapshots\54aa79791c95c3e7a4ef8a973173be92f13145a9\minimax_h3_fl2va_pruned_fp8_Q8_0.gguf"
New-Item -ItemType HardLink -Path "E:\Comfy_Data\models\diffusion_models\minimax-h3-ref2va-Q8_0.gguf" -Value "E:\Hugging-Face-Models\hub\models--molbal--MiniMax-H3-GGUF\snapshots\afff38174765f6c8e329dd8054d97a7139545907\minimax-h3-ref2va-Q8_0.gguf"

New-Item -ItemType HardLink -Path "E:\Comfy_Data\models\unet\minimax_h3_fl2va_pruned_fp8_Q8_0.gguf" -Value "E:\Hugging-Face-Models\hub\models--molbal--MiniMax-H3-GGUF\snapshots\54aa79791c95c3e7a4ef8a973173be92f13145a9\minimax_h3_fl2va_pruned_fp8_Q8_0.gguf"
New-Item -ItemType HardLink -Path "E:\Comfy_Data\models\unet\minimax-h3-ref2va-Q8_0.gguf" -Value "E:\Hugging-Face-Models\hub\models--molbal--MiniMax-H3-GGUF\snapshots\afff38174765f6c8e329dd8054d97a7139545907\minimax-h3-ref2va-Q8_0.gguf"
```

---

## Step 2: Download Missing VAEs & Text Encoders

Run these PowerShell commands to download the missing VAEs and Qwen3-VL text encoder:

```powershell
# 1. Ensure target folders exist
mkdir -Force E:\Comfy_Data\models\vae
mkdir -Force E:\Comfy_Data\models\text_encoders

# 2. Download Video VAE (~320 MB)
cd E:\Comfy_Data\models\vae
curl.exe -L -O https://huggingface.co/Comfy-Org/MiniMax-H3/resolve/main/vae/minimax_h3_video_vae_fp16.safetensors

# 3. Download Audio VAE (~2.7 GB)
cd E:\Comfy_Data\models\vae
curl.exe -L -O https://huggingface.co/Comfy-Org/MiniMax-H3/resolve/main/vae/minimax_h3_audio_vae_fp32.safetensors

# 4. Download Qwen3-VL 32B Text Encoder (~18 GB)
cd E:\Comfy_Data\models\text_encoders
curl.exe -L -O https://huggingface.co/Comfy-Org/MiniMax-H3/resolve/main/text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors
```

---

## Step 3: Build & Launch Docker Container

Build and start the container pinned to **ComfyUI stable release `v0.36.0`** with dynamic VRAM enabled (`--enable-dynamic-vram`), fast FP16 accumulation enabled (`--fast fp16_accumulation` for 2x faster VAE encoding/decoding and folded convolutions), and PyTorch memory pinning enabled for 64 GB host RAM performance.

The Dockerfile uses **Docker BuildKit pip cache mounts** (`--mount=type=cache,target=/root/.cache/pip`), shallow git clones (`--depth 1`), and pre-cloning dependency layer ordering so rebuilds use cached Python wheel layers and complete with minimal network downloads. ComfyUI v0.36.0+ automatically enables the fused encoder kernel on NVIDIA GPUs, eliminating redundant intermediate memory passes.

```powershell
cd "E:\Video creation\comfyui-minimax-h3"

# Enable Docker BuildKit and build/launch container with maximal layer caching
$env:DOCKER_BUILDKIT=1
docker compose up -d --build

# To restart an existing container:
docker compose restart
```

---

## Pre-installed Custom Nodes & Acceleration Libraries

The Docker container environment (`Dockerfile`) comes pre-packaged with all custom nodes and GPU kernel acceleration libraries required for MiniMax H3:

1. **[ComfyUI-GGUF](https://github.com/molbal/ComfyUI-GGUF)** (by `molbal`): Provides `UnetLoaderGGUFDynamicVRAM` and GGUF quantization loading.
2. **[ComfyUI-VideoHelperSuite](https://github.com/Kosinkadink/ComfyUI-VideoHelperSuite)** (by `Kosinkadink`): Provides video output nodes (`CreateVideo`, `SaveVideo`, `GetVideoComponents`).
3. **[ComfyUI-KJNodes](https://github.com/kijai/ComfyUI-KJNodes)** (by `kijai`): Provides `ResolutionSelector`, `Patch Sage Attention KJ` (`PathchSageAttentionKJ`), and `EasyCache` (`nodes_easycache.py`).
4. **[ComfyUI-SolAttn_triton](https://github.com/kijai/ComfyUI-SolAttn_triton)** (by `kijai`): Provides `Patch Sol-Attn` (`SolAttnPatch`) for Triton GPU kernel attention acceleration.
5. **[ComfyUI-Manager](https://github.com/ltdrdata/ComfyUI-Manager)** (by `ltdrdata`): Pre-installed and enabled with `--enable-manager` for searching, managing, and updating nodes via Web UI.
6. **[ComfyUI-MiniMaxH3-Easy](https://github.com/nkxx188/ComfyUI-MiniMaxH3-Easy)** (by `nkxx188`): Provides unified input nodes and simplified workflow management for MiniMax H3 generation.
7. **[ComfyUI-MiniMax-H3-Turbo](https://github.com/larryvrh/ComfyUI-MiniMax-H3-Turbo)** (by `larryvrh`): Provides 4-step Turbo LoRA sampler & attention acceleration. Automatically patched during Docker image build via `patch_turbo.py` to fix timestep calculation and add tensor shape failsafe for standalone reference audio (`LoadAudio` ➔ `ref_audios.ref_audio_0`).
8. **[ComfyUI-Custom-Scripts](https://github.com/pythongosssss/ComfyUI-Custom-Scripts)** (by `pythongosssss`): Provides math expression and UI script helpers.
9. **[Comfyui-Sparse-SLA-Attention](https://github.com/BetaDoggo/Comfyui-Sparse-SLA-Attention)** (by `BetaDoggo` / `PlagueKind`): Provides `H3SLAAttention` for MiniMax-H3 block-sparse linear attention acceleration (distilled against `lightx2v` SLA Turbo LoRAs).
10. **Triton & SageAttention**: Pre-installed Python libraries (`triton 3.1.0` & `sageattention`) with persistent GPU kernel caching (`triton_cache` volume).

---

## Pre-configured Workflows (`workflows/` directory)

The following ready-to-use workflows are included in `E:\Video creation\comfyui-minimax-h3\workflows`:

| Workflow File | Description | Optimization Chain | Target Model |
| :--- | :--- | :--- | :--- |
| `h3-singularity-SLA-API.json` | Default Reference-to-Video API Format (`POST /prompt`) with LightX2V SLA Turbo LoRA, H3SLAAttention, Comfy Kitchen attention, and ModelSamplingMiniMaxH3 sigma shift | **LightX2V SLA Turbo LoRA (5-step) ➔ H3SLAAttention ➔ ModelAttentionBackend (Comfy Kitchen) ➔ MiniMaxH3SigmaShift** | `Minimax-h3_Singularity_ref2va_Pruned_v1.3_int8.safetensors` |
| `giriraj-h3-unified.json` | Unified Reference-to-Video Workflow with Turbo LoRA, SLA Sparse Attention, and Comfy Kitchen / SageAttention toggles | **LightX2V SLA Turbo LoRA (8-step) ➔ H3SLAAttention ➔ ModelAttentionBackend / SageAttention** | `minimax_h3_ref2va_pruned_int8_convrot.safetensors` |
| `fin-api-turbo-cache-in-ti-minimax_h3_ref2va-w4aB.json` | Ultra-fast Turbo LoRA + EasyCache Reference Image & Audio-to-Video API Format (`POST /prompt`) | **MiniMax-H3 Turbo LoRA (4-step) ➔ SageAttention ➔ SolAttn ➔ EasyCache ➔ LoadAudio Reference** | `minimax_h3_ref2va_pruned_w4a8_mixed.safetensors` |
| `fin-api-turbo-cache-in-ti-minimax_h3_t2v-gguf.json` | Ultra-fast Turbo LoRA + EasyCache Image-to-Video API Format (`POST /prompt`) | **MiniMax-H3 Turbo LoRA (4-step) ➔ SageAttention ➔ SolAttn ➔ EasyCache** | `minimax_h3_ref2va_pruned_w4a8_mixed.safetensors` |
| `fin-api-cache-in-ti-minimax_h3_t2v-gguf.json` | Optimized Image-to-Video API Format (`POST /prompt`) | **SageAttention ➔ SolAttn ➔ EasyCache (~3x Speedup)** | `minimax_h3_fl2va_pruned_fp8_Q8_0.gguf` |
| `fin-api-in-ti-minimax_h3_t2v-gguf.json` | Standard Image-to-Video API Format (`POST /prompt`) | Standard | `minimax_h3_fl2va_pruned_fp8_Q8_0.gguf` |
| `fin-api-in-t-minimax_h3_t2v-gguf.json` | Text-to-Video API Format (`POST /prompt`) | Standard | `minimax_h3_fl2va_pruned_fp8_Q8_0.gguf` |
| `fin-api-in-t2i-minimax_h3_i2v-gguf.json` | Image-to-Video API Format (`POST /prompt`) | Standard | `minimax_h3_fl2va_pruned_fp8_Q8_0.gguf` |
| `minimax_h3_t2v-gguf.json` | Interactive Text-to-Video Workflow | Standard | `minimax_h3_fl2va_pruned_fp8_Q8_0.gguf` |
| `minimax_h3_i2v-gguf.json` | Interactive Image-to-Video Workflow | Standard | `minimax_h3_fl2va_pruned_fp8_Q8_0.gguf` |
| `minimax_h3_ref2v-gguf.json` | Interactive Reference-to-Video Workflow | Standard | `minimax-h3-ref2va-Q8_0.gguf` |

---
