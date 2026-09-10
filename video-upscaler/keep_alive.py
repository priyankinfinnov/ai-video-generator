import time
import sys

print("[Video Upscaler]: Dedicated Upscaler Container Daemon initialized.", flush=True)
print("[Video Upscaler]: Ready to process video super-resolution jobs via docker exec.", flush=True)

try:
    while True:
        time.sleep(3600)
except (KeyboardInterrupt, SystemExit):
    print("[Video Upscaler]: Daemon shutting down cleanly.", flush=True)
    sys.exit(0)
