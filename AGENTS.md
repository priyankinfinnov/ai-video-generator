# Project Overview
This is a backend-only automation pipeline for generating video assets (audio & images) from creator personas and script ideas. The core workflow leverages locally hosted AI models to execute the pipeline step-by-step, updating execution statuses in the database to ensure progress is persistent and recoverable:

1. **Persona Configuration**: Retrieve a pre-configured persona from the database (containing targeted topics, reference images, reference audio for voice cloning via `referenceAudioPath`, writing DNA guidelines via `writingDnaPath`, visual DNA guidelines via `visualDnaPath`, script prompt guidelines via `scriptPromptPath`, and video prompt guidelines via `videoPromptPath`).
2. **Project Creation (Detached API)**: Accept a raw input topic (`rawInputText`) OR a pre-supplied script (`generatedScript`) and optional duration via API (`POST /api/projects`), validate the persona, create a `VideoProject` record in `PENDING` state (where `rawInputText` is optional, with optional `type` enum defaulting to `FULL_AI_GENERATED_VIDEO` [extensible with `AUDIOBOOK`] and `language` enum defaulting to `ENGLISH` [with `GERMAN` and `SPANISH` options]), calculate script word count target (`wordCount`), and return immediately.
3. **Script Generation, Language Verification/Translation, Chapter Splitting & Video Asset Creation (Worker Mode - Phase 1 LLM)**: The background worker daemon picks up `PENDING` projects. If `generatedScript` was pre-supplied, it skips raw script generation; otherwise, it generates the script via local LLM using persona writing DNA (`writingDnaPath`) and script prompt guidelines (`scriptPromptPath`). Before chapter splitting begins, it verifies via LLM (`verifyScriptLanguage`) if the script's first sample sentences match `project.language`. If there is a mismatch, the LLM translates the script (`translateScript`) to `project.language` while strictly preserving structure, tone, and meaning. It then splits the script deterministically into ~20-25 word complete statements (`splitScriptIntoChapters` with clause boundary parsing and `enforceMaxChapterLength`, guaranteeing 100% linear script coverage with 0% duplication and 0 dropped words), rewrites chapter texts for speech synthesis in structured batches (`rewriteChaptersForTts`), and creates `VideoPart` records in a `PENDING` audio state.
4. **Phased Asset Generation & GPU Coordination (Worker Mode - Single-GPU)**: To optimize single-GPU hardware resources, `WorkerDaemon` delegates GPU state management to `GpuCoordinator` (`src/cron/gpuCoordinator.ts`), which dynamically coordinates Docker containers and Lemonade Server model lifecycle with recursive 10-second health and load verification polling:
   - **Phase 1 (LLM)**: Stops `fish-speech-s2pro` and `comfyui-minimax-h3` containers, unloads non-LLM models from Lemonade Server (when `LLM_PROVIDER` is `lemonade`), ensures `LLM_MODEL` is loaded, completes script generation/splitting for `PENDING` projects, executes video asset planning (`planVideoAssetsForProject`) in batches for projects in `VIDEO_PLANNING_PENDING` state using persona visual DNA (`visualDnaPath`), video prompt guidelines (`videoPromptPath`), and word-by-word audio timing bounds via structured LLM output (`generateVideoChapters`), and completes all asset `prompt` tasks (`VideoPartAsset.prompt`).
   - **Phase 2 (TTS)**: Stops `comfyui-minimax-h3` container, unloads all models from Lemonade Server to free VRAM, starts optimized `fish-speech-s2pro` Docker container (with `--compile` PyTorch JIT acceleration enabled), verifies HTTP health, and invokes TTS sequentially for all pending audio parts (`aud_001.mp3`, `aud_002.mp3`) using persona-level voice cloning (`Persona.referenceAudioPath`) when available. Transcribes generated audio via Whisper (`WhisperTranscriber`) to store exact `wordTimestamps` (JSON formatted into word-by-word intervals via `formatWordTimestamps`) and `audioDuration` on `VideoPart`. Upon completing all audio parts, updates project status to `VIDEO_PLANNING_PENDING` (for `FULL_AI_GENERATED_VIDEO` projects) or skips video planning directly to audio stitching and project completion (for `AUDIOBOOK` projects).
   - **Phase 3 (ImageGen)**: Stops `fish-speech-s2pro` and `comfyui-minimax-h3` containers, unloads non-ImageGen models from Lemonade Server, ensures `IMAGEGEN_MODEL` is loaded, and invokes ImageGen sequentially for all pending image assets (`img_001.png`, `img_002.png`) with 16:9 widescreen aspect ratio (`IMAGEGEN_SIZE`, `IMAGEGEN_ASPECT_RATIO`, `IMAGEGEN_QUALITY`), saving the expanded generation prompt to `VideoPartAsset.generationPromptText`.
   - **Phase 4 (VideoGen)**: Stops `fish-speech-s2pro` container, unloads all models from Lemonade Server to free VRAM, starts `comfyui-minimax-h3` Docker container, verifies HTTP health, and invokes `videoGenClient` sequentially for all pending video assets (`vid_001_1.mp4`, `vid_002_2.mp4`) in `VideoPartAsset` (`assetType = VIDEO`) using `fin-api-in-t-minimax_h3_t2v-gguf.json` or `fin-api-turbo-cache-in-ti-minimax_h3_ref2va-w4aB.json` (passing the generated voiceover audio file alongside the prompt), saving the expanded generation prompt to `VideoPartAsset.generationPromptText`.
   - **Immediate Recurrence**: When work exists in the database, tasks execute back-to-back immediately (`0ms` delay). When all tasks complete, the worker sleeps until the next cron interval.
   - Tracks asset generation times (`audioGenSec`, `genSec`), aggregate generation metrics (`totalAudioGenSec`, `totalVideoGenSec`), and failure recovery via `retryCount`. If the process is killed or a model fails, the background worker resume-polls remaining pending parts and assets to auto-recover without losing progress.

