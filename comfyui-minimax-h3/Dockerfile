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
    python3-dev

# Step 3: Set working directory
WORKDIR /app

# Step 4: Pre-install heavy Python dependencies using BuildKit pip cache mount
# Moving this before git clone ensures multi-GB Python package layers are cached independently of ComfyUI version changes.
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install \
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

# Step 5: Clone ComfyUI core (pinned to stable release tag v0.36.0 for fused encoder kernel)
RUN git clone --depth 1 --branch v0.36.0 https://github.com/Comfy-Org/ComfyUI.git /app/ComfyUI

# Step 6: Install ComfyUI core requirements using BuildKit cache mount & fix PyTorch 2.5 type hint bug in comfy_kitchen
WORKDIR /app/ComfyUI
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install -r requirements.txt \
    && if [ -f /opt/conda/lib/python3.11/site-packages/comfy_kitchen/backends/eager/na.py ]; then \
       sed -i 's/list\[int\]/List\[int\]/g; s/list\[bool\]/List\[bool\]/g; 1s/^/from typing import List\n/' /opt/conda/lib/python3.11/site-packages/comfy_kitchen/backends/eager/na.py || true; \
    fi \
    && if [ -f /opt/conda/lib/python3.11/site-packages/comfy_kitchen/backends/eager/sol_attn.py ]; then \
       sed -i 's/list\[int\]/List\[int\]/g; 1s/^/from typing import List\n/' /opt/conda/lib/python3.11/site-packages/comfy_kitchen/backends/eager/sol_attn.py || true; \
    fi \
    && if [ -f /opt/conda/lib/python3.11/site-packages/comfy_kitchen/backends/eager/conv3d.py ]; then \
       sed -i 's/stride: list\[int\]/stride: List\[int\]/g; 1s/^/from typing import List\n/' /opt/conda/lib/python3.11/site-packages/comfy_kitchen/backends/eager/conv3d.py || true; \
    fi \
    && if [ -f /opt/conda/lib/python3.11/site-packages/comfy_kitchen/backends/eager/group_norm_pad3d.py ]; then \
       sed -i 's/pad: list\[int\]/pad: List\[int\]/g; 1s/^/from typing import List\n/' /opt/conda/lib/python3.11/site-packages/comfy_kitchen/backends/eager/group_norm_pad3d.py || true; \
    fi

# Step 7: Install Required Custom Nodes for MiniMax-H3-GGUF Workflows with shallow clones & pip caching

# 7a. ComfyUI-GGUF by molbal (Required for UnetLoaderGGUFDynamicVRAM and MiniMax H3 GGUF models)
RUN --mount=type=cache,target=/root/.cache/pip \
    git clone --depth 1 https://github.com/molbal/ComfyUI-GGUF.git /app/ComfyUI/custom_nodes/ComfyUI-GGUF \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI-GGUF/requirements.txt ]; then pip install -r /app/ComfyUI/custom_nodes/ComfyUI-GGUF/requirements.txt || true; fi

# 7b. ComfyUI-VideoHelperSuite (Required for CreateVideo, GetVideoComponents, SaveVideo nodes)
RUN --mount=type=cache,target=/root/.cache/pip \
    git clone --depth 1 https://github.com/Kosinkadink/ComfyUI-VideoHelperSuite.git /app/ComfyUI/custom_nodes/ComfyUI-VideoHelperSuite \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI-VideoHelperSuite/requirements.txt ]; then pip install -r /app/ComfyUI/custom_nodes/ComfyUI-VideoHelperSuite/requirements.txt || true; fi

# 7c. ComfyUI-Custom-Scripts (Provides ComfyMathExpression and extra node helpers)
RUN git clone --depth 1 https://github.com/pythongosssss/ComfyUI-Custom-Scripts.git /app/ComfyUI/custom_nodes/ComfyUI-Custom-Scripts || true

# 7d. ComfyUI-KJNodes (Provides ResolutionSelector, Patch Sage Attention KJ, and EasyCache nodes)
RUN --mount=type=cache,target=/root/.cache/pip \
    git clone --depth 1 https://github.com/kijai/ComfyUI-KJNodes.git /app/ComfyUI/custom_nodes/ComfyUI-KJNodes \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI-KJNodes/requirements.txt ]; then pip install -r /app/ComfyUI/custom_nodes/ComfyUI-KJNodes/requirements.txt || true; fi

# 7e. ComfyUI-SolAttn_triton (Provides Patch Sol-Attn Triton GPU kernel attention acceleration)
RUN --mount=type=cache,target=/root/.cache/pip \
    git clone --depth 1 https://github.com/kijai/ComfyUI-SolAttn_triton.git /app/ComfyUI/custom_nodes/ComfyUI-SolAttn_triton \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI-SolAttn_triton/requirements.txt ]; then pip install -r /app/ComfyUI/custom_nodes/ComfyUI-SolAttn_triton/requirements.txt || true; fi

