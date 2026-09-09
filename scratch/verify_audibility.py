import json
import subprocess
import math
import sys

# Paths
voice_file = "videos/test-james-th/output/test-james-th-preview.mp4"
mixed_file = "videos/test-james-th/output/test-james-th-sfx.mp4"
plan_file = "videos/test-james-th/work/sfx-plan.json"

with open(plan_file, encoding="utf-8") as f:
    plan = json.load(f)

def get_rms(file_path, start_s, duration_s):
    cmd = [
        "ffmpeg", "-ss", str(start_s), "-t", str(duration_s),
        "-i", file_path,
        "-af", "astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-",
        "-f", "null", "-"
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    # Parse lavfi.astats.Overall.RMS_level from stderr or stdout
    lines = (res.stdout + res.stderr).splitlines()
    rms_vals = []
    for line in lines:
        if "RMS_level=" in line:
            val_str = line.split("RMS_level=")[-1].strip()
            try:
                val = float(val_str)
                if not math.isinf(val):
                    rms_vals.append(val)
            except ValueError:
                pass
    if rms_vals:
        return sum(rms_vals) / len(rms_vals)
    return -99.0

print(f"{'at_s':>6} | {'sfx_id':<16} | {'voice RMS':>10} | {'mixed RMS':>10} | {'diff (dB)':>10} | cue")
print("-" * 80)

for e in plan["events"]:
    at_s = float(e["at_s"])
    sfx_id = e["sfx_id"]
    # Window choice: ~0.3s for transients, riser at final third
    dur = 0.3
    start = at_s
    if "riser" in sfx_id:
        start = at_s + 0.8
        dur = 0.4
    
    v_rms = get_rms(voice_file, start, dur)
    m_rms = get_rms(mixed_file, start, dur)
    diff = m_rms - v_rms
    
    print(f"{at_s:>6.2f} | {sfx_id:<16} | {v_rms:>9.1f}dB | {m_rms:>9.1f}dB | {diff:>+9.1f}dB | {e.get('cue','')[:30]}")
