> [!WARNING]
> **Status Disclaimer**: The ComfyUI Docker container initializes and loads up successfully at `http://localhost:8188`, but the LTX-2.3 workflows are currently erroring during execution and are under active debugging.

> [!NOTE]
> This is a one-time copy of steps and commands used to setup local ComfyUI.
> AI agents should mostly ignore this file unless there is an issue with ComfyUI not working.

# ComfyUI Local Setup Guide (LTX-2.3 Workflow)

## Part 1: Directory Setup & Model Downloads (PowerShell)

```powershell
# 1. Create model folder structure
mkdir -Force E:\comfy_data\models\unet
mkdir -Force E:\comfy_data\models\vae
mkdir -Force E:\comfy_data\models\clip

# 2. Download Unsloth LTX-2.3 GGUF Model (~18 GB)
cd E:\comfy_data\models\unet
curl.exe -L -O https://huggingface.co/unsloth/LTX-2.3-GGUF/resolve/main/ltx-2.3-22b-dev-Q6_K.gguf

# 3. Download LTX-2.3 VAE (~23 MB)
cd E:\comfy_data\models\vae
curl.exe -L -O https://huggingface.co/Kijai/LTX2.3_comfy/resolve/main/vae/taeltx2_3.safetensors

# 4. Download T5-XXL FP8 Text Encoder (~4.89 GB)
cd E:\comfy_data\models\clip
curl.exe -L -O https://huggingface.co/comfyanonymous/flux_text_encoders/resolve/main/t5xxl_fp8_e4m3fn.safetensors
```

---

## Part 2: Launch Docker Container

```powershell
docker run -d `
  --gpus all `
  --name comfyui-ltx-api `
  -p 8188:8188 `
  -e WEB_ENABLE_AUTH=false `
  -v E:\comfy_data\models:/opt/ComfyUI/models `
  -e CLI_ARGS="--listen 0.0.0.0 --port 8188 --highvram" `
  ghcr.io/ai-dock/comfyui:latest-cuda
```

---

## 🛠️ Part 3: Install Custom Nodes & GGUF Dependencies (Post-Launch)

Once launched, you can install the GGUF node inside the running container with:

```bash
docker exec -it comfyui-ltx-api bash -c "
  cd /opt/ComfyUI/custom_nodes && \
  git clone https://github.com/city96/ComfyUI-GGUF.git && \
  git clone https://github.com/kijai/ComfyUI-KJNodes.git && \
  git clone https://github.com/Kosinkadink/ComfyUI-VideoHelperSuite.git && \
  chown -R user:ai-dock /opt/ComfyUI/custom_nodes && \
  (/opt/environments/python/comfyui/bin/pip install gguf 2>/dev/null || pip install gguf)
"

docker exec -it comfyui-ltx-api bash -c "chown -R user:ai-dock /opt/ComfyUI/custom_nodes"

mkdir -Force E:\comfy_data\models\diffusion_models; Copy-Item E:\comfy_data\models\unet\ltx-2.3-22b-dev-Q6_K.gguf E:\comfy_data\models\diffusion_models\

mkdir -Force E:\comfy_data\models\gguf; Copy-Item E:\comfy_data\models\unet\ltx-2.3-22b-dev-Q6_K.gguf E:\comfy_data\models\gguf\;

docker exec -it comfyui-ltx-api bash -c "cd /opt/ComfyUI && git fetch origin && git checkout master && git pull"
docker exec -it comfyui-ltx-api bash -c "/opt/environments/python/comfyui/bin/pip install -r /opt/ComfyUI/requirements.txt"

#  Download into clip folder
cd E:\comfy_data\models\clip
curl.exe -L -O https://huggingface.co/Comfy-Org/ltx-2/resolve/main/split_files/text_encoders/gemma_3_12B_it_fp8_scaled.safetensors
 # Copy to text_encoders folder
mkdir -Force E:\comfy_data\models\text_encoders
cd E:\comfy_data\models\text_encoders

Copy-Item E:\comfy_data\models\clip\gemma_3_12B_it_fp8_scaled.safetensors E:\comfy_data\models\text_encoders\



