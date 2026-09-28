#!/usr/bin/env python3
"""
Smart Video Reframing Analyzer (Approach 2 - High Reliability)
Analyzes video segments for intelligent 16:9 -> 9:16 vertical reframing.
Extracts keyframes via fast FFmpeg seeking (eliminating OpenCV seek bugs on long MP4s).
Modes supported:
1. BLUR_STACK: Full 16:9 screen with blurred/darkened background padding (for wide interactive compositions or slides).
2. DOUBLE_SPLIT: Speaker close-up on top half (9:8 aspect), full presentation on bottom half.
3. CROP: Content-aware smart cropping centered on the speaker or compact subject+prop composition with face protection margins.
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

def merge_boxes(boxes, max_dx, max_dy):
    """Merges overlapping or spatially adjacent bounding boxes in a single frame."""
    if not boxes:
        return []
    merged = list(boxes)
    changed = True
    while changed:
        changed = False
        new_merged = []
        used = [False] * len(merged)
        for i in range(len(merged)):
            if used[i]:
                continue
            b1 = merged[i]
            for j in range(i + 1, len(merged)):
                if used[j]:
                    continue
                b2 = merged[j]
                dx = max(0, max(b1[0], b2[0]) - min(b1[2], b2[2]))
                dy = max(0, max(b1[1], b2[1]) - min(b1[3], b2[3]))
                if dx <= max_dx and dy <= max_dy:
                    b1 = (min(b1[0], b2[0]), min(b1[1], b2[1]), max(b1[2], b2[2]), max(b1[3], b2[3]))
                    used[j] = True
                    changed = True
            new_merged.append(b1)
            used[i] = True
        merged = new_merged
    return merged

def cluster_and_count_objects(shot_frames, video_w, video_h):
    """
    Clusters external text and prop bounding boxes per frame and aggregates them across
    frames in a shot to count distinct, persistent external visual objects.
    Returns:
        num_objects (int): count of distinct persistent objects
        persistent_objects (list[dict]): list of persistent object metadata
    """
    if not shot_frames:
        return 0, []

    import numpy as np

    max_dx = int(0.12 * video_w)
    max_dy = int(0.18 * video_h)

    frame_clusters_list = []
    for f in shot_frames:
        texts = f.get("ext_text_boxes", [])
        props = f.get("ext_prop_boxes", [])
        all_boxes = list(texts) + list(props)
        if not all_boxes:
            continue
        frame_clusters_list.append(merge_boxes(all_boxes, max_dx, max_dy))

    if not frame_clusters_list:
        return 0, []

    all_detections = []
    for clusters in frame_clusters_list:
        for c in clusters:
            all_detections.append({
                "cx": (c[0] + c[2]) / 2.0,
                "cy": (c[1] + c[3]) / 2.0,
                "x1": c[0], "y1": c[1],
                "x2": c[2], "y2": c[3]
            })

    if not all_detections:
        return 0, []

    object_groups = []
    for det in all_detections:
        matched = None
        for grp in object_groups:
            avg_cx = float(np.mean([d["cx"] for d in grp]))
            avg_cy = float(np.mean([d["cy"] for d in grp]))
            if abs(det["cx"] - avg_cx) <= (0.16 * video_w) and abs(det["cy"] - avg_cy) <= (0.25 * video_h):
                matched = grp
                break
        if matched is not None:
            matched.append(det)
        else:
            object_groups.append([det])

    min_appearances = max(2, int(round(len(shot_frames) * 0.30))) if len(shot_frames) >= 4 else 1
    min_area = 0.0015 * (video_w * video_h)  # 0.15% screen (~5500 px on 2560x1440)
    persistent_objects = []
    for grp in object_groups:
        if len(grp) >= min_appearances:
            x1 = int(np.median([d["x1"] for d in grp]))
            y1 = int(np.median([d["y1"] for d in grp]))
            x2 = int(np.median([d["x2"] for d in grp]))
            y2 = int(np.median([d["y2"] for d in grp]))
            obj_w = max(0, x2 - x1)
            obj_h = max(0, y2 - y1)
            if (obj_w * obj_h) >= min_area or (obj_w >= int(0.03 * video_w) and obj_h >= int(0.02 * video_h)):
                persistent_objects.append({
                    "cx": float((x1 + x2) / 2.0),
                    "cy": float((y1 + y2) / 2.0),
                    "x1": x1, "y1": y1,
                    "x2": x2, "y2": y2,
                    "count": len(grp)
                })

    return len(persistent_objects), persistent_objects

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
        prev_face_box = None

        for idx, fpath in enumerate(frame_files):
            frame = cv2.imread(fpath)
            if frame is None:
                continue

            frame_time = start_sec + (idx / sample_fps)
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            fh_curr, fw_curr = frame.shape[:2]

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
                face_jump = (
                    abs(face_x - prev_face_x) > (0.16 * video_w)
                    if (face_x is not None and prev_face_x is not None)
                    else False
                )
                face_scale_jump = False
                if face_box is not None and prev_face_box is not None:
                    curr_fa = float(face_box[2] * face_box[3])
                    prev_fa = float(prev_face_box[2] * prev_face_box[3])
                    scale_ratio = max(curr_fa, prev_fa) / max(1.0, min(curr_fa, prev_fa))
                    if scale_ratio > 2.0:
                        face_scale_jump = True

                face_presence_jump = False
                if (face_x is None) != (prev_face_x is None) and diff > 0.12:
                    face_presence_jump = True

                diff_val = diff
                if diff > 0.18 or face_jump or face_scale_jump or face_presence_jump:
                    is_cut = True
            else:
                diff_val = 0.0
            prev_gray = gray
            prev_face_x = face_x
            prev_face_box = face_box

            # Text Detection (captures any external text labels/boxes on screen)
            ext_text_boxes = []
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
                                ext_text_boxes.append((min_px, min_py, max_px, max_py))
                except Exception:
                    pass

            # Visual Prop / Graphic Detection (contour saliency on clean background)
            ext_prop_boxes = []
            try:
                # Estimate background color from the 4 corners
                corner_h = min(25, fh_curr // 4)
                corner_w = min(25, fw_curr // 4)
                corners = np.concatenate([
                    frame[:corner_h, :corner_w],
                    frame[:corner_h, -corner_w:],
                    frame[-corner_h:, :corner_w],
                    frame[-corner_h:, -corner_w:]
                ], axis=0)
                bg_color = np.median(corners.reshape(-1, 3), axis=0)

                # Color distance from background
                color_diff = np.linalg.norm(frame.astype(float) - bg_color, axis=2)
                fg_mask = (color_diff > 32).astype(np.uint8) * 255
                kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (9, 9))
                fg_mask = cv2.morphologyEx(fg_mask, cv2.MORPH_CLOSE, kernel)

                contours, _ = cv2.findContours(fg_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
                min_prop_area = (fw_curr * fh_curr) * 0.015  # >= 1.5% of sampled frame
                for c in contours:
                    c_area = cv2.contourArea(c)
                    if c_area >= min_prop_area:
                        bx, by, bw, bh = cv2.boundingRect(c)
                        orig_bx1 = max(0, int(bx / scale))
                        orig_by1 = max(0, int(by / scale))
                        orig_bx2 = min(video_w, int((bx + bw) / scale))
                        orig_by2 = min(video_h, int((by + bh) / scale))

                        # Reject screen-filling background contours (floors, lighting, backdrops)
                        orig_w = orig_bx2 - orig_bx1
                        orig_h = orig_by2 - orig_by1
                        if orig_w > 0.70 * video_w and orig_h > 0.60 * video_h:
                            continue
                        if orig_w > 0.80 * video_w:
                            continue
                        if c_area > 0.35 * (fw_curr * fh_curr):
                            continue

                        # Check if contour is mostly inside the subject torso
                        is_subject = False
                        if subject_box is not None:
                            sbx1, sby1, sbx2, sby2 = subject_box
                            inter_x1 = max(orig_bx1, sbx1)
                            inter_x2 = min(orig_bx2, sbx2)
                            inter_w = max(0, inter_x2 - inter_x1)
                            if orig_w > 0 and (inter_w / float(orig_w)) > 0.65:
                                is_subject = True

                        if not is_subject:
                            prop_cx = (orig_bx1 + orig_bx2) / 2.0
                            if face_x is not None:
                                dist = abs(prop_cx - face_x) / float(video_w)
                                # Separated from face by at least 15% of screen width
                                if dist >= 0.15:
                                    ext_prop_boxes.append((orig_bx1, orig_by1, orig_bx2, orig_by2))
                            else:
                                ext_prop_boxes.append((orig_bx1, orig_by1, orig_bx2, orig_by2))
            except Exception:
                pass

            sampled_frames.append({
                "time": frame_time,
                "is_cut": is_cut,
                "face_x": face_x,
                "face_box": face_box,
                "subject_box": subject_box,
                "ext_text_boxes": ext_text_boxes,
                "ext_prop_boxes": ext_prop_boxes,
            })
            sys.stderr.write(f"[FRAME {frame_time:.2f}s]: is_cut={is_cut}, diff={diff_val:.3f}, face_box={face_box}, n_text={len(ext_text_boxes)}, n_prop={len(ext_prop_boxes)}\n")

    if not sampled_frames:
        return fallback_decision(start_sec, end_sec, "No frames processed", center_crop_x)

    # Break sampled frames into distinct shots based on detected scene cuts
    shots = []
    current_shot_frames = []

    for f_idx, frame_info in enumerate(sampled_frames):
        # Don't split if current shot has fewer than 3 frames (< 1.2s) to prevent over-fragmenting
        if frame_info["is_cut"] and len(current_shot_frames) >= 3:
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
        face_boxes = [f["face_box"] for f in shot_frames if f["face_box"] is not None]

        # Presence criteria: face detected in >= 2 frames or in >= 18% of frames
        has_face = len(face_x_list) >= 2 or (len(face_x_list) >= 1 and len(face_x_list) >= int(n_frames * 0.18))

        # Collect external elements (text + props)
        shot_ext_texts = [box for f in shot_frames for box in f.get("ext_text_boxes", [])]
        shot_ext_props = [box for f in shot_frames for box in f.get("ext_prop_boxes", [])]
        all_ext_boxes = shot_ext_texts + shot_ext_props
        sys.stderr.write(f"shot_ext_texts: {shot_ext_texts}\n")
        sys.stderr.write(f"shot_ext_props: {shot_ext_props}\n")

        # Cluster and count distinct persistent external objects
        num_objects, persistent_objects = cluster_and_count_objects(shot_frames, video_w, video_h)
        has_external_content = (num_objects >= 1)
        sys.stderr.write(f"[DEBUG shot {shot_start}-{shot_end}]: has_face={has_face}, num_objects={num_objects}, persistent_objs={persistent_objects}\n")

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

            pad_x = int(round(0.15 * (raw_x2 - raw_x1)))
            pad_y = int(round(0.15 * (raw_y2 - raw_y1)))

            padded_subj_x1 = max(0, raw_x1 - pad_x)
            padded_subj_x2 = min(video_w, raw_x2 + pad_x)
            padded_subj_y1 = max(0, raw_y1 - pad_y)
            padded_subj_y2 = min(video_h, raw_y2 + pad_y)
            padded_center_x = float((padded_subj_x1 + padded_subj_x2) / 2.0)

        # -------------------------------------------------------------
        # Decision Rule 1: 1 Person + 1 Object/Text -> DOUBLE_SPLIT (Split Screen)
        # Top half (9:8 aspect): Presenter close-up
        # Bottom half (9:8 aspect): Object / Prop / Text close-up
        # -------------------------------------------------------------
        crop_ratio = crop_w / float(video_w)  # ~0.316 on 16:9

        if has_external_content and has_face and num_objects == 1 and padded_center_x is not None:
            obj = persistent_objects[0]
            obj_x1, obj_y1, obj_x2, obj_y2 = obj["x1"], obj["y1"], obj["x2"], obj["y2"]
            obj_cx, obj_cy = obj["cx"], obj["cy"]

            p_x1 = padded_subj_x1 if padded_subj_x1 is not None else obj_x1
            p_x2 = padded_subj_x2 if padded_subj_x2 is not None else obj_x2
            content_span = (max(obj_x2, p_x2) - min(obj_x1, p_x1)) / float(video_w)

            # If separated beyond single 9:16 crop window (span > crop_ratio - 0.04), split screen!
            if content_span > (crop_ratio - 0.04):
                split_w = 2 * int((video_w // 2) // 2)  # 1280 on 2560w, 960 on 1920w
                split_h = 2 * int(round((split_w * (8.0 / 9.0)) / 2.0))  # 1138 on 2560w, 854 on 1920w
                split_h = min(video_h, split_h)

                is_presenter_on_right = (padded_center_x >= obj_cx)

                # Section 1 (Top Half): PRESENTER
                top_target_x = padded_center_x - (split_w / 2.0)
                if face_boxes:
                    fx1 = min(b[0] for b in face_boxes)
                    fx2 = max(b[0] + b[2] for b in face_boxes)
                    top_target_x = min(top_target_x, fx1 - int(0.06 * split_w))
                    top_target_x = max(top_target_x, fx2 + int(0.06 * split_w) - split_w)
                top_target_x = max(0, min(video_w - split_w, top_target_x))
                top_even_x = 2 * int(round(top_target_x / 2.0))

                face_top = min(b[1] for b in face_boxes) if face_boxes else None
                if face_top is not None:
                    top_target_y = face_top - 0.12 * split_h
                elif padded_subj_y1 is not None:
                    top_target_y = padded_subj_y1 - 0.12 * split_h
                else:
                    top_target_y = 0
                top_target_y = max(0, min(video_h - split_h, top_target_y))
                top_even_y = 2 * int(round(top_target_y / 2.0))

                # Section 2 (Bottom Half): OBJECT / TEXT
                # Center initially on the object
                bot_target_x = obj_cx - (split_w / 2.0)
                margin = int(0.05 * split_w)
                # Enclose object boundaries safely (prevent cutting off text/objects)
                if bot_target_x > (obj_x1 - margin):
                    bot_target_x = obj_x1 - margin
                if (bot_target_x + split_w) < (obj_x2 + margin):
                    bot_target_x = (obj_x2 + margin) - split_w

                # Bias away from presenter to avoid duplicating presenter in bottom frame
                if is_presenter_on_right:
                    max_left_shift = min(bot_target_x, obj_x1 - margin)
                    bot_target_x = max(0.0, max_left_shift)
                else:
                    max_right_shift = max(bot_target_x, (obj_x2 + margin) - split_w)
                    bot_target_x = min(float(video_w - split_w), max_right_shift)

                bot_target_x = max(0, min(video_w - split_w, bot_target_x))
                bot_even_x = 2 * int(round(bot_target_x / 2.0))

                bot_target_y = obj_cy - split_h / 2.0
                bot_target_y = max(0, min(video_h - split_h, bot_target_y))
                bot_even_y = 2 * int(round(bot_target_y / 2.0))

                # Guard against identical / duplicate frames in DOUBLE_SPLIT
                separation = abs(top_even_x - bot_even_x)
                min_separation = int(0.20 * video_w)
                if separation < min_separation:
                    candidate_bot_x = 0 if top_even_x > (video_w / 2.0) else (video_w - split_w)
                    new_sep = abs(top_even_x - candidate_bot_x)
                    if new_sep >= min_separation and (obj_x2 - obj_x1) <= 0.60 * video_w:
                        bot_even_x = candidate_bot_x
                    else:
                        # Fall back to single 9:16 CROP centered on the speaker instead of duplicate split screens
                        target_crop_x = padded_center_x - (crop_w / 2.0)
                        if face_boxes:
                            fx1 = min(b[0] for b in face_boxes)
                            fx2 = max(b[0] + b[2] for b in face_boxes)
                            target_crop_x = min(target_crop_x, fx1 - int(0.06 * crop_w))
                            target_crop_x = max(target_crop_x, fx2 + int(0.06 * crop_w) - crop_w)
                        target_crop_x = max(0, min(video_w - crop_w, target_crop_x))
                        chosen_crop_x = 2 * int(round(target_crop_x / 2.0))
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
                            "reason": f"Fallback to CROP: split-screen separation was too small ({separation}px < {min_separation}px) to avoid duplicate frames"
                        })
                        continue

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
                    "reason": f"1 person and 1 object/text (span {content_span*100:.1f}%): presenter on {'right' if is_presenter_on_right else 'left'} (X={int(padded_center_x)}), object on {'left' if is_presenter_on_right else 'right'} (X={int(obj_cx)})"
                })
                continue
            else:
                # Compact composition: both subject and prop fit safely inside single 9:16 crop window
                content_center_x = (min(obj_x1, p_x1) + max(obj_x2, p_x2)) / 2.0
                target_crop_x = content_center_x - (crop_w / 2.0)

                # Face protection margin: ensure face is not cut on either border
                if face_boxes:
                    fx1 = min(b[0] for b in face_boxes)
                    fx2 = max(b[0] + b[2] for b in face_boxes)
                    target_crop_x = min(target_crop_x, fx1 - int(0.06 * crop_w))
                    target_crop_x = max(target_crop_x, fx2 + int(0.06 * crop_w) - crop_w)

                target_crop_x = max(0, min(video_w - crop_w, target_crop_x))
                chosen_crop_x = 2 * int(round(target_crop_x / 2.0))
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
                    "reason": f"Compact 1-person + 1-object composition centered at X={int(content_center_x)} (span {content_span*100:.1f}%, cropX={chosen_crop_x})"
                })
                continue

        # -------------------------------------------------------------
        # Decision Rule 2: Multi-Object Composition (> 1 Object/Text) -> BLUR_STACK
        # When more than 1 distinct external object/text is present,
        # or when a wide slide/infographic appears without a presenter.
        # -------------------------------------------------------------
        if has_external_content and (num_objects > 1 or not has_face):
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
                "reason": f"Multi-object/slide composition ({num_objects} distinct objects/texts detected, has_face={has_face}), triggering BLUR_STACK"
            })
            continue

        # -------------------------------------------------------------
        # Decision Rule 3: Solo Presenter Tracking with Face Protection
        # Presenter detected with NO external props or text.
        # Center crop window around speaker's face with face protection margin.
        # -------------------------------------------------------------
        if has_face:
            center_x = padded_center_x if padded_center_x is not None else float(np.median(face_x_list))
            target_crop_x = center_x - (crop_w / 2.0)

            # Face protection margin: guarantee breathing room around face
            if face_boxes:
                fx1 = min(b[0] for b in face_boxes)
                fx2 = max(b[0] + b[2] for b in face_boxes)
                target_crop_x = min(target_crop_x, fx1 - int(0.06 * crop_w))
                target_crop_x = max(target_crop_x, fx2 + int(0.06 * crop_w) - crop_w)

            target_crop_x = max(0, min(video_w - crop_w, target_crop_x))
            even_crop_x = 2 * int(round(target_crop_x / 2.0))

            # Apply 2% deadband ONLY if the speaker's face is actually near screen center
            deadband_margin = 0.02 * video_w
            if abs(center_x - (video_w / 2.0)) <= deadband_margin:
                chosen_crop_x = center_crop_x
                reason_str = f"Subject centered (within 2% deadband X={int(center_x)}) with face protection"
            else:
                chosen_crop_x = even_crop_x
                pct_from_left = (center_x / video_w) * 100
                reason_str = f"Subject tracked at X={int(center_x)} ({pct_from_left:.1f}% from left, cropX={chosen_crop_x})"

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
        # Decision Rule 3: Default Center Crop Fallback
        # Neither face nor props found.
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
            "reason": "Default center crop (no prominent face or wide content)"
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