# 7f. ComfyUI-Manager (Allows installing & updating custom nodes directly via Web UI)
RUN --mount=type=cache,target=/root/.cache/pip \
    git clone --depth 1 https://github.com/ltdrdata/ComfyUI-Manager.git /app/ComfyUI/custom_nodes/ComfyUI-Manager \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI-Manager/requirements.txt ]; then pip install -r /app/ComfyUI/custom_nodes/ComfyUI-Manager/requirements.txt || true; fi \
    && if [ -f /app/ComfyUI/manager_requirements.txt ]; then pip install -r /app/ComfyUI/manager_requirements.txt || true; fi

# 7g. ComfyUI-MiniMaxH3-Easy (Unified inputs & simplified MiniMax H3 workflow nodes)
RUN --mount=type=cache,target=/root/.cache/pip \
    git clone --depth 1 https://github.com/nkxx188/ComfyUI-MiniMaxH3-Easy.git /app/ComfyUI/custom_nodes/ComfyUI-MiniMaxH3-Easy \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI-MiniMaxH3-Easy/requirements.txt ]; then pip install -r /app/ComfyUI/custom_nodes/ComfyUI-MiniMaxH3-Easy/requirements.txt || true; fi

# 7h. ComfyUI-MiniMax-H3-Turbo (MiniMax H3 Turbo speedup custom nodes)
# Note: patch_turbo.py applies a failsafe fix to ComfyUI-MiniMax-H3-Turbo's __init__.py.
# Upstream ComfyUI-MiniMax-H3-Turbo's _unique_t function originally omitted audio reference condition
# timesteps (has_aud_cond) when computing silu(t_emb) rows. When LoadAudio is connected to
# MiniMaxH3ReferenceToVideo, this caused a shape mismatch error in adaln_proj (tensor a vs tensor b).
# Executing patch_turbo.py during image build fixes _unique_t alignment and adds a shape-matching failsafe.
COPY patch_turbo.py /app/ComfyUI/patch_turbo.py
RUN --mount=type=cache,target=/root/.cache/pip \
    git clone --depth 1 https://github.com/larryvrh/ComfyUI-MiniMax-H3-Turbo.git /app/ComfyUI/custom_nodes/ComfyUI-MiniMax-H3-Turbo \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI-MiniMax-H3-Turbo/requirements.txt ]; then pip install -r /app/ComfyUI/custom_nodes/ComfyUI-MiniMax-H3-Turbo/requirements.txt || true; fi \
    && python /app/ComfyUI/patch_turbo.py

# 7i. Comfyui-Sparse-SLA-Attention (Provides H3SLAAttention node for MiniMax H3 block-sparse attention acceleration)
RUN git clone --depth 1 https://github.com/BetaDoggo/Comfyui-Sparse-SLA-Attention.git /app/ComfyUI/custom_nodes/Comfyui-Sparse-SLA-Attention || true

# 7j. ComfyUI_MiniMax_H3_Master_Extender (Master multishot node with PDD + 3D latent upscaler + continuity architecture)
RUN --mount=type=cache,target=/root/.cache/pip \
    git clone --depth 1 -b feat/prompt-editor https://github.com/ganarajpr/ComfyUI-MiniMax-H3-Master-Extender-Custom-built-with-Astra-6-.git /app/ComfyUI/custom_nodes/ComfyUI_MiniMax_H3_Master_Extender \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI_MiniMax_H3_Master_Extender/requirements.txt ]; then pip install -r /app/ComfyUI/custom_nodes/ComfyUI_MiniMax_H3_Master_Extender/requirements.txt || true; fi

# 7k. Comfyui_Minimax_h3_latent_Upscaler (Provides MinimaxH3LatentUpscaler3D and MMH3SplitUpscale nodes)
RUN --mount=type=cache,target=/root/.cache/pip \
    git clone --depth 1 https://github.com/xmarre/Comfyui_Minimax_h3_latent_Upscaler.git /app/ComfyUI/custom_nodes/Comfyui_Minimax_h3_latent_Upscaler \
    && if [ -f /app/ComfyUI/custom_nodes/Comfyui_Minimax_h3_latent_Upscaler/requirements.txt ]; then pip install -r /app/ComfyUI/custom_nodes/Comfyui_Minimax_h3_latent_Upscaler/requirements.txt || true; fi

# 7l. ComfyUI-MiniMax-H3-PDD-Acc (Provides MiniMaxH3PDDAccApply and MiniMaxH3PDDAccScheduler nodes)
RUN --mount=type=cache,target=/root/.cache/pip \
    git clone --depth 1 https://github.com/Jalen-Brunson/ComfyUI-MiniMax-H3-PDD-Acc.git /app/ComfyUI/custom_nodes/ComfyUI-MiniMax-H3-PDD-Acc \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI-MiniMax-H3-PDD-Acc/requirements.txt ]; then pip install -r /app/ComfyUI/custom_nodes/ComfyUI-MiniMax-H3-PDD-Acc/requirements.txt || true; fi

# Step 8: Expose API port
EXPOSE 8188

# Step 9: Entrypoint command to start ComfyUI with manager enabled, high VRAM optimization, and fast fp16 accumulation
CMD ["python", "main.py", "--listen", "0.0.0.0", "--port", "8188", "--enable-manager", "--highvram", "--enable-dynamic-vram", "--fp16-intermediates", "--fast", "fp16_accumulation"]



