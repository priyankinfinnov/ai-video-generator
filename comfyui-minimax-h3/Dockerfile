# Step 1: Base image with PyTorch 2.5.1 + CUDA 12.4 + cuDNN 9
FROM pytorch/pytorch:2.5.1-cuda12.4-cudnn9-runtime

# Prevent interactive prompts during installation
ENV DEBIAN_FRONTEND=noninteractive
ENV PYTHONUNBUFFERED=1

# Step 2: Install system dependencies, Git, & FFmpeg
RUN apt-get update && apt-get install -y --no-install-recommends \
    git \
    wget \
    ffmpeg \
    libgl1 \
    libglib2.0-0 \
    build-essential \
    python3-dev \
    && rm -rf /var/lib/apt/lists/*

# Step 3: Set working directory
WORKDIR /app

# Step 4: Clone ComfyUI core (latest release for MiniMax H3 support)
RUN git clone https://github.com/comfyanonymous/ComfyUI.git /app/ComfyUI

# Step 5: Install ComfyUI requirements & dependencies for MiniMax H3 GGUF
WORKDIR /app/ComfyUI
RUN pip install --no-cache-dir -r requirements.txt \
    && pip install --no-cache-dir \
    gguf \
    transformers \
    accelerate \
    sentencepiece \
    protobuf \
    imageio \
    imageio-ffmpeg \
    opencv-python-headless \
    scipy \
    einops \
    huggingface-hub \
    timm \
    diffusers \
    torchaudio \
    torchvision \
    triton \
    sageattention

# Step 6: Install Required Custom Nodes for MiniMax-H3-GGUF Workflows

# 6a. ComfyUI-GGUF by molbal (Required for UnetLoaderGGUFDynamicVRAM and MiniMax H3 GGUF models)
RUN git clone https://github.com/molbal/ComfyUI-GGUF.git /app/ComfyUI/custom_nodes/ComfyUI-GGUF \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI-GGUF/requirements.txt ]; then pip install --no-cache-dir -r /app/ComfyUI/custom_nodes/ComfyUI-GGUF/requirements.txt || true; fi

# 6b. ComfyUI-VideoHelperSuite (Required for CreateVideo, GetVideoComponents, SaveVideo nodes)
RUN git clone https://github.com/Kosinkadink/ComfyUI-VideoHelperSuite.git /app/ComfyUI/custom_nodes/ComfyUI-VideoHelperSuite \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI-VideoHelperSuite/requirements.txt ]; then pip install --no-cache-dir -r /app/ComfyUI/custom_nodes/ComfyUI-VideoHelperSuite/requirements.txt || true; fi

# 6c. ComfyUI-Custom-Scripts (Provides ComfyMathExpression and extra node helpers)
RUN git clone https://github.com/pythongosssss/ComfyUI-Custom-Scripts.git /app/ComfyUI/custom_nodes/ComfyUI-Custom-Scripts || true

# 6d. ComfyUI-KJNodes (Provides ResolutionSelector, Patch Sage Attention KJ, and EasyCache nodes)
RUN git clone https://github.com/kijai/ComfyUI-KJNodes.git /app/ComfyUI/custom_nodes/ComfyUI-KJNodes \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI-KJNodes/requirements.txt ]; then pip install --no-cache-dir -r /app/ComfyUI/custom_nodes/ComfyUI-KJNodes/requirements.txt || true; fi

# 6e. ComfyUI-SolAttn_triton (Provides Patch Sol-Attn Triton GPU kernel attention acceleration)
RUN git clone https://github.com/kijai/ComfyUI-SolAttn_triton.git /app/ComfyUI/custom_nodes/ComfyUI-SolAttn_triton \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI-SolAttn_triton/requirements.txt ]; then pip install --no-cache-dir -r /app/ComfyUI/custom_nodes/ComfyUI-SolAttn_triton/requirements.txt || true; fi

# 6f. ComfyUI-Manager (Allows installing & updating custom nodes directly via Web UI)
RUN git clone https://github.com/ltdrdata/ComfyUI-Manager.git /app/ComfyUI/custom_nodes/ComfyUI-Manager \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI-Manager/requirements.txt ]; then pip install --no-cache-dir -r /app/ComfyUI/custom_nodes/ComfyUI-Manager/requirements.txt || true; fi

# 6g. ComfyUI-MiniMaxH3-Easy (Unified inputs & simplified MiniMax H3 workflow nodes)
RUN git clone https://github.com/nkxx188/ComfyUI-MiniMaxH3-Easy.git /app/ComfyUI/custom_nodes/ComfyUI-MiniMaxH3-Easy \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI-MiniMaxH3-Easy/requirements.txt ]; then pip install --no-cache-dir -r /app/ComfyUI/custom_nodes/ComfyUI-MiniMaxH3-Easy/requirements.txt || true; fi

# Step 7: Expose API port
EXPOSE 8188

# Step 8: Entrypoint command to start ComfyUI with manager enabled and high VRAM optimization
CMD ["python", "main.py", "--listen", "0.0.0.0", "--port", "8188", "--enable-manager", "--highvram", "--enable-dynamic-vram", "--disable-pinned-memory", "--fp16-intermediates"]
