import json
import time
import urllib.request
import threading
import random

SERVER_URL = "http://localhost:8191"
WORKFLOW_PATH = r"E:\Video creation\comfyui-flashhead\workflows\flashhead_pro_workflow_api.json"
VIDEO_DURATION = 11.24  # aud_001.mp3 length (280 frames @ 25 FPS)

def submit_prompt(workflow):
    url = f"{SERVER_URL}/prompt"
    payload = json.dumps({"prompt": workflow}).encode('utf-8')
    req = urllib.request.Request(url, data=payload, headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=10) as response:
        res = json.loads(response.read().decode('utf-8'))
        return res['prompt_id']

def poll_history(prompt_id, result_dict, job_name, timeout=600):
    url = f"{SERVER_URL}/history/{prompt_id}"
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
                        result_dict[job_name] = {"success": True, "elapsed": elapsed}
                        return
        except Exception:
            pass
        time.sleep(1.0)
    result_dict[job_name] = {"success": False, "elapsed": timeout}

def run_single_container_queue_benchmark():
    print("=" * 65)
    print(" SINGLE CONTAINER QUEUE BENCHMARK (2 Jobs Queued on Port 8191)")
    print("=" * 65)

    with open(WORKFLOW_PATH, 'r', encoding='utf-8') as f:
        base_workflow = json.load(f)

    results = {}
    threads = []

    print("\n[QUEUE TEST] Submitting 2 un-cached video prompts to ComfyUI Queue...")
    t_start = time.time()

    for job_idx in range(1, 3):
        wf = json.loads(json.dumps(base_workflow))
        seed = random.randint(1000, 999999)
        wf['4']['inputs']['seed'] = seed
        job_name = f"Job {job_idx}"
        
        try:
            prompt_id = submit_prompt(wf)
            print(f" -> Submitted {job_name}: Prompt ID {prompt_id} (Seed: {seed})")
            t = threading.Thread(target=poll_history, args=(prompt_id, results, job_name))
            threads.append(t)
            t.start()
        except Exception as e:
            print(f" -> FAILED to submit {job_name}: {e}")

    print("\n[QUEUE TEST] ComfyUI processing queue... Polling completion...")
    for t in threads:
        t.join()

    total_queue_time = time.time() - t_start
    total_video_generated = VIDEO_DURATION * len(results)
    
    print("\n" + "=" * 65)
    print(" SINGLE CONTAINER QUEUE BENCHMARK RESULTS")
    print("=" * 65)
    
    for job_name, res in results.items():
        print(f" -> {job_name:<10}: Finished from submission point in {res['elapsed']:.2f}s")

    aggregate_sec_per_sec = total_queue_time / total_video_generated
    aggregate_fps = (total_video_generated * 25.0) / total_queue_time

    print("-" * 65)
    print(f" Total Wall-Clock Time  : {total_queue_time:.2f} seconds")
    print(f" Total Video Output     : {total_video_generated:.2f} seconds (2 x 11.24s videos)")
    print(f" Aggregate RTF          : {aggregate_sec_per_sec:.3f} sec per sec of video output")
    print(f" Aggregate Throughput   : {aggregate_fps:.2f} generated FPS")
    print("=" * 65)
    print(f"\n>> SINGLE CONTAINER QUEUE SPEED: {aggregate_sec_per_sec:.3f} seconds per 1.0 second of video output ({aggregate_fps:.2f} FPS).")

if __name__ == "__main__":
    run_single_container_queue_benchmark()
