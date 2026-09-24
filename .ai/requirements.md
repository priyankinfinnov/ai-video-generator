# Product Requirements & Scope

## Core Goal
Building a backend-only project for video content creation. The system manages creator personas (topics, reference images) and automates a multi-step video asset generation pipeline. To guarantee reliability when running local resource-intensive AI models (TTS, ImageGen), asset generation runs inside a background cron/worker mode. This allows the system to auto-recover and resume execution without losing progress if a process is killed or a model fails.

## MVP Scope (Phase 1)
- **Persona Management**: Save/read personas with styling guidelines, target topics, and reference images.
- **Orchestration Endpoint**: Endpoint to initiate a project, generate and refine a script (via local LLM), split the script into sentences/parts, and save them as `PENDING` parts in the database.
- **Cron-based Asset Generation**: 
  - A background cron process/worker that runs periodically.
  - Queries `PENDING` audio/image tasks.
  - Calls local TTS and ImageGen APIs (utilizing persona reference images) to generate files.
  - Progressively saves paths and updates statuses to `COMPLETED` or `FAILED`.
  - Supports auto-recovery: on restart or next cron trigger, it continues processing from the last uncompleted segment.
- **Asset Exporting & Automated Stitching**: Automatically packages and concatenates finalized audio and video/image assets into synchronized output formats (`stitched_video.mp4`, `stitched_audio.mp3`, `stitched_video_only.mp4`) when all segments are generated.
- **Automated AI 1440p Upscaling**: Transitions stitched video projects to `UPSCALING_PENDING`, executing high-throughput 2x AI super-resolution (`realesr-general-x4v3.pth` SRVGGNetCompact) and inline GPU 1440p QHD scaling within the dedicated `video-upscaler` Docker container, preserving lossless audio sync and storing base 480p output in `stitched_video_480p.mp4`.
- **Automated YouTube Box Subtitle Burning**: Automatically burns YouTube-box style subtitles onto the upscaled 1440p master video (`stitched_video_1440p_subtitled.mp4`) and exports matching `.srt` files.
- **Automated Reels & YouTube Shorts Conversion Pipeline**:
  - Detached API (`POST /api/shorts-projects`) taking a `videoProjectId`.
  - Local Whisper speech-to-text audio transcription with sample-accurate word timestamps.
  - Single-GPU candidate discovery pass via local Lemonade LLM to extract 30–60s viral shorts with chronological segments.
  - Automated LLM verification pass to audit timestamps, parity, and verbatim accuracy.
  - Dedicated background cron worker (`ShortsClipWorker`) that carves segments with FFmpeg 9:16 center-crop (`crop='2*trunc(ih*9/32)':'ih':'2*trunc((iw-ow)/4)':0,scale=1080:1920:flags=lanczos`), stitches multi-segment clips, burns safe-zone vertical dynamic subtitles, and stores finalized reels into `storage/assets/project_<id>/shorts/`.

## Out of Scope (Do Not Implement)
- Frontend client interface (database status checks and Prisma Studio dashboard only).
- User authentication and authorization (intended for local headless automation).
- Hosting the local AI models (assume accessible local endpoints and Docker containers).