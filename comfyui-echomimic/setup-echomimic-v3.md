# ComfyUI EchoMimicV3-Flash-Pro Setup & Model Management Guide

This document details the exact PowerShell commands to organize and download the required model weights into `E:\Comfy_Data\models`, build and run the optimized Docker container, and execute the **EchoMimicV3-Flash-Pro** workflow in ComfyUI.

---

## Reference Repositories & Documentation

- **Custom Node Repository**: [smthemex/ComfyUI_EchoMimic](https://github.com/smthemex/ComfyUI_EchoMimic)
- **EchoMimicV3 Model Repository**: [BadToBest/EchoMimicV3](https://huggingface.co/BadToBest/EchoMimicV3)
- **Wan2.1 Fun Inpaint Base Model**: [alibaba-pai/Wan2.1-Fun-V1.1-1.3B-InP](https://huggingface.co/alibaba-pai/Wan2.1-Fun-V1.1-1.3B-InP)
- **Repackaged Text Encoders & CLIP Vision**: [Comfy-Org/Wan_2.1_ComfyUI_repackaged](https://huggingface.co/Comfy-Org/Wan_2.1_ComfyUI_repackaged)
- **Chinese Wav2Vec2 Audio Encoder**: [TencentGameMate/chinese-wav2vec2-base](https://huggingface.co/TencentGameMate/chinese-wav2vec2-base)

---

## Folder Structure Overview (`E:\Comfy_Data\models`)

```text
📂 E:\Comfy_Data\models\
├── 📂 vae/
│   └── Wan2.1_VAE.pth                                    (~320 MB)
├── 📂 clip/
│   └── umt5_xxl_fp8_e4m3fn_scaled.safetensors            (~4.8 GB)
├── 📂 clip_vision/
│   └── clip_vision_h_wan.safetensors                     (~1.26 GB)
└── 📂 echo_mimic/
    ├── 📂 transformer/
    │   ├── diffusion_pytorch_model.safetensors           (~3.13 GB)
    │   └── config.json
    ├── 📂 echomimicv3-flash-pro/
    │   └── diffusion_pytorch_model.safetensors           (~2.7 GB)
    └── 📂 chinese-wav2vec2-base/
        ├── config.json
        ├── preprocessor_config.json
        ├── model.safetensors (or pytorch_model.bin)
        └── chinese-wav2vec2-base-fairseq-ckpt.pt        (~360 MB)
```

---

## Step 1: Create Directories & Download Models via Hugging Face CLI

Run the following PowerShell commands to create the directory structure and download the exact model files:

```powershell
# 1. Create target model directories
mkdir -Force E:\Comfy_Data\models\vae
mkdir -Force E:\Comfy_Data\models\clip
mkdir -Force E:\Comfy_Data\models\clip_vision
mkdir -Force E:\Comfy_Data\models\echo_mimic\transformer
mkdir -Force E:\Comfy_Data\models\echo_mimic\echomimicv3-flash-pro
mkdir -Force E:\Comfy_Data\models\echo_mimic\chinese-wav2vec2-base

# 2. Download Wan2.1 VAE (~320 MB) - done
hf download alibaba-pai/Wan2.1-Fun-V1.1-1.3B-InP Wan2.1_VAE.pth --local-dir E:\Comfy_Data\models\vae

# 3. Download Wan2.1-Fun-V1.1-1.3B-InP Base Transformer & Config (~3.13 GB) - done
hf download alibaba-pai/Wan2.1-Fun-V1.1-1.3B-InP diffusion_pytorch_model.safetensors config.json --local-dir E:\Comfy_Data\models\echo_mimic\transformer

# 4. Download UMT5 XXL FP8 Text Encoder (~4.8 GB) - done 
hf download Comfy-Org/Wan_2.1_ComfyUI_repackaged split_files/text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors --local-dir E:\Comfy_Data\models\temp_umt5
Move-Item E:\Comfy_Data\models\temp_umt5\split_files\text_encoders\umt5_xxl_fp8_e4m3fn_scaled.safetensors E:\Comfy_Data\models\clip\ -Force
Remove-Item -Recurse -Force E:\Comfy_Data\models\temp_umt5

# 5. Download CLIP Vision (~1.26 GB) - done
hf download Comfy-Org/Wan_2.1_ComfyUI_repackaged split_files/clip_vision/clip_vision_h.safetensors --local-dir E:\Comfy_Data\models\temp_clipv
Move-Item E:\Comfy_Data\models\temp_clipv\split_files\clip_vision\clip_vision_h.safetensors E:\Comfy_Data\models\clip_vision\clip_vision_h_wan.safetensors -Force
Remove-Item -Recurse -Force E:\Comfy_Data\models\temp_clipv

# 6. Download EchoMimicV3 Flash Pro Weights (~2.7 GB) - done
hf download BadToBest/EchoMimicV3 echomimicv3-flash-pro/diffusion_pytorch_model.safetensors --local-dir E:\Comfy_Data\models\echo_mimic

# 7. Download Chinese Wav2Vec2 Base Audio Encoder (~360 MB) - done
hf download TencentGameMate/chinese-wav2vec2-base --local-dir E:\Comfy_Data\models\echo_mimic\chinese-wav2vec2-base
```

---

## Step 2: Build & Launch Docker Container

Build and launch the Docker container with Docker BuildKit caching enabled:

```powershell
cd "E:\Video creation\comfyui-echomimic"

# Enable Docker BuildKit for pip & apt layer caching
$env:DOCKER_BUILDKIT=1
docker compose up -d --build

# View container logs
docker logs -f comfyui_echomimic_v3_api

# To restart an existing container:
docker compose restart
```

---

## Step 3: Web UI Access & Workflow Execution

1. Open [http://localhost:8189](http://localhost:8189) in your browser.
2. Load the pre-configured workflow from:
   `E:\Video creation\comfyui-echomimic\workflows\echov3_flash_workflow.json`
3. Place your target portrait image in `LoadImage` and your voiceover/speech audio file (`.wav` or `.mp3`) in `LoadAudio`.
4. Click **Queue Prompt** to generate audio-driven talking head video.

---

## VRAM Optimization & Performance Recommendations

| Parameter | Recommended Value | Description |
| :--- | :--- | :--- |
| **`version`** | `V3_flash` | Selects EchoMimicV3 Flash Pro pipeline (8 inference steps). |
| **`steps`** | `8` | Ultra-fast distilled inference steps for Flash Pro. |
| **`block_offload`** | `true` | Boolean flag that offloads transformer blocks dynamically to host RAM, enabling 768x768 on 12GB VRAM and 768x512 on 6.5GB VRAM. |
| **`use_mmgp`** | `None` (or `HighRAM_LowVRAM`, `LowRAM_LowVRAM`) | Optional MMGP memory management profile for fine-grained VRAM management. |
| **`fps`** | `25` | Output video frame rate (standard for Wan2.1). |
| **`sample_size`** | `512, 768` or `768, 768` | Target animation resolution. |
