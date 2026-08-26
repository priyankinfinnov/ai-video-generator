import os

path = '/app/ComfyUI/custom_nodes/ComfyUI-MiniMax-H3-Turbo/__init__.py'

if not os.path.exists(path):
    print(f"Skipping patch: {path} does not exist.")
    exit(0)

with open(path, 'r', encoding='utf-8') as f:
    content = f.read()

# Failsafe in _make_adaln_forward
old_adaln_add = 'x = x + (bv @ (av @ sv.T)).T                              # [M, out]'
new_adaln_add = '''if sv.shape[0] != x.shape[0]:
                if sv.shape[0] > x.shape[0]:
                    sv = sv[:x.shape[0]]
                else:
                    sv = sv.repeat((x.shape[0] + sv.shape[0] - 1) // sv.shape[0], 1)[:x.shape[0]]
            x = x + (bv @ (av @ sv.T)).T                              # [M, out]'''

# Exact unique_t matching model.py
old_wrap_block = """    def wrap(executor, *args, **kwargs):
        ts = args[1] if len(args) > 1 else kwargs.get("timestep")
        ctx = args[2] if len(args) > 2 else kwargs.get("context")
        payload = kwargs.get("minimax_payload") or {}
        has_vc = bool(payload.get("keyframes") or payload.get("refs"))
        us = _unique_t(ts, shift_v, shift_a, has_vc)
        shared["silu_temb"] = _interp_egrid(us, E, ctx.device, ctx.dtype)
        return executor(*args, **kwargs)"""

new_wrap_block = """    def wrap(executor, *args, **kwargs):
        ts = args[1] if len(args) > 1 else kwargs.get("timestep")
        ctx = args[2] if len(args) > 2 else kwargs.get("context")
        payload = kwargs.get("minimax_payload") or {}
        refs = payload.get("refs") or []
        has_vc = any((getattr(r, "kind", None) if hasattr(r, "kind") else (r.get("kind") if isinstance(r, dict) else None)) in ("cond", "ref_img", "image") for r in refs) or bool(payload.get("keyframes"))
        has_ac = any((getattr(r, "kind", None) if hasattr(r, "kind") else (r.get("kind") if isinstance(r, dict) else None)) == "ref_audio" for r in refs)
        vis_aug = float(payload.get("visual_cond_noise_aug", 0.999))
        aud_aug = float(payload.get("audio_cond_noise_aug", 0.999))
        us = _unique_t(ts, shift_v, shift_a, has_vc, has_ac, vis_aug, aud_aug)
        shared["silu_temb"] = _interp_egrid(us, E, ctx.device, ctx.dtype)
        return executor(*args, **kwargs)"""

if old_adaln_add in content:
    content = content.replace(old_adaln_add, new_adaln_add)
if old_wrap_block in content:
    content = content.replace(old_wrap_block, new_wrap_block)

with open(path, 'w', encoding='utf-8') as f:
    f.write(content)

print("PATCHED_TURBO_WITH_FAILSAFE")
