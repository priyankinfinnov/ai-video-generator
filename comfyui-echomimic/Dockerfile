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

# Step 4: Pre-install heavy Python dependencies using BuildKit pip cache mount
# Pruned specifically for EchoMimicV3-Flash-Pro (retina-face & tensorflow omitted for small footprint & zero legacy conflicts)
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
    sageattention \
    mediapipe \
    ultralytics \
    lpips \
    torchmetrics \
    torchtyping \
    ftfy

# Step 5: Clone ComfyUI core (pinned to stable release tag v0.31.0)
RUN git clone --depth 1 --branch v0.31.0 https://github.com/Comfy-Org/ComfyUI.git /app/ComfyUI

# Step 6: Install ComfyUI core requirements using BuildKit cache mount & fix PyTorch 2.5 type hint bug in comfy_kitchen
WORKDIR /app/ComfyUI
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install -r requirements.txt \
    && if [ -f /opt/conda/lib/python3.11/site-packages/comfy_kitchen/backends/eager/na.py ]; then \
       sed -i 's/list\[int\]/List\[int\]/g; s/list\[bool\]/List\[bool\]/g; 1s/^/from typing import List\n/' /opt/conda/lib/python3.11/site-packages/comfy_kitchen/backends/eager/na.py || true; \
    fi

# Step 7: Install Required Custom Nodes for EchoMimicV3-Flash-Pro with shallow clones & pip caching

# 7a. ComfyUI_EchoMimic by smthemex (EchoMimic V3 Flash Pro nodes)
RUN --mount=type=cache,target=/root/.cache/pip \
    git clone --depth 1 https://github.com/smthemex/ComfyUI_EchoMimic.git /app/ComfyUI/custom_nodes/ComfyUI_EchoMimic \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI_EchoMimic/requirements.txt ]; then pip install -r /app/ComfyUI/custom_nodes/ComfyUI_EchoMimic/requirements.txt || true; fi

# 7b. ComfyUI-VideoHelperSuite (Video combining, frame loading, audio muxing, and SaveVideo nodes)
RUN --mount=type=cache,target=/root/.cache/pip \
    git clone --depth 1 https://github.com/Kosinkadink/ComfyUI-VideoHelperSuite.git /app/ComfyUI/custom_nodes/ComfyUI-VideoHelperSuite \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI-VideoHelperSuite/requirements.txt ]; then pip install -r /app/ComfyUI/custom_nodes/ComfyUI-VideoHelperSuite/requirements.txt || true; fi

# 7c. ComfyUI-KJNodes (KJ utility nodes, ResolutionSelector, SageAttention patch)
RUN --mount=type=cache,target=/root/.cache/pip \
    git clone --depth 1 https://github.com/kijai/ComfyUI-KJNodes.git /app/ComfyUI/custom_nodes/ComfyUI-KJNodes \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI-KJNodes/requirements.txt ]; then pip install -r /app/ComfyUI/custom_nodes/ComfyUI-KJNodes/requirements.txt || true; fi

# 7d. ComfyUI-Custom-Scripts (Math expressions and UI helpers)
RUN git clone --depth 1 https://github.com/pythongosssss/ComfyUI-Custom-Scripts.git /app/ComfyUI/custom_nodes/ComfyUI-Custom-Scripts || true

# 7e. ComfyUI-Manager (Node management & dynamic package updates)
RUN --mount=type=cache,target=/root/.cache/pip \
    git clone --depth 1 https://github.com/ltdrdata/ComfyUI-Manager.git /app/ComfyUI/custom_nodes/ComfyUI-Manager \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI-Manager/requirements.txt ]; then pip install -r /app/ComfyUI/custom_nodes/ComfyUI-Manager/requirements.txt || true; fi \
    && if [ -f /app/ComfyUI/manager_requirements.txt ]; then pip install -r /app/ComfyUI/manager_requirements.txt || true; fi

# Step 8: Expose API port
EXPOSE 8188

# Step 9: Entrypoint command to start ComfyUI with manager enabled and VRAM optimizations
CMD ["python", "main.py", "--listen", "0.0.0.0", "--port", "8188", "--enable-manager", "--highvram", "--fp16-intermediates"]
