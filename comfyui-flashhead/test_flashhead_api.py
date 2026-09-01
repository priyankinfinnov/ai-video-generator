import os
import sys
import time
import json
import urllib.request
import urllib.parse
import shutil

COMFY_HOST = "http://localhost:8191"
INPUT_DIR = r"E:\Comfy_Data\input"
OUTPUT_DIR = r"E:\Comfy_Data\output"

def check_health():
    print(f"[TEST] Checking ComfyUI health at {COMFY_HOST}/system_stats...")
    try:
        req = urllib.request.urlopen(f"{COMFY_HOST}/system_stats", timeout=10)
        if req.status == 200:
            data = json.loads(req.read().decode('utf-8'))
            print("[TEST] ComfyUI server is UP and responding!")
            print(f"[TEST] System stats: VRAM free: {data.get('devices', [{}])[0].get('vram_free', 'N/A')}")
            return True
    except Exception as e:
        print(f"[ERROR] Failed to connect to ComfyUI: {e}")
        return False

def ensure_inputs():
    print(f"[TEST] Checking input files in {INPUT_DIR}...")
    ref_image = os.path.join(INPUT_DIR, "ref_1.png")
    ref_audio = os.path.join(INPUT_DIR, "aud_001.mp3")
    
    if not os.path.exists(ref_image):
        print(f"[ERROR] Missing reference image: {ref_image}")
        sys.exit(1)
    if not os.path.exists(ref_audio):
        print(f"[ERROR] Missing voiceover audio: {ref_audio}")
        sys.exit(1)

    print(f"[TEST] Inputs ready: {os.path.basename(ref_image)}, {os.path.basename(ref_audio)}")

def submit_workflow():
    workflow_path = os.path.join(os.path.dirname(__file__), "workflows", "flashhead_pro_workflow_api.json")
    with open(workflow_path, "r", encoding="utf-8") as f:
        prompt_data = json.load(f)
    
    # Configure exact test inputs
    prompt_data["1"]["inputs"]["image"] = "ref_1.png"
    prompt_data["2"]["inputs"]["audio"] = "aud_001.mp3"

    payload = json.dumps({"prompt": prompt_data}).encode('utf-8')
    req = urllib.request.Request(
        f"{COMFY_HOST}/prompt",
        data=payload,
        headers={'Content-Type': 'application/json'}
    )
    
    print("[TEST] Submitting prompt to ComfyUI API...")
    try:
        response = urllib.request.urlopen(req)
        res_json = json.loads(response.read().decode('utf-8'))
        prompt_id = res_json.get("prompt_id")
        print(f"[TEST] Prompt submitted successfully! Prompt ID: {prompt_id}")
        return prompt_id
    except urllib.error.HTTPError as e:
        err_body = e.read().decode('utf-8')
        print(f"[ERROR] HTTP Error {e.code}: {e.reason}")
        print(f"[ERROR] Response body: {err_body}")
        sys.exit(1)
    except Exception as e:
        print(f"[ERROR] Failed to submit prompt: {e}")
        sys.exit(1)

def poll_execution(prompt_id, timeout=300):
    print(f"[TEST] Polling execution status for prompt {prompt_id} (Timeout: {timeout}s)...")
    start_time = time.time()
    
    while time.time() - start_time < timeout:
        try:
            req = urllib.request.urlopen(f"{COMFY_HOST}/history/{prompt_id}")
            history = json.loads(req.read().decode('utf-8'))
            
            if prompt_id in history:
                prompt_info = history[prompt_id]
                status = prompt_info.get("status", {})
                completed = status.get("completed", False)
                messages = status.get("messages", [])
                
                print(f"[TEST] Progress update: status={status.get('status_str')}, completed={completed}")
                
                if status.get("status_str") == "success" or completed:
                    outputs = prompt_info.get("outputs", {})
                    print("[TEST] Execution completed successfully!")
                    print(f"[TEST] Outputs: {json.dumps(outputs, indent=2)}")
                    return outputs
                elif status.get("status_str") == "error":
                    print(f"[ERROR] Execution failed: {messages}")
                    sys.exit(1)
        except Exception as e:
            print(f"[WARN] Polling exception: {e}")
            
        time.sleep(5)
    
    print("[ERROR] Polling timed out!")
    sys.exit(1)

def verify_output_video(outputs):
    print("[TEST] Verifying generated output video in OUTPUT_DIR...")
    video_found = False
    
    # Search in OUTPUT_DIR for flashtalk_video*.mp4 or any recent mp4 video
    for root, dirs, files in os.walk(OUTPUT_DIR):
        for f in files:
            if (f.startswith("flashtalk_video") or f.endswith(".mp4")) and not f.startswith("flashtalk_temp"):
                full_path = os.path.join(root, f)
                size = os.path.getsize(full_path)
                print(f"[TEST] Found generated output video: {full_path} ({size} bytes)")
                if size > 0:
                    video_found = True

    if video_found:
        print("\n==================================================")
        print(" FlashHead Model API Execution Test: PASSED!")
        print("==================================================\n")
    else:
        print("[ERROR] Output video file was not found or has 0 bytes!")
        sys.exit(1)

if __name__ == "__main__":
    if not check_health():
        sys.exit(1)
    ensure_inputs()
    prompt_id = submit_workflow()
    outputs = poll_execution(prompt_id)
    verify_output_video(outputs)