5. **Automated Video/Audio Stitching & Export**: When all audio parts and video/image assets for a project reach `COMPLETED` status (or when audio generation finishes for `AUDIOBOOK` projects), stitching functions (`src/utils/ffmpegStitcher.ts`) render and save output variants in `storage/assets/project_<id>/`:
   - For `AUDIOBOOK` projects: `stitchProjectAudio` concatenates all TTS voiceover parts (`aud_001.mp3` .. `aud_00N.mp3`) into `stitched_audio.mp3` and marks the project `COMPLETED`.
   - For `FULL_AI_GENERATED_VIDEO` projects: `stitchProjectVideo` renders 3 output variants:
     - `stitched_video.mp4`: Full video combining 100% TTS voiceover with video background audio discarded (0 volume).
     - `stitched_audio.mp3`: Audio-only file concatenating all TTS voiceover parts (`aud_001.mp3` .. `aud_00N.mp3`).
     - `stitched_video_only.mp4`: Video-only file with audio tracks stripped (`-an -c:v copy`).

The API endpoint handles persona validation and `PENDING` project creation. All downstream steps (script generation, splitting, audio/image/video synthesis, auto-recovery, FFmpeg video/audio stitching) are executed asynchronously via the background worker daemon to guarantee reliability and transition to COMPLETED when all parts and assets of a project are done.

## Tech stack 
- **Runtime**: Node.js (Express framework) & TypeScript (with `strict: true`)
- **Database**: PostgreSQL with Prisma ORM
- **Storage**: Local directory for file storage (audios, videos, images)
- **Models**: Locally hosted Lemonade server or Omniroute router (configured via `LLM_PROVIDER`, `LLM_API_URL`, `LLM_API_KEY`, `LLM_MODEL` defaulting to `Qwen3.6-27B-MTP-GGUF-UD-Q5_K_XL` with MTP draft speculative decoding for LLM, `LEMONADE_API_URL` for Image Gen), Fish Speech S2 Pro server with `--compile` flag for optimized TTS (configured via `TTS_API_URL`), and ComfyUI server for MiniMax H3 video generation with audio-to-video support (configured via `COMFYUI_API_URL`, `comfyui-minimax-h3/patch_turbo.py`, and `comfyui-minimax-h3/workflows/fin-api-turbo-cache-in-ti-minimax_h3_ref2va-w4aB.json`)
- **Video Workflow**: ComfyUI integration for video generation workflows (`comfyui-minimax-h3/setup-minimax-h3.md` & `comfyui-minimax-h3/workflows/fin-api-turbo-cache-in-ti-minimax_h3_ref2va-w4aB.json`)
- **Audio Transcription**: Whisper integration (`src/utils/whisperTranscriber.ts`) for speech-to-text word-level timestamp alignment (`formatWordTimestamps`)
- **Performance Telemetry**: Hardware monitoring and log correlation suite (`scripts/performance/PERFORMANCE_MONITORING.md`)
- **Frontend**: None (this project will run locally only, user will check everything in DB)
- **Authentication**: None (this project will run locally only)

## Fast Verification Commands
- Run TypeScript compilation check: `npx tsc --noEmit`
- Run Prisma schema validation check: `npx prisma validate`
- Run linting checks: `npm run lint`

## Quick Rules & Guardrails
- **Language**: TypeScript with `strict: true`. No `any` types allowed.
- **Database Schema Updates**: Always run database sync/migration (`npx prisma db push` or `npx prisma migrate dev`) whenever the Prisma schema (`schema.prisma`) or database structure is altered. Ensure all Prisma/SQL migrations and commands are strictly non-destructive so that existing database data is preserved (never execute `--force-reset` or data-wiping commands that cause data loss).
- **Environment Variables & Configuration**: Always pull AI service endpoints, API keys, and model identifiers dynamically from environment variables (`config` in `src/config/env.ts`). Never hardcode variables such as `LLM_PROVIDER`, `LLM_API_URL`, `LLM_API_KEY`, `LEMONADE_API_URL`, `LEMONADE_API_KEY`, `LLM_MODEL`, `TTS_MODEL`, `TTS_API_URL`, `IMAGEGEN_MODEL`, `IMAGEGEN_SIZE`, `IMAGEGEN_ASPECT_RATIO`, `IMAGEGEN_QUALITY`, or `COMFYUI_API_URL` in clients, services, or background workers. Voice cloning reference audio paths are configured per persona in the database (`Persona.referenceAudioPath`), not as global environment variables.

## Deep Context References
For specific implementation tasks, refer to:
- `.ai/requirements.md` — Feature specs & acceptance criteria
- `.ai/architecture.md` — Folder responsibility & database models
- `.ai/dos-and-donts.md` — Detailed safety rules & architectural patterns
- `src/cron/crons.md` — Background worker daemon & single-GPU coordinator execution model
- `scripts/performance/PERFORMANCE_MONITORING.md` — Performance monitoring & telemetry analysis guide
- `comfyui-minimax-h3/setup-minimax-h3.md` — ComfyUI MiniMax H3 setup guide and workflow execution steps
- `comfyui-ltx/setup-ltx.md` — ComfyUI setup guide and workflow execution steps
