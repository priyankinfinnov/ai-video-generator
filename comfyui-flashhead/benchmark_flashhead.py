import json
import time
import urllib.request
import urllib.parse
import os
import random

SERVER_URL = "http://localhost:8191"
WORKFLOW_PATH = r"E:\Video creation\comfyui-flashhead\workflows\flashhead_pro_workflow_api.json"
NUM_RUNS = 4

def check_server_health():
    try:
        with urllib.request.urlopen(f"{SERVER_URL}/system_stats", timeout=5) as response:
            data = json.loads(response.read().decode('utf-8'))
            return True, data
    except Exception as e:
        return False, str(e)

def submit_prompt(workflow):
    payload = json.dumps({"prompt": workflow}).encode('utf-8')
    req = urllib.request.Request(
        f"{SERVER_URL}/prompt",
        data=payload,
        headers={'Content-Type': 'application/json'}
    )
    with urllib.request.urlopen(req, timeout=10) as response:
        res = json.loads(response.read().decode('utf-8'))
        return res['prompt_id']

def poll_history(prompt_id, timeout=600):
    start_time = time.time()
    while time.time() - start_time < timeout:
        try:
            with urllib.request.urlopen(f"{SERVER_URL}/history/{prompt_id}", timeout=5) as response:
                history = json.loads(response.read().decode('utf-8'))
                if prompt_id in history:
                    prompt_data = history[prompt_id]
                    status = prompt_data.get('status', {})
                    completed = status.get('completed', False)
                    status_str = status.get('status_str', 'unknown')
                    
                    if completed or status_str == 'success':
                        elapsed = time.time() - start_time
                        return True, elapsed, prompt_data
                    elif status_str == 'error':
                        return False, "Execution error", prompt_data
        except Exception:
            pass
        time.sleep(1.0)
    return False, "Timeout", None

def run_benchmark():
    print("=" * 65)
    print(f" FlashHead Inference Benchmark ({NUM_RUNS} Consecutive Un-cached Runs)")
    print("=" * 65)
    
    is_up, info = check_server_health()
    if not is_up:
        print(f"[ERROR] ComfyUI server is down at {SERVER_URL}: {info}")
        return

    video_duration = 11.24  # aud_001.mp3 length (280 frames @ 25 FPS)
    results = []

    for run_idx in range(1, NUM_RUNS + 1):
        with open(WORKFLOW_PATH, 'r', encoding='utf-8') as f:
            workflow = json.load(f)

        # Randomize seed to bypass prompt cache and trigger true model inference
        seed = random.randint(1000, 999999)
        workflow['4']['inputs']['seed'] = seed

        print(f"\n[RUN {run_idx}/{NUM_RUNS}] Submitting prompt (Seed: {seed})...")
        t_start = time.time()
        try:
            prompt_id = submit_prompt(workflow)
        except Exception as e:
            print(f"[RUN {run_idx}] Failed to submit prompt: {e}")
            continue

        print(f"[RUN {run_idx}] Prompt ID: {prompt_id}. Polling execution status...")
        success, exec_sec, data = poll_history(prompt_id)

        if success:
            sec_per_sec = exec_sec / video_duration
            generated_fps = (video_duration * 25.0) / exec_sec
            results.append({
                "run": run_idx,
                "exec_sec": exec_sec,
                "video_sec": video_duration,
                "sec_per_sec": sec_per_sec,
                "fps": generated_fps
            })
            print(f" -> Execution Time: {exec_sec:.2f}s")
            print(f" -> Video Duration: {video_duration:.2f}s")
            print(f" -> Benchmark: {sec_per_sec:.3f} sec per sec of video output ({generated_fps:.2f} generated FPS)")
        else:
            print(f"[RUN {run_idx}] FAILED: {exec_sec}")

    if not results:
        print("\n[ERROR] All runs failed!")
        return

    print("\n" + "=" * 65)
    print(" BENCHMARK RESULTS SUMMARY")
    print("=" * 65)
    print(f"{'Run':<6} | {'Exec Time (s)':<14} | {'Video Len (s)':<14} | {'Sec / Sec Video':<18} | {'Generated FPS':<12}")
    print("-" * 65)

    total_sec_per_sec = 0.0
    total_exec = 0.0
    total_fps = 0.0

    for r in results:
        print(f"Run {r['run']:<2} | {r['exec_sec']:<14.2f} | {r['video_sec']:<14.2f} | {r['sec_per_sec']:<18.3f} | {r['fps']:<12.2f}")
        total_sec_per_sec += r['sec_per_sec']
        total_exec += r['exec_sec']
        total_fps += r['fps']

    avg_sec_per_sec = total_sec_per_sec / len(results)
    avg_exec = total_exec / len(results)
    avg_fps = total_fps / len(results)

    print("-" * 65)
    print(f"AVG    | {avg_exec:<14.2f} | {video_duration:<14.2f} | {avg_sec_per_sec:<18.3f} | {avg_fps:<12.2f}")
    print("=" * 65)
    print(f"\n>> Final Effective Speed: {avg_sec_per_sec:.3f} seconds of generation time per 1.0 second of video output ({avg_fps:.2f} FPS).")

if __name__ == "__main__":
    run_benchmark()
