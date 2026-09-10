# Step 1: Base image with PyTorch 2.5.1 + CUDA 12.4 + cuDNN 9 (reused from local host cache)
FROM pytorch/pytorch:2.5.1-cuda12.4-cudnn9-runtime

# Prevent interactive prompts during installation
ENV DEBIAN_FRONTEND=noninteractive
ENV PYTHONUNBUFFERED=1

# Step 2: Install system dependencies & FFmpeg with APT package caching
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    libgl1 \
    libglib2.0-0 \
    procps \
    && rm -rf /var/lib/apt/lists/*

# Step 3: Set working directory
WORKDIR /app

# Step 4: Install Python packages with BuildKit pip caching
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install --no-cache-dir \
    torchvision \
    spandrel \
    safetensors \
    opencv-python-headless \
    numpy \
    pillow \
    tqdm

# Step 5: Copy keep-alive daemon script
COPY keep_alive.py /app/keep_alive.py

# Step 6: Default entrypoint
CMD ["python", "/app/keep_alive.py"]
