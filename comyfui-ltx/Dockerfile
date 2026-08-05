# Step 1: Base image with PyTorch 2.5.1 + CUDA 12.4 + cuDNN 9
FROM pytorch/pytorch:2.5.1-cuda12.4-cudnn9-runtime

# Prevent interactive prompts during installation
ENV DEBIAN_FRONTEND=noninteractive
ENV PYTHONUNBUFFERED=1

# Step 2: Install system dependencies & Git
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

# Step 4: Clone ComfyUI core
RUN git clone https://github.com/comfyanonymous/ComfyUI.git /app/ComfyUI

# Step 5: Install ComfyUI & custom node core dependencies
WORKDIR /app/ComfyUI
RUN pip install --no-cache-dir -r requirements.txt \
    && pip install --no-cache-dir gguf transformers accelerate sentencepiece protobuf imageio imageio-ffmpeg opencv-python-headless scipy einops huggingface-hub

# Step 6: Install Required Custom Nodes
# 6a. ComfyUI-GGUF (Required for loading .gguf diffusion models)
RUN git clone https://github.com/city96/ComfyUI-GGUF.git /app/ComfyUI/custom_nodes/ComfyUI-GGUF \
    && pip install --no-cache-dir -r /app/ComfyUI/custom_nodes/ComfyUI-GGUF/requirements.txt || true

# 6b. ComfyUI-LTXVideo (Official Lightricks LTX Video custom nodes)
RUN git clone https://github.com/Lightricks/ComfyUI-LTXVideo.git /app/ComfyUI/custom_nodes/ComfyUI-LTXVideo \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI-LTXVideo/requirements.txt ]; then pip install --no-cache-dir -r /app/ComfyUI/custom_nodes/ComfyUI-LTXVideo/requirements.txt; fi

# 6c. ComfyUI-VideoHelperSuite (Required for combining frames into MP4/WebM API outputs)
RUN git clone https://github.com/Kosinkadink/ComfyUI-VideoHelperSuite.git /app/ComfyUI/custom_nodes/ComfyUI-VideoHelperSuite \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI-VideoHelperSuite/requirements.txt ]; then pip install --no-cache-dir -r /app/ComfyUI/custom_nodes/ComfyUI-VideoHelperSuite/requirements.txt; fi

# Step 7: Expose API port
EXPOSE 8188

# Step 8: Entrypoint command to start ComfyUI with API binding
CMD ["python", "main.py", "--listen", "0.0.0.0", "--port", "8188", "--highvram"]