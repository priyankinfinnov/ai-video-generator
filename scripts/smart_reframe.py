#!/usr/bin/env python3
"""
Smart Video Reframing Analyzer (Approach 2 - High Reliability)
Analyzes video segments for intelligent 16:9 -> 9:16 vertical reframing.
Extracts keyframes via fast FFmpeg seeking (eliminating OpenCV seek bugs on long MP4s).
Modes supported:
1. DOUBLE_SPLIT: Speaker close-up on top half (9:8 aspect), full 16:9 presentation on bottom half.
2. BLUR_STACK: Full 16:9 screen with blurred/darkened background padding (for wide slides without presenter).
3. CROP: Content-aware smart cropping centered directly on the speaker's torso/face (tight 2% deadband).
"""

import sys
import os
import json
import argparse
import subprocess
import tempfile
import glob

def parse_args():
    parser = argparse.ArgumentParser(description="Smart Video Reframing Analyzer")
    parser.add_argument("--video", required=True, help="Path to master video file")
    parser.add_argument("--start", type=float, default=0.0, help="Start time in seconds")
    parser.add_argument("--end", type=float, default=None, help="End time in seconds")
    parser.add_argument("--ffmpeg", default="ffmpeg", help="Path to ffmpeg binary")
    parser.add_argument("--models-dir", default=None, help="Directory containing ONNX models")
    parser.add_argument("--output-json", default=None, help="Path to save output JSON")
    return parser.parse_args()

def ensure_models(models_dir):
    os.makedirs(models_dir, exist_ok=True)
    yunet_path = os.path.join(models_dir, "face_detection_yunet_2023mar.onnx")
    text_path = os.path.join(models_dir, "text_detection_en_ppocrv3_2023may.onnx")

    try:
        from huggingface_hub import hf_hub_download
        import shutil
        if not os.path.exists(yunet_path):
            sys.stderr.write(f"[smart_reframe]: Downloading YuNet model to {yunet_path}...\n")
            p = hf_hub_download(repo_id="opencv/face_detection_yunet", filename="face_detection_yunet_2023mar.onnx")
            shutil.copy(p, yunet_path)
        if not os.path.exists(text_path):
            sys.stderr.write(f"[smart_reframe]: Downloading Text Detection model to {text_path}...\n")
            p = hf_hub_download(repo_id="opencv/opencv_zoo", filename="models/text_detection_ppocr/text_detection_en_ppocrv3_2023may.onnx")
            shutil.copy(p, text_path)
    except Exception as e:
        sys.stderr.write(f"[smart_reframe]: Warning: Could not auto-download models: {e}\n")

    return yunet_path, text_path

def analyze_video(video_path, start_sec, end_sec, ffmpeg_bin, models_dir):
    try:
        import cv2
        import numpy as np
    except ImportError as e:
        sys.stderr.write(f"[smart_reframe]: opencv-python or numpy not available: {e}\n")
        return fallback_decision(start_sec, end_sec, "OpenCV not available")

    if not os.path.exists(video_path):
        sys.stderr.write(f"[smart_reframe]: Video not found: {video_path}\n")
        return fallback_decision(start_sec, end_sec, "Video not found")

    yunet_path, text_path = ensure_models(models_dir)

    # Probe basic video specs from frame 0
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        sys.stderr.write(f"[smart_reframe]: Failed to open video: {video_path}\n")
        return fallback_decision(start_sec, end_sec, "Failed to open video")

    fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    video_w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    video_h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    video_duration = total_frames / fps
    cap.release()

    start_sec = max(0.0, start_sec)
    if end_sec is None or end_sec <= start_sec:
        end_sec = video_duration
    end_sec = min(video_duration, end_sec)
    duration = max(0.2, end_sec - start_sec)

    crop_w = 2 * int((video_h * 9) // 32)
    center_crop_x = 2 * int((video_w - crop_w) // 4)

    # 9:8 aspect ratio crop width for top half of double-split: (1080 / 960) = 1.125
    top_crop_w = 2 * int((video_h * 9) // 16)
    top_crop_w = min(video_w, top_crop_w)

    sample_fps = 2.5
    scale_w = 640
    scale_h = max(32, int(video_h * (640.0 / video_w)))

    # Load Face Detector with sensitive 0.40 threshold
    face_detector = None
    if os.path.exists(yunet_path):
        try:
            face_detector = cv2.FaceDetectorYN.create(yunet_path, "", (scale_w, scale_h), 0.40, 0.3, 5000)
            face_detector.setInputSize((scale_w, scale_h))
        except Exception as e:
            sys.stderr.write(f"[smart_reframe]: Warning: Could not initialize YuNet: {e}\n")

    # Load Text Detector
    db_model = None
    if os.path.exists(text_path):
        try:
            db_model = cv2.dnn.TextDetectionModel_DB(text_path)
            db_model.setBinaryThreshold(0.28)
            db_model.setPolygonThreshold(0.48)
            db_model.setUnclipRatio(1.6)
            db_model.setMaxCandidates(100)
            db_model.setInputParams(scale=1.0/255.0, size=(640, 640), mean=(123.675, 116.28, 103.53), swapRB=True)
        except Exception as e:
            sys.stderr.write(f"[smart_reframe]: Warning: Could not initialize DBNet: {e}\n")

    # Extract sampled frames via FFmpeg fast seek (-ss before -i)
    sampled_frames = []
    with tempfile.TemporaryDirectory() as tmp_dir:
        cmd = [
            ffmpeg_bin, "-y",
            "-ss", str(start_sec),
            "-i", video_path,
            "-t", str(duration),
            "-vf", f"fps={sample_fps},scale={scale_w}:-2",
            "-q:v", "2",
            os.path.join(tmp_dir, "frame_%04d.jpg")
        ]
        try:
            subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
        except Exception as e:
            sys.stderr.write(f"[smart_reframe]: FFmpeg frame extraction failed: {e}\n")
            return fallback_decision(start_sec, end_sec, "FFmpeg extraction failed", center_crop_x)

        frame_files = sorted(glob.glob(os.path.join(tmp_dir, "*.jpg")))
        if not frame_files:
            return fallback_decision(start_sec, end_sec, "No frames extracted by FFmpeg", center_crop_x)

        # First frame coordinates ratio
        first_img = cv2.imread(frame_files[0])
        if first_img is None:
            return fallback_decision(start_sec, end_sec, "Could not decode extracted frames", center_crop_x)
        rw = first_img.shape[1]
        scale = rw / float(video_w)

        prev_gray = None
        prev_face_x = None

        for idx, fpath in enumerate(frame_files):
            frame = cv2.imread(fpath)
            if frame is None:
                continue

            frame_time = start_sec + (idx / sample_fps)
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)

            # Face Detection & Person Bounding Box Estimation
            face_x = None
            face_box = None
            subject_box = None
            if face_detector is not None:
                try:
                    _, faces = face_detector.detect(frame)
                    if faces is not None and len(faces) > 0:
                        best_face = max(faces, key=lambda f: float(f[2] * f[3]))
                        box = (best_face[0:4] / scale).astype(int)
                        fx, fy, fw, fh = int(box[0]), int(box[1]), int(box[2]), int(box[3])
                        face_x = float(fx + fw / 2.0)
                        face_box = (fx, fy, fw, fh)
                        # Estimate person's upper body / head bounding box in this frame
                        # Head/hair top, shoulders/chest width ~2.4x face width
                        body_x1 = max(0, int(face_x - 1.2 * fw))
                        body_x2 = min(video_w, int(face_x + 1.2 * fw))
                        body_y1 = max(0, int(fy - 0.2 * fh))
                        body_y2 = min(video_h, int(fy + 2.2 * fh))
                        subject_box = (body_x1, body_y1, body_x2, body_y2)
                except Exception:
                    pass

            # Scene Cut Check
            is_cut = False
            if prev_gray is not None:
                diff = float(np.mean(np.abs(gray.astype(float) - prev_gray.astype(float))) / 255.0)
                # Cut condition 1: Average pixel delta > 0.26
                # Cut condition 2: Face position jumps by > 18% of screen width between consecutive sampled frames
                face_jump = (
                    abs(face_x - prev_face_x) > (0.18 * video_w)
                    if (face_x is not None and prev_face_x is not None)
                    else False
                )
                if diff > 0.26 or face_jump:
                    is_cut = True
            prev_gray = gray
            prev_face_x = face_x

            # Text Detection (filtering out text on person's clothing vs external slide/screen)
            text_span = 0.0
            num_text_lines = 0
            ext_polys_x = []
            ext_polys_y = []
            if db_model is not None:
                try:
                    polys, _ = db_model.detect(frame)
                    if polys is not None and len(polys) >= 1:
                        for poly in polys:
                            orig_poly = (poly / scale).astype(int)
                            min_px = int(min(pt[0] for pt in orig_poly))
                            max_px = int(max(pt[0] for pt in orig_poly))
                            min_py = int(min(pt[1] for pt in orig_poly))
                            max_py = int(max(pt[1] for pt in orig_poly))

                            # Check if this text box is located on the person's body
                            is_on_person = False
                            if subject_box is not None:
                                bx1, by1, bx2, by2 = subject_box
                                if min_px >= bx1 - 20 and max_px <= bx2 + 20 and min_py >= by1 and max_py <= by2:
                                    is_on_person = True

                            if not is_on_person:
                                ext_polys_x.extend([min_px, max_px])
                                ext_polys_y.extend([min_py, max_py])

                        if len(ext_polys_x) >= 4:  # at least 2 distinct external boxes
                            text_span = float((max(ext_polys_x) - min(ext_polys_x)) / float(video_w))
                            num_text_lines = len(ext_polys_x) // 2
                except Exception:
                    pass

            sampled_frames.append({
                "time": frame_time,
                "is_cut": is_cut,
                "face_x": face_x,
                "face_box": face_box,
                "subject_box": subject_box,
                "text_span": text_span,
                "num_text_lines": num_text_lines,
                "ext_text_center_x": float(np.mean(ext_polys_x)) if ext_polys_x else None,
                "ext_text_center_y": float(np.mean(ext_polys_y)) if ext_polys_y else None,
            })

    if not sampled_frames:
        return fallback_decision(start_sec, end_sec, "No frames processed", center_crop_x)

    # Break sampled frames into distinct shots based on detected scene cuts
    shots = []
    current_shot_frames = []

    for f_idx, frame_info in enumerate(sampled_frames):
        # Don't split if current shot has fewer than 2 frames (< 0.8s) to prevent over-fragmenting
        if frame_info["is_cut"] and len(current_shot_frames) >= 2:
            shots.append(current_shot_frames)
            current_shot_frames = []
        current_shot_frames.append(frame_info)

    if current_shot_frames:
        shots.append(current_shot_frames)

    # Process each shot to produce framing decisions
    decisions = []
    for s_idx, shot_frames in enumerate(shots):
        shot_start = start_sec if s_idx == 0 else shot_frames[0]["time"]
        shot_end = end_sec if s_idx == len(shots) - 1 else shots[s_idx + 1][0]["time"]

        shot_start = round(shot_start, 2)
        shot_end = round(shot_end, 2)
        if shot_end <= shot_start:
            continue

        n_frames = len(shot_frames)
        valid_subject_boxes = [f["subject_box"] for f in shot_frames if f["subject_box"] is not None]
        face_x_list = [f["face_x"] for f in shot_frames if f["face_x"] is not None]
        max_text_span = max((f["text_span"] for f in shot_frames), default=0.0)
        max_text_lines = max((f["num_text_lines"] for f in shot_frames), default=0)
        ext_text_xs = [f["ext_text_center_x"] for f in shot_frames if f["ext_text_center_x"] is not None]
        ext_text_ys = [f["ext_text_center_y"] for f in shot_frames if f["ext_text_center_y"] is not None]
        ext_center_x = float(np.median(ext_text_xs)) if ext_text_xs else None
        ext_center_y = float(np.median(ext_text_ys)) if ext_text_ys else None

        # Presence criteria:
        # A face is considered present if detected in at least 2 frames or in >= 18% of frames in this shot
        has_face = len(face_x_list) >= 2 or (len(face_x_list) >= 1 and len(face_x_list) >= int(n_frames * 0.18))
        # Wide content criteria: external slide/screen text spans > 35% of screen width across >= 2 lines
        has_wide_content = max_text_span >= 0.35 and max_text_lines >= 2

        # Compute shot-level subject bounding box with ~15% padding
        padded_subj_x1 = None
        padded_subj_x2 = None
        padded_subj_y1 = None
        padded_subj_y2 = None
        padded_center_x = None

        if valid_subject_boxes:
            raw_x1 = min(b[0] for b in valid_subject_boxes)
            raw_y1 = min(b[1] for b in valid_subject_boxes)
            raw_x2 = max(b[2] for b in valid_subject_boxes)
            raw_y2 = max(b[3] for b in valid_subject_boxes)

            # Add ~15% padding to the bounding box
            pad_x = int(round(0.15 * (raw_x2 - raw_x1)))
            pad_y = int(round(0.15 * (raw_y2 - raw_y1)))

            # Proper checks to not make value more than the possible video screen itself
            padded_subj_x1 = max(0, raw_x1 - pad_x)
            padded_subj_x2 = min(video_w, raw_x2 + pad_x)
            padded_subj_y1 = max(0, raw_y1 - pad_y)
            padded_subj_y2 = min(video_h, raw_y2 + pad_y)
            padded_center_x = float((padded_subj_x1 + padded_subj_x2) / 2.0)

        # -------------------------------------------------------------
        # Decision Rule 1: DOUBLE_SPLIT (True Two-Up Presentation)
        # Distinct side-by-side content check:
        # Both a person AND wide external slide/screen are present, and their centers are separated!
        # Section 1 (Top): Presenter crop. Section 2 (Bottom): External slide/screen crop.
        # No duplication: neither section shows the other section's content.
        # -------------------------------------------------------------
        is_distinct_split = (
            has_face
            and has_wide_content
            and ext_center_x is not None
            and padded_center_x is not None
            and abs(padded_center_x - ext_center_x) >= 0.18 * video_w
        )

        if is_distinct_split:
            # 1 section has 1 thing (presenter), the other section has the other (slide/content)!
            # Target output: Top 1080x960 (Presenter), Bottom 1080x960 (Content)
            # Aspect ratio 9:8 = 1.125
            split_w = 2 * int((video_w // 2) // 2)  # e.g. 1280 on 2560w, 960 on 1920w
            split_h = 2 * int(round((split_w * (8.0 / 9.0)) / 2.0))  # e.g. 1138 on 2560w, 854 on 1920w
            split_h = min(video_h, split_h)

            is_presenter_on_right = (padded_center_x >= ext_center_x)

            # Section 1 (Top Half): PRESENTER
            if is_presenter_on_right:
                top_target_x = max(video_w - split_w, padded_center_x - split_w / 2.0)
            else:
                top_target_x = min(0, padded_center_x - split_w / 2.0)
            top_target_x = max(0, min(video_w - split_w, top_target_x))
            top_even_x = 2 * int(round(top_target_x / 2.0))

            # Anchor top section Y around face/head with breathing room
            top_target_y = (padded_subj_y1 - 0.15 * split_h) if padded_subj_y1 is not None else 0
            top_target_y = max(0, min(video_h - split_h, top_target_y))
            top_even_y = 2 * int(round(top_target_y / 2.0))

            # Section 2 (Bottom Half): CONTENT / SLIDE
            if is_presenter_on_right:
                bot_target_x = min(0, ext_center_x - split_w / 2.0) if ext_center_x is not None else 0
            else:
                bot_target_x = max(video_w - split_w, ext_center_x - split_w / 2.0) if ext_center_x is not None else (video_w - split_w)
            bot_target_x = max(0, min(video_w - split_w, bot_target_x))
            bot_even_x = 2 * int(round(bot_target_x / 2.0))

            bot_target_y = (ext_center_y - split_h / 2.0) if ext_center_y is not None else ((video_h - split_h) / 2.0)
            bot_target_y = max(0, min(video_h - split_h, bot_target_y))
            bot_even_y = 2 * int(round(bot_target_y / 2.0))

            decisions.append({
                "start": shot_start,
                "end": shot_end,
                "mode": "DOUBLE_SPLIT",
                "cropX": None,
                "topCropW": split_w,
                "topCropH": split_h,
                "topCropX": top_even_x,
                "topCropY": top_even_y,
                "bottomCropW": split_w,
                "bottomCropH": split_h,
                "bottomCropX": bot_even_x,
                "bottomCropY": bot_even_y,
                "reason": f"Presenter on {'right' if is_presenter_on_right else 'left'} (X={int(padded_center_x)}), content on {'left' if is_presenter_on_right else 'right'} (X={int(ext_center_x)})"
            })
            continue

        # -------------------------------------------------------------
        # Decision Rule 2: BLUR_STACK
        # Wide text/diagram/slide detected with NO presenter on screen.
        # -------------------------------------------------------------
        if has_wide_content and not has_face:
            decisions.append({
                "start": shot_start,
                "end": shot_end,
                "mode": "BLUR_STACK",
                "cropX": None,
                "topCropW": None,
                "topCropH": None,
                "topCropX": None,
                "topCropY": None,
                "bottomCropW": None,
                "bottomCropH": None,
                "bottomCropX": None,
                "bottomCropY": None,
                "reason": f"Wide text/screen detected without presenter (span {max_text_span*100:.1f}%, {max_text_lines} lines)"
            })
            continue

        # -------------------------------------------------------------
        # Decision Rule 3: SMART_CROP (Person Tracking with 15% Padded Bounding Box)
        # Presenter detected. Center the crop window with 15% breathing room around
        # the subject's bounding box, preventing cramped crops.
        # -------------------------------------------------------------
        if has_face:
            center_x = padded_center_x if padded_center_x is not None else float(np.median(face_x_list))
            target_crop_x = center_x - (crop_w / 2.0)

            # If padded bounding box fits within crop_w, ensure it is comfortably enclosed
            padded_width = (padded_subj_x2 - padded_subj_x1) if (padded_subj_x1 is not None and padded_subj_x2 is not None) else None
            if padded_width is not None and padded_width <= crop_w:
                if target_crop_x > padded_subj_x1:
                    target_crop_x = padded_subj_x1
                if (target_crop_x + crop_w) < padded_subj_x2:
                    target_crop_x = padded_subj_x2 - crop_w
            # If padded_width > crop_w: centering on center_x symmetrically balances margins on both sides

            # Proper checks for not making value more than the possible video screen itself
            target_crop_x = max(0, min(video_w - crop_w, target_crop_x))
            even_crop_x = 2 * int(round(target_crop_x / 2.0))

            # Deadband: 2% of video width (approx 51px on 2560w, or 38px on 1920w)
            deadband_margin = 0.02 * video_w
            if abs(even_crop_x - center_crop_x) <= deadband_margin:
                chosen_crop_x = center_crop_x
                reason_str = f"Subject centered (within 2% deadband X={int(center_x)}) with 15% padded bbox"
            else:
                chosen_crop_x = even_crop_x
                pct_from_left = (center_x / video_w) * 100
                reason_str = f"Subject tracked at X={int(center_x)} ({pct_from_left:.1f}% from left, 15% padded bbox, cropX={chosen_crop_x})"

            decisions.append({
                "start": shot_start,
                "end": shot_end,
                "mode": "CROP",
                "cropX": chosen_crop_x,
                "topCropW": None,
                "topCropH": None,
                "topCropX": None,
                "topCropY": None,
                "bottomCropW": None,
                "bottomCropH": None,
                "bottomCropX": None,
                "bottomCropY": None,
                "reason": reason_str
            })
            continue

        # -------------------------------------------------------------
        # Decision Rule 4: Default Center Crop Fallback
        # Neither a face nor wide content was found.
        # -------------------------------------------------------------
        decisions.append({
            "start": shot_start,
            "end": shot_end,
            "mode": "CROP",
            "cropX": center_crop_x,
            "topCropW": None,
            "topCropH": None,
            "topCropX": None,
            "topCropY": None,
            "bottomCropW": None,
            "bottomCropH": None,
            "bottomCropX": None,
            "bottomCropY": None,
            "reason": "Default center crop (no prominent face or wide text)"
        })

    return decisions

def fallback_decision(start_sec, end_sec, reason, center_crop_x=None):
    return [{
        "start": round(start_sec, 2),
        "end": round(end_sec if end_sec is not None else start_sec + 10.0, 2),
        "mode": "CROP",
        "cropX": center_crop_x,
        "topCropW": None,
        "topCropH": None,
        "topCropX": None,
        "topCropY": None,
        "bottomCropW": None,
        "bottomCropH": None,
        "bottomCropX": None,
        "bottomCropY": None,
        "reason": f"Fallback: {reason}"
    }]

def main():
    args = parse_args()
    models_dir = args.models_dir
    if not models_dir:
        project_root = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
        models_dir = os.path.join(project_root, "storage", "models", "reframe")

    results = analyze_video(args.video, args.start, args.end, args.ffmpeg, models_dir)
    json_str = json.dumps(results, indent=2)

    if args.output_json:
        with open(args.output_json, "w", encoding="utf-8") as f:
            f.write(json_str)
    else:
        print(json_str)

if __name__ == "__main__":
    main()
