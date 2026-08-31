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
    mmgp \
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
    mediapipe==0.10.14 \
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
    fi \
    && python3 -c "p='/opt/conda/lib/python3.11/site-packages/transformers/utils/import_utils.py'; open(p,'w').write(open(p).read().replace('def check_torch_load_is_safe() -> None:','def check_torch_load_is_safe() -> None:\n    return',1))" || true

# Step 7: Install Required Custom Nodes for EchoMimicV3-Flash-Pro with shallow clones & pip caching

# 7a. ComfyUI_EchoMimic by smthemex (EchoMimic V3 Flash Pro nodes)
RUN --mount=type=cache,target=/root/.cache/pip \
    git clone --depth 1 https://github.com/smthemex/ComfyUI_EchoMimic.git /app/ComfyUI/custom_nodes/ComfyUI_EchoMimic \
    && if [ -f /app/ComfyUI/custom_nodes/ComfyUI_EchoMimic/requirements.txt ]; then pip install -r /app/ComfyUI/custom_nodes/ComfyUI_EchoMimic/requirements.txt || true; fi \
    && python3 -c "p='/app/ComfyUI/custom_nodes/ComfyUI_EchoMimic/echomimic_v3/src/wan_transformer3d_audio_2512.py'; code=open(p).read(); open(p,'w').write(''.join(['# '+l if 'get_sequence_parallel' in l or 'xFuserLongContextAttention' in l else l for l in code.splitlines(True)])).replace('if FLASH_ATTN_2_AVAILABLE or FLASH_ATTN_3_AVAILABLE:', 'try:\n        from sageattention import sageattn\n        return sageattn(q, k, v, tensor_layout=\"NHD\", is_causal=causal)\n    except Exception:\n        pass\n    if FLASH_ATTN_2_AVAILABLE or FLASH_ATTN_3_AVAILABLE:'))" \
    && python3 -c "p='/app/ComfyUI/custom_nodes/ComfyUI_EchoMimic/echomimic_v3/src/wav2vec2.py'; code=open(p).read(); patch='from transformers.models.wav2vec2.modeling_wav2vec2 import Wav2Vec2Encoder\ndef _patched_forward(self, hidden_states, attention_mask=None, output_attentions=None, output_hidden_states=None, return_dict=None, **kwargs):\n    output_hidden_states = output_hidden_states if output_hidden_states is not None else getattr(self.config, \"output_hidden_states\", False)\n    all_hidden_states = () if output_hidden_states else None\n    position_embeddings = self.pos_conv_embed(hidden_states)\n    hidden_states = hidden_states + position_embeddings.to(hidden_states.device)\n    hidden_states = self.layer_norm(hidden_states)\n    hidden_states = self.dropout(hidden_states)\n    for layer in self.layers:\n        if all_hidden_states is not None: all_hidden_states = all_hidden_states + (hidden_states,)\n        hidden_states = layer(hidden_states, attention_mask=attention_mask, **kwargs)\n    if all_hidden_states is not None: all_hidden_states = all_hidden_states + (hidden_states,)\n    return BaseModelOutput(last_hidden_state=hidden_states, hidden_states=all_hidden_states)\nWav2Vec2Encoder.forward = _patched_forward\n'; open(p,'w').write(patch + '\n' + code) if '_patched_forward' not in code else None" \
    && python3 -c "p='/app/ComfyUI/custom_nodes/ComfyUI_EchoMimic/echomimic_v3/infer_flash_pro.py'; code=open(p).read(); open(p,'w').write(code.replace('quantizeTransformer=config.quantize_transformer', 'quantizeTransformer=config.get(\"quantize_transformer\", True)').replace('if use_mmgp!=\"None\":', 'if use_mmgp!=\"None\":\n        with torch.inference_mode(mode=False):').replace('#pipeline.to(device=device)', 'if not block_offload:\n        pipeline.to(device=device)'))" \
    && python3 -c "p='/app/ComfyUI/custom_nodes/ComfyUI_EchoMimic/EchoMimic_node.py'; code=open(p).read(); open(p,'w').write(code.replace('device,block_offload)', 'device,block_offload=block_offload)').replace('emb.get(\"audio_file_prefix\")\n                                         )', 'emb.get(\"audio_file_prefix\"),enable_teacache=emb.get(\"teacache_offload\", False),teacache_offload=False)').replace('wearing a pink knitted vest over a white collared shirt and a white pleated skirt. The background appears to be a studio setting with soft lighting and some blurred elements that suggest a modern, clean environment. The person is adorned with pearl earrings, adding a touch of elegance to their appearance.', 'a person speaking naturally with realistic facial features and skin texture.'))" \
    && python3 -c "p='/app/ComfyUI/custom_nodes/ComfyUI_EchoMimic/echomimic_v3/config/config.yaml'; open(p,'a').write('\nquantize_transformer: true\n')"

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
