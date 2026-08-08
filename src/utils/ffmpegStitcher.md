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

### 3. Audio Track Probing & Background Audio Mixing (20% BG + 100% Voiceover)
- **What**: `hasAudioTrack` probes video files for background audio streams. If present, FFmpeg applies `-filter_complex "[0:a]volume=0.2[bg];[1:a]volume=1.0[vo];[bg][vo]amix=inputs=2:duration=shortest[aout]"`.
- **Why**: AI-generated video clips often contain background music or ambient sound. Rather than dropping the background music or letting it overpower the voiceover, we attenuate the video background audio to 20% volume while keeping the TTS voiceover (`aud_00X.mp3`) at 100% volume on top.

### 4. Explicit Stream Mapping (`-map 0:v:0 -map ...`) & Duration Shortest
- **What**: Maps stream 0 video (`0:v:0`) and stream 1 audio (`1:a:0` or mixed `[aout]`) with `-shortest`.
- **Why**: MiniMax H3 video containers include internal dummy audio tracks. Without explicit `-map` selection, FFmpeg loops input 0's internal track infinitely, ignoring `-shortest` and causing output segments to stretch up to 3 minutes. Explicit mapping guarantees exact duration matching to the voiceover audio length.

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
| **`stitched_video.mp4`** | Full video with mixed voiceover (100%) and video background audio (20%). | Concat demuxer stream copy (`-c copy`) of prepared segments. |
| **`stitched_video_only.mp4`** | Video-only file without audio tracks. | Strips audio (`-an -c:v copy`) from `stitched_video.mp4` in ~0.05s. |
| **`stitched_audio.mp3`** | Audio-only file containing all concatenated TTS voiceovers (`aud_001.mp3` .. `aud_00N.mp3`). | Audio concat demuxer stream copy (`-c copy`) in ~0.05s. |
