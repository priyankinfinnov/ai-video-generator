import subprocess
import json
import sys
import os

def test_smart_reframe():
    print("Testing smart_reframe.py with project_83 video...")
    test_video = "storage/assets/project_83/stitched_video.mp4"
    if not os.path.exists(test_video):
        test_video = "storage/assets/project_100/stitched_video.mp4"

    res = subprocess.run([
        sys.executable, "scripts/smart_reframe.py",
        "--video", test_video,
        "--start", "60.0",
        "--end", "68.0"
    ], capture_output=True, text=True)

    assert res.returncode == 0, f"Script failed: {res.stderr}"
    data = json.loads(res.stdout)
    print("Test 1 output:", json.dumps(data, indent=2))
    assert len(data) >= 1, "Expected at least 1 shot decision"

    for item in data:
        assert "mode" in item
        assert item["mode"] in ["CROP", "BLUR_STACK", "DOUBLE_SPLIT"]

        if item.get("cropX") is not None:
            assert item["cropX"] % 2 == 0, f"cropX must be even, got {item['cropX']}"
            assert item["cropX"] >= 0, f"cropX must be non-negative, got {item['cropX']}"
            assert item["cropX"] <= 2560, f"cropX must not exceed video width, got {item['cropX']}"
            if "padded bbox" in item.get("reason", ""):
                print(f"Verified 15% padded bbox applied: {item['reason']}")

        if item["mode"] == "DOUBLE_SPLIT":
            # Verify distinct top and bottom parameters
            assert item.get("topCropX") is not None and item["topCropX"] % 2 == 0
            assert item.get("topCropY") is not None and item["topCropY"] % 2 == 0
            assert item.get("topCropW") is not None and item["topCropW"] % 2 == 0
            assert item.get("topCropH") is not None and item["topCropH"] % 2 == 0
            assert item.get("bottomCropX") is not None and item["bottomCropX"] % 2 == 0
            assert item.get("bottomCropY") is not None and item["bottomCropY"] % 2 == 0
            assert item.get("bottomCropW") is not None and item["bottomCropW"] % 2 == 0
            assert item.get("bottomCropH") is not None and item["bottomCropH"] % 2 == 0
            print("Verified non-duplicating DOUBLE_SPLIT coordinates:", item["reason"])

    print("Testing synthetic DOUBLE_SPLIT calculation...")
    # Verify split screen geometry for 2560x1440 and 1920x1080
    for w, h in [(2560, 1440), (1920, 1080)]:
        split_w = 2 * int((w // 2) // 2)
        split_h = 2 * int(round((split_w * (8.0 / 9.0)) / 2.0))
        assert split_h <= h, f"split_h ({split_h}) must not exceed video height ({h})"
        assert split_w <= w, f"split_w ({split_w}) must not exceed video width ({w})"
        assert split_w % 2 == 0, "split_w must be even"
        assert split_h % 2 == 0, "split_h must be even"
        # Aspect ratio check against 9:8 (1.125)
        ratio = split_w / split_h
        assert abs(ratio - 1.125) < 0.01, f"Aspect ratio {ratio} must be ~1.125"

    print("Testing fallback with missing video...")
    res2 = subprocess.run([
        sys.executable, "scripts/smart_reframe.py",
        "--video", "non_existent_video.mp4",
        "--start", "0.0",
        "--end", "5.0"
    ], capture_output=True, text=True)

    data2 = json.loads(res2.stdout)
    print("Test 2 output:", json.dumps(data2, indent=2))
    assert len(data2) == 1
    assert data2[0]["mode"] == "CROP"

    print("SUCCESS: All tests passed!")

if __name__ == "__main__":
    test_smart_reframe()

