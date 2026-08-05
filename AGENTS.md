# Project Overview
This is a backend-only automation pipeline for generating video assets (audio & images) from creator personas and script ideas. The core workflow leverages locally hosted AI models to execute the pipeline step-by-step, updating execution statuses in the database to ensure progress is persistent and recoverable:

1. **Persona Configuration**: Retrieve a pre-configured persona from the database (containing targeted topics, reference images, reference audio for voice cloning via `referenceAudioPath`, writing DNA guidelines via `writingDnaPath`, visual DNA guidelines via `visualDnaPath`, script prompt guidelines via `scriptPromptPath`, and video prompt guidelines via `videoPromptPath`).
2. **Project Creation (Detached API)**: Accept a raw input topic and optional duration via API (`POST /api/projects`), validate the persona, create a `VideoProject` record in `PENDING` state, and return immediately.
3. **Script Generation, Chapter Splitting & Video Asset Creation (Worker Mode - Phase 1 LLM)**: The background worker daemon picks up `PENDING` projects, generates the script via local LLM using persona writing DNA (`writingDnaPath`) and script prompt guidelines (`scriptPromptPath`), splits the script into video chapters (`VideoPart`) in a `PENDING` state using persona visual DNA (`visualDnaPath`) and video prompt guidelines (`videoPromptPath`) via structured LLM output (`generateVideoChapters`), rewrites the entire script for speech synthesis in a single LLM request (`rewriteTextForTts`), aligns TTS tags back to chapters via word-level matching (`alignTtsToChapters`), populates `VideoPart.ttsText` with `tts_script_lines`, and creates associated `VideoPartAsset` entries (`assetType = VIDEO`) pre-populated with JSON video chapter animation prompts (`prompt`).
4. **Phased Asset Generation & GPU Coordination (Worker Mode - Single-GPU)**: To optimize single-GPU hardware resources, `WorkerDaemon` delegates GPU state management to `GpuCoordinator` (`src/cron/gpuCoordinator.ts`), which dynamically coordinates Docker containers and Lemonade Server model lifecycle with recursive 10-second health and load verification polling:
   - **Phase 1 (LLM)**: Stops `fish-speech-s2pro` container, unloads non-LLM models from Lemonade Server, ensures `LLM_MODEL` is loaded, and completes script generation and all asset `prompt` tasks (`VideoPartAsset.prompt`).
   - **Phase 2 (TTS)**: Unloads all models from Lemonade Server to free VRAM, starts `fish-speech-s2pro` Docker container, verifies HTTP health, and invokes TTS sequentially for all pending audio parts (`aud_001.mp3`, `aud_002.mp3`) using persona-level voice cloning (`Persona.referenceAudioPath`) when available.
   - **Phase 3 (ImageGen)**: Stops `fish-speech-s2pro` container, unloads non-ImageGen models from Lemonade Server, ensures `IMAGEGEN_MODEL` is loaded, and invokes ImageGen sequentially for all pending image assets (`img_001.png`, `img_002.png`) with 16:9 widescreen aspect ratio (`IMAGEGEN_SIZE`, `IMAGEGEN_ASPECT_RATIO`, `IMAGEGEN_QUALITY`).
   - **Immediate Recurrence**: When work exists in the database, tasks execute back-to-back immediately (`0ms` delay). When all tasks complete, the worker sleeps until the next cron interval.
   - Tracks asset generation times (`audioGenSec`, `genSec`) and failure recovery via `retryCount`. If the process is killed or a model fails, the background worker resume-polls remaining pending parts and assets to auto-recover without losing progress.

The API endpoint handles persona validation and `PENDING` project creation. All downstream steps (script generation, splitting, audio/image synthesis, auto-recovery) are executed asynchronously via the background worker daemon to guarantee reliability and transition to COMPLETED when all parts and assets of a project are done.

## Tech stack 
- **Runtime**: Node.js (Express framework) & TypeScript (with `strict: true`)
- **Database**: PostgreSQL with Prisma ORM
- **Storage**: Local directory for file storage (audios, videos, images)
- **Models**: Locally hosted Lemonade server (OpenAI-compatible APIs for LLM and Image Gen) & Fish Speech S2 Pro server for TTS (configured via `FISH_SPEECH_URL`)
- **Video Workflow**: ComfyUI integration for video generation workflows (`comfyui-ltx/setup-ltx.md` & `comfyui-ltx/workflows/comfy_ltx2.3_workflow.json`)
- **Frontend**: None (this project will run locally only, user will check everything in DB)
- **Authentication**: None (this project will run locally only)

## Fast Verification Commands
- Run TypeScript compilation check: `npx tsc --noEmit`
- Run Prisma schema validation check: `npx prisma validate`
- Run linting checks: `npm run lint`

## Quick Rules & Guardrails
- **Language**: TypeScript with `strict: true`. No `any` types allowed.
- **Database Schema Updates**: Always run database sync/migration (`npx prisma db push` or `npx prisma migrate dev`) whenever the Prisma schema (`schema.prisma`) or database structure is altered. Ensure all Prisma/SQL migrations and commands are strictly non-destructive so that existing database data is preserved (never execute `--force-reset` or data-wiping commands that cause data loss).
- **Environment Variables & Configuration**: Always pull AI service endpoints, API keys, and model identifiers dynamically from environment variables (`config` in `src/config/env.ts`). Never hardcode variables such as `LEMONADE_API_URL`, `LEMONADE_API_KEY`, `LLM_MODEL`, `TTS_MODEL`, `TTS_API_URL`, `IMAGEGEN_MODEL`, `IMAGEGEN_SIZE`, `IMAGEGEN_ASPECT_RATIO`, or `IMAGEGEN_QUALITY` in clients, services, or background workers. Voice cloning reference audio paths are configured per persona in the database (`Persona.referenceAudioPath`), not as global environment variables.

## Deep Context References
For specific implementation tasks, refer to:
- `.ai/requirements.md` — Feature specs & acceptance criteria
- `.ai/architecture.md` — Folder responsibility & database models
- `.ai/dos-and-donts.md` — Detailed safety rules & architectural patterns
- `comfyui-ltx/setup-ltx.md` — ComfyUI setup guide and workflow execution steps