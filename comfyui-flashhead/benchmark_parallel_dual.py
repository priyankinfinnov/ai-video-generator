import json
import time
import urllib.request
import threading
import random

WORKFLOW_PATH = r"E:\Video creation\comfyui-flashhead\workflows\flashhead_pro_workflow_api.json"
PORTS = [8191, 8192]
VIDEO_DURATION = 11.24  # aud_001.mp3 length (280 frames @ 25 FPS)

def submit_prompt(port, workflow):
    url = f"http://localhost:{port}/prompt"
    payload = json.dumps({"prompt": workflow}).encode('utf-8')
    req = urllib.request.Request(url, data=payload, headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=10) as response:
        res = json.loads(response.read().decode('utf-8'))
        return res['prompt_id']

def poll_history(port, prompt_id, result_dict, worker_name, timeout=600):
    url = f"http://localhost:{port}/history/{prompt_id}"
    start_time = time.time()
    while time.time() - start_time < timeout:
        try:
            with urllib.request.urlopen(url, timeout=5) as response:
                history = json.loads(response.read().decode('utf-8'))
                if prompt_id in history:
                    prompt_data = history[prompt_id]
                    status = prompt_data.get('status', {})
                    if status.get('completed', False) or status.get('status_str') == 'success':
                        elapsed = time.time() - start_time
                        result_dict[worker_name] = {"success": True, "elapsed": elapsed}
                        return
        except Exception:
            pass
        time.sleep(1.0)
    result_dict[worker_name] = {"success": False, "elapsed": timeout}

def run_parallel_benchmark():
    print("=" * 65)
    print(" DUAL WORKER PARALLEL INFERENCE BENCHMARK (Ports 8191 & 8192)")
    print("=" * 65)

    with open(WORKFLOW_PATH, 'r', encoding='utf-8') as f:
        base_workflow = json.load(f)

    results = {}
    threads = []

    print("\n[PARALLEL TEST] Submitting 2 video generation prompts SIMULTANEOUSLY...")
    t_start = time.time()

    for idx, port in enumerate(PORTS, 1):
        wf = json.loads(json.dumps(base_workflow))
        seed = random.randint(1000, 999999)
        wf['4']['inputs']['seed'] = seed
        worker_name = f"Worker {idx} (Port {port})"
        
        try:
            prompt_id = submit_prompt(port, wf)
            print(f" -> Submitted to {worker_name}: Prompt ID {prompt_id} (Seed: {seed})")
            t = threading.Thread(target=poll_history, args=(port, prompt_id, results, worker_name))
            threads.append(t)
            t.start()
        except Exception as e:
            print(f" -> FAILED to submit to {worker_name}: {e}")

    print("\n[PARALLEL TEST] Both workers executing concurrently on GPU... Polling completion...")
    for t in threads:
        t.join()

    total_parallel_time = time.time() - t_start
    total_video_generated = VIDEO_DURATION * len(results)
    
    print("\n" + "=" * 65)
    print(" DUAL-WORKER PARALLEL BENCHMARK RESULTS")
    print("=" * 65)
    
    for worker_name, res in results.items():
        print(f" -> {worker_name:<20}: Completed in {res['elapsed']:.2f}s")

    aggregate_sec_per_sec = total_parallel_time / total_video_generated
    aggregate_fps = (total_video_generated * 25.0) / total_parallel_time

    print("-" * 65)
    print(f" Total Wall-Clock Time  : {total_parallel_time:.2f} seconds")
    print(f" Total Video Output     : {total_video_generated:.2f} seconds (2 x 11.24s videos)")
    print(f" Aggregate RTF          : {aggregate_sec_per_sec:.3f} sec per sec of video output")
    print(f" Aggregate Throughput   : {aggregate_fps:.2f} generated FPS")
    print("=" * 65)
    print(f"\n>> DUAL WORKER PARALLEL SPEED: {aggregate_sec_per_sec:.3f} seconds per 1.0 second of video output ({aggregate_fps:.2f} FPS throughput!).")

if __name__ == "__main__":
    run_parallel_benchmark()
