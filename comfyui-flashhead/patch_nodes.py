import re
import os

nodes_path = "/app/ComfyUI/custom_nodes/ComfyUI_RH_FlashHead/nodes.py"
if os.path.exists(nodes_path):
    with open(nodes_path, "r", encoding="utf-8") as f:
        content = f.read()

    # Add OUTPUT_NODE = True and UI output format to RunningHub_FlashHead_Sampler
    if "OUTPUT_NODE" not in content:
        content = re.sub(
            r'class RunningHub_FlashHead_Sampler:([^\n]*\n)',
            r'class RunningHub_FlashHead_Sampler:\1    OUTPUT_NODE = True\n',
            content
        )
    content = content.replace(
        "return (self.create_video_object(output_path), )",
        'return {"ui": {"videos": [{"filename": os.path.basename(output_path), "subfolder": "", "type": "output"}]}}'
    )
    with open(nodes_path, "w", encoding="utf-8") as f:
        f.write(content)
    print("[PATCH] Successfully patched RunningHub_FlashHead_Sampler node for ComfyUI API outputs!")

pipeline_path = "/app/ComfyUI/custom_nodes/ComfyUI_RH_FlashHead/flash_head/src/pipeline/flash_head_pipeline.py"
if os.path.exists(pipeline_path):
    with open(pipeline_path, "r", encoding="utf-8") as f:
        p_content = f.read()

    # Disable COMPILE_MODEL and COMPILE_VAE to prevent dynamic 3D Conv recompilation overhead on Wan VAE
    p_content = p_content.replace("COMPILE_MODEL = True", "COMPILE_MODEL = False")
    p_content = p_content.replace("COMPILE_VAE = True", "COMPILE_VAE = False")

    if "self.audio_encoder.config.output_hidden_states = True" not in p_content:
        p_content = p_content.replace(
            "self.audio_encoder = Wav2Vec2Model.from_pretrained(wav2vec_dir, local_files_only=True).to(self.device)",
            "self.audio_encoder = Wav2Vec2Model.from_pretrained(wav2vec_dir, local_files_only=True).to(self.device)\n        self.audio_encoder.config.output_hidden_states = True"
        )

    with open(pipeline_path, "w", encoding="utf-8") as f:
        f.write(p_content)
    print("[PATCH] Successfully set COMPILE_MODEL = False and COMPILE_VAE = False in flash_head_pipeline.py!")

wav2vec_code = """from transformers import Wav2Vec2Config, Wav2Vec2Model
from transformers.modeling_outputs import BaseModelOutput
import torch

from .torch_utils import linear_interpolation

class Wav2Vec2Model(Wav2Vec2Model):
    def __init__(self, config: Wav2Vec2Config):
        super().__init__(config)

    def forward(
        self,
        input_values,
        seq_len,
        attention_mask=None,
        mask_time_indices=None,
        output_attentions=None,
        output_hidden_states=None,
        return_dict=None,
    ):
        extract_features = self.feature_extractor(input_values)
        extract_features = extract_features.transpose(1, 2)
        extract_features = linear_interpolation(extract_features, seq_len=seq_len)

        if attention_mask is not None:
            attention_mask = self._get_feature_vector_attention_mask(
                extract_features.shape[1], attention_mask, add_adapter=False
            )

        hidden_states, extract_features = self.feature_projection(extract_features)
        hidden_states = self._mask_hidden_states(
            hidden_states, mask_time_indices=mask_time_indices, attention_mask=attention_mask
        )

        position_embeddings = self.encoder.pos_conv_embed(hidden_states)
        hidden_states = hidden_states + position_embeddings.to(hidden_states.device)
        hidden_states = self.encoder.layer_norm(hidden_states)
        hidden_states = self.encoder.dropout(hidden_states)

        all_hidden_states = (hidden_states,)
        for layer in self.encoder.layers:
            layer_out = layer(hidden_states, attention_mask=attention_mask)
            hidden_states = layer_out[0] if isinstance(layer_out, tuple) else layer_out
            all_hidden_states = all_hidden_states + (hidden_states,)

        if self.adapter is not None:
            hidden_states = self.adapter(hidden_states)

        return BaseModelOutput(
            last_hidden_state=hidden_states,
            hidden_states=all_hidden_states,
        )

    def feature_extract(
        self,
        input_values,
        seq_len,
    ):
        extract_features = self.feature_extractor(input_values)
        extract_features = extract_features.transpose(1, 2)
        extract_features = linear_interpolation(extract_features, seq_len=seq_len)

        return extract_features

    def encode(
        self,
        extract_features,
        attention_mask=None,
        mask_time_indices=None,
        output_attentions=None,
        output_hidden_states=None,
        return_dict=None,
    ):
        if attention_mask is not None:
            attention_mask = self._get_feature_vector_attention_mask(
                extract_features.shape[1], attention_mask, add_adapter=False
            )

        hidden_states, extract_features = self.feature_projection(extract_features)
        hidden_states = self._mask_hidden_states(
            hidden_states, mask_time_indices=mask_time_indices, attention_mask=attention_mask
        )

        position_embeddings = self.encoder.pos_conv_embed(hidden_states)
        hidden_states = hidden_states + position_embeddings.to(hidden_states.device)
        hidden_states = self.encoder.layer_norm(hidden_states)
        hidden_states = self.encoder.dropout(hidden_states)

        all_hidden_states = (hidden_states,)
        for layer in self.encoder.layers:
            layer_out = layer(hidden_states, attention_mask=attention_mask)
            hidden_states = layer_out[0] if isinstance(layer_out, tuple) else layer_out
            all_hidden_states = all_hidden_states + (hidden_states,)

        if self.adapter is not None:
            hidden_states = self.adapter(hidden_states)

        return BaseModelOutput(
            last_hidden_state=hidden_states,
            hidden_states=all_hidden_states,
        )
"""

wav2vec_path = "/app/ComfyUI/custom_nodes/ComfyUI_RH_FlashHead/flash_head/audio_analysis/wav2vec2.py"
if os.path.exists(wav2vec_path):
    with open(wav2vec_path, "w", encoding="utf-8") as f:
        f.write(wav2vec_code)
    print("[PATCH] Successfully updated wav2vec2.py with full layer-by-layer hidden_states collection!")