docker restart comfyui-ltx-api
```

---

## Part 4: Verification

```bash
docker exec -it comfyui-ltx-api bash -c "cat /opt/ComfyUI/comfyui_18188.log | grep -i gguf"
```

---

## Part 5: Web UI Access

Open [http://localhost:8188](http://localhost:8188) in your browser once.

---

## Part 6: Get Your `workflow_api.json`

Build your LTX-2.3 Image-to-Video (I2V) workflow using the **Unet Loader (GGUF)** node in ComfyUI.

### LTX-2.3 GGUF I2V Workflow Blueprint

#### 1. Node List & Parameter Configuration

| Node # | Node Type | Configuration & Parameters |
| :---: | :--- | :--- |
| **1** | **CLIPLoader (GGUF)** | • `clip_name`: `t5xxl_fp8_e4m3fn.safetensors`<br>• `type`: `sd3` |
| **2** | **CLIP Text Encode (Positive)** | • `text`: `"stickman doing a backflip, smooth 2d animation, line art style"` |
| **3** | **CLIP Text Encode (Negative)** | • `text`: `"3d render, realistic human skin, noise, blur, low quality"` |
| **4** | **Unet Loader (GGUF)** | • `unet_name`: `ltx-2.3-22b-dev-Q6_K.gguf` |
| **5** | **Load Image** | • Upload base stickman image (`.png`) |
| **6** | **Load VAE** | • `vae_name`: `taeltx2_3.safetensors` |
| **7** | **VAE Encode** | • *Default settings* |
| **8** | **KSampler** | • `steps`: `25`<br>• `cfg`: `3.0`<br>• `sampler_name`: `euler`<br>• `scheduler`: `normal`<br>• `denoise`: `0.90` |
| **9** | **VAE Decode** | • *Default settings* |
| **10** | **Save Image** | • `filename_prefix`: `ltx` |

#### 2. Wire Connection Map

```mermaid
graph TD
    CLIP["CLIPLoader (GGUF)"] -->|CLIP| Pos["CLIP Text Encode (Positive)"]
    CLIP -->|CLIP| Neg["CLIP Text Encode (Negative)"]
    Unet["Unet Loader (GGUF)"] -->|MODEL| KSampler["KSampler"]
    Pos -->|CONDITIONING| KSampler
    Neg -->|CONDITIONING| KSampler
    Img["Load Image"] -->|IMAGE| VAEEnc["VAE Encode"]
    VAE["Load VAE"] -->|VAE| VAEEnc
    VAE -->|VAE| VAEDec["VAE Decode"]
    VAEEnc -->|LATENT| KSampler
    KSampler -->|LATENT| VAEDec
    VAEDec -->|IMAGE| SaveImg["Save Image"]
```

<details>
<summary><b>ASCII Wire Connection Map (Click to expand)</b></summary>

```text
[CLIPLoader (GGUF)] ── CLIP ──┬──> [CLIP Text Encode (Positive)] (clip)
                              └──> [CLIP Text Encode (Negative)] (clip)

[Unet Loader (GGUF)] ── MODEL ─────────────────────────────────────> [KSampler] (model)

[CLIP Text Encode (Positive)] ── CONDITIONING ─────────────────────> [KSampler] (positive)

[CLIP Text Encode (Negative)] ── CONDITIONING ─────────────────────> [KSampler] (negative)

[Load Image] ── IMAGE ──> [VAE Encode] (pixels)

[Load VAE] ── VAE ──────┬──> [VAE Encode] (vae)
                        └──> [VAE Decode] (vae)

[VAE Encode] ── LATENT ───────────────────────────────────────────> [KSampler] (latent_image)

[KSampler] ── LATENT ─────────────────────────────────────────────> [VAE Decode] (samples)

[VAE Decode] ── IMAGE ────────────────────────────────────────────> [Save Image] (images)
```
</details>

#### 3. Workflow Diagram

![workflow graph screenshot](workflows/comfy_ltx2.3_workflow.png)

---

## Part 7: Export JSON

1. Open Settings ⚙️ -> Enable **"Enable Dev mode Options"**.
2. Click **"Save (API Format)"** and place the downloaded `comfy_ltx2.3_workflow.json` file in `comfyui-ltx/workflows/comfy_ltx2.3_workflow.json`.

---

## Step 8: Node.js Integration Code (`stickmanGenerator.js`)

