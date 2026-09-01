# Step 1: Base image with PyTorch 2.5.1 + CUDA 12.4 + cuDNN 9
FROM pytorch/pytorch:2.5.1-cuda12.4-cudnn9-runtime

# Prevent interactive prompts during installation
ENV DEBIAN_FRONTEND=noninteractive
ENV PYTHONUNBUFFERED=1

# Step 2: Install system dependencies, Git, & FFmpeg with APT package caching
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends \
    git \
    wget \
    ffmpeg \
    libgl1 \
    libglib2.0-0 \
    build-essential \
    python3-dev \
    pkg-config

# Step 3: Set working directory
WORKDIR /app

# Step 4: Pre-install heavy Python dependencies while preserving base PyTorch 2.5.1
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install \
    transformers \
    diffusers \
    accelerate \
    einops \
    omegaconf \
    easydict \
    decord \
    librosa \
    soundfile \
    pyloudnorm \
    moviepy \
    av \
    ffmpeg-python \
    opencv-python-headless \
    pillow \
    scipy \
    huggingface-hub \
    timm \
    sentencepiece \
    protobuf \
    triton \
    mediapipe==0.10.14 \
    ultralytics \
    lpips \
    ftfy

# Step 5: Clone ComfyUI core (pinned to stable release tag v0.31.0)
RUN git clone --depth 1 --branch v0.31.0 https://github.com/Comfy-Org/ComfyUI.git /app/ComfyUI

# Step 6: Install ComfyUI core requirements using BuildKit cache mount
WORKDIR /app/ComfyUI
RUN --mount=type=cache,target=/root/.cache/pip \
    sed -i '/^torch/d; /^torchvision/d; /^torchaudio/d' requirements.txt \
    && pip install -r requirements.txt \
    && if [ -f /opt/conda/lib/python3.11/site-packages/comfy_kitchen/backends/eager/na.py ]; then \
       sed -i 's/list\[int\]/List\[int\]/g; s/list\[bool\]/List\[bool\]/g; 1s/^/from typing import List\n/' /opt/conda/lib/python3.11/site-packages/comfy_kitchen/backends/eager/na.py || true; \
    fi

# Step 7: Install Required Custom Nodes for SoulX-FlashHead with shallow clones & pip caching

# 7a. ComfyUI_RH_FlashHead by HM-RunningHub (SoulX-FlashHead custom nodes)
COPY patch_nodes.py /app/ComfyUI/patch_nodes.py
RUN --mount=type=cache,target=/root/.cache/pip \
    (git clone --depth 1 https://github.com/HM-RunningHub/ComfyUI_RH_FlashHead.git /app/ComfyUI/custom_nodes/ComfyUI_RH_FlashHead || true) \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI_RH_FlashHead/requirements.txt ]; then \
       sed -i '/^torch/d; /^torchvision/d; /^torchaudio/d; /^optimum/d' /app/ComfyUI/custom_nodes/ComfyUI_RH_FlashHead/requirements.txt \
       && pip install -r /app/ComfyUI/custom_nodes/ComfyUI_RH_FlashHead/requirements.txt || true; \
    fi \
    && python3 /app/ComfyUI/patch_nodes.py

# 7b. ComfyUI-VideoHelperSuite (Video combining, frame loading, audio muxing, and SaveVideo nodes)
RUN --mount=type=cache,target=/root/.cache/pip \
    (git clone --depth 1 https://github.com/Kosinkadink/ComfyUI-VideoHelperSuite.git /app/ComfyUI/custom_nodes/ComfyUI-VideoHelperSuite || true) \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI-VideoHelperSuite/requirements.txt ]; then \
       sed -i '/^torch/d; /^torchvision/d; /^torchaudio/d; /^optimum/d' /app/ComfyUI/custom_nodes/ComfyUI-VideoHelperSuite/requirements.txt \
       && pip install -r /app/ComfyUI/custom_nodes/ComfyUI-VideoHelperSuite/requirements.txt || true; \
    fi

# 7c. ComfyUI-KJNodes (KJ utility nodes, ResolutionSelector)
RUN --mount=type=cache,target=/root/.cache/pip \
    (git clone --depth 1 https://github.com/kijai/ComfyUI-KJNodes.git /app/ComfyUI/custom_nodes/ComfyUI-KJNodes || true) \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI-KJNodes/requirements.txt ]; then \
       sed -i '/^torch/d; /^torchvision/d; /^torchaudio/d; /^optimum/d' /app/ComfyUI/custom_nodes/ComfyUI-KJNodes/requirements.txt \
       && pip install -r /app/ComfyUI/custom_nodes/ComfyUI-KJNodes/requirements.txt || true; \
    fi

# 7d. ComfyUI-Custom-Scripts (Math expressions and UI helpers)
RUN git clone --depth 1 https://github.com/pythongosssss/ComfyUI-Custom-Scripts.git /app/ComfyUI/custom_nodes/ComfyUI-Custom-Scripts || true

# 7e. ComfyUI-Manager (Node management & dynamic package updates)
RUN --mount=type=cache,target=/root/.cache/pip \
    (git clone --depth 1 https://github.com/ltdrdata/ComfyUI-Manager.git /app/ComfyUI/custom_nodes/ComfyUI-Manager || true) \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI-Manager/requirements.txt ]; then \
       sed -i '/^torch/d; /^torchvision/d; /^torchaudio/d; /^optimum/d' /app/ComfyUI/custom_nodes/ComfyUI-Manager/requirements.txt \
       && pip install -r /app/ComfyUI/custom_nodes/ComfyUI-Manager/requirements.txt || true; \
    fi \
    && if [ -f /app/ComfyUI/manager_requirements.txt ]; then \
       sed -i '/^torch/d; /^torchvision/d; /^torchaudio/d; /^optimum/d' /app/ComfyUI/manager_requirements.txt \
       && pip install -r /app/ComfyUI/manager_requirements.txt || true; \
    fi

# 7f. Re-align and lock PyTorch 2.5.1 + CUDA 12.4 + torchvision 0.20.1 binary extensions + sageattention + torchsde + optimum quanto
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install --no-deps torchsde trampoline optimum optimum-quanto sageattention \
    && pip install --no-deps --force-reinstall torch==2.5.1 torchvision==0.20.1 torchaudio==2.5.1 --extra-index-url https://download.pytorch.org/whl/cu124

# Step 8: Expose API port
EXPOSE 8188

# Step 9: Entrypoint command to start ComfyUI with manager enabled and VRAM optimizations
CMD ["python", "main.py", "--listen", "0.0.0.0", "--port", "8188", "--enable-manager", "--highvram", "--fp16-intermediates"]
