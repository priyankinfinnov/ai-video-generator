# FFmpeg Video & Audio Stitcher (`ffmpegStitcher.ts`)

## Overview & Purpose
The `ffmpegStitcher` utility handles post-processing video assembly for completed `VideoProject`s. When all audio parts and video/image assets reach `COMPLETED` status, `stitchProjectVideo` automatically stitches all segment audio and video files together into three distinct output variants inside the project's export directory (`storage/assets/project_<id>/`).

---

## What We Are Doing & Why

### 1. Configurable Concurrency Pool (`MAX_CONCURRENT_STITCHING_TASKS` & `runWithConcurrency`)
- **What**: Replaced uncapped `Promise.all` rendering with a configurable worker pool `runWithConcurrency(parts, MAX_CONCURRENT_STITCHING_TASKS, ...)`.
- **Why**: Uncapped parallel execution across projects with 50-100+ video steps can saturate CPU and memory resources. The concurrency pool bounds maximum active FFmpeg segment tasks (default: `4`) while executing them asynchronously as soon as a worker thread frees up.
- **Configuration**: Change `MAX_CONCURRENT_STITCHING_TASKS` at the top of [ffmpegStitcher.ts](file:///e:/Video%20creation/src/utils/ffmpegStitcher.ts#L14) or set `MAX_CONCURRENT_STITCHING_TASKS=4` in `.env`.

### 2. Fast Segment Encoding (`-preset ultrafast`)
- **What**: Renders each segment using `-preset ultrafast`.
- **Why**: Reduces CPU encoding time per segment by **3x to 5x** compared to default settings.

### 3. Video Audio Discarding (0 Volume / Voiceover Only)
- **What**: FFmpeg explicitly maps `-map 0:v:0 -map 1:a:0` for all video segments.
- **Why**: AI-generated video clips often contain unwanted background noise or ambient sounds. Discarding the video asset's internal audio track entirely (setting video audio to 0) ensures that only the clear TTS voiceover (`aud_00X.mp3`) is stitched into the final video output.

### 4. Explicit Stream Mapping (`-map 0:v:0 -map 1:a:0`) & Duration Shortest
- **What**: Maps stream 0 video (`0:v:0`) and stream 1 audio (`1:a:0`) with `-shortest`.
- **Why**: MiniMax H3 video containers include internal dummy audio tracks. Explicit `-map` selection discards input 0's internal track completely and guarantees exact duration matching to the voiceover audio length.

### 5. Absolute Path Resolution
- **What**: Wraps all input file paths written into FFmpeg concat lists in `path.resolve(file).replace(/\\/g, "/")`.
- **Why**: Relative database file paths (`storage/assets/project_<id>/aud_001.mp3`) cause FFmpeg concat demuxer (`-f concat`) to double-nest working directories, resulting in `No such file or directory` errors.

### 6. Automatic Binary Fallback (`ffmpeg-static`)
- **What**: Resolves `ffmpegCmd` from `config.FFMPEG_PATH` or falls back to the bundled `ffmpeg-static` executable.
- **Why**: Ensures cross-platform execution on Windows/Linux systems where `ffmpeg` is not installed in system `PATH`.

---

## Output Variants Generated

Upon completion, three stitched files are saved under `./storage/assets/project_<id>/`:

| Output File | Description | Method |
| :--- | :--- | :--- |
| **`stitched_video.mp4`** | Full video with 100% TTS voiceover and video background audio discarded (0 volume). | Concat demuxer stream copy (`-c copy`) of prepared segments. |
| **`stitched_video_only.mp4`** | Video-only file without audio tracks. | Strips audio (`-an -c:v copy`) from `stitched_video.mp4` in ~0.05s. |
| **`stitched_audio.mp3`** | Audio-only file containing all concatenated TTS voiceovers (`aud_001.mp3` .. `aud_00N.mp3`). | Audio concat demuxer stream copy (`-c copy`) in ~0.05s. |
