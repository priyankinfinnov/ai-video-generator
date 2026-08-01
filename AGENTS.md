# Project Overview
This is a backend-only automation pipeline for generating video assets (audio & images) from creator personas and script ideas. The core workflow leverages locally hosted AI models to execute the pipeline step-by-step, updating execution statuses in the database to ensure progress is persistent and recoverable:

1. **Persona Configuration**: Retrieve a pre-configured persona from the database (containing targeted topics, reference images, and stylistic guidelines).
2. **Project Creation (Detached API)**: Accept a raw input topic and optional duration via API (`POST /api/projects`), validate the persona, create a `VideoProject` record in `PENDING` state, and return immediately.
3. **Script Generation, TTS Tagging & Splitting (Worker Mode - Phase 1 LLM)**: The background worker daemon picks up `PENDING` projects, generates the script via local LLM, refines it with persona style guidelines, rewrites it with expressive inline TTS control tags (`[inhale]`, `[gasp]`, `[pause]`, etc.), splits it into logical parts (`VideoPart`) in a `PENDING` state, and pre-generates image prompts (`imagePrompt`) via LLM for all parts across the database.
4. **Phased Asset Generation & Sequencing (Worker Mode - Single-GPU)**: To optimize single-GPU hardware resources, the background worker processes exactly 1 task at a time in strict prioritized phases across the database:
   - **Phase 1 (LLM)**: Completes script generation and all `imagePrompt` tasks.
   - **Phase 2 (TTS)**: Invokes TTS (using Fish Speech S2 Pro) sequentially for all pending audio parts (`aud_001.mp3`, `aud_002.mp3`).
   - **Phase 3 (ImageGen)**: Invokes ImageGen (using Lemonade Server with persona reference images) sequentially for all pending image parts (`img_001.png`, `img_002.png`).
   - **Immediate Recurrence**: When work exists in the database, tasks execute back-to-back immediately (`0ms` delay). When all tasks complete, the worker sleeps until the next cron interval.
   - Tracks asset generation times (`audioGenSec`, `imageGenSec`) and failure recovery via `retryCount`. If the process is killed or a model fails, the background worker resume-polls remaining pending parts to auto-recover without losing progress.

The API endpoint handles persona validation and `PENDING` project creation. All downstream steps (script generation, splitting, audio/image synthesis, auto-recovery) are executed asynchronously via the background worker daemon to guarantee reliability and transition to COMPLETED when all parts of a project are done.

## Tech stack 
- **Runtime**: Node.js (Express framework) & TypeScript (with `strict: true`)
- **Database**: PostgreSQL with Prisma ORM
- **Storage**: Local directory for file storage (audios, videos, images)
- **Models**: Locally hosted Lemonade server (OpenAI-compatible APIs for LLM and Image Gen) & Fish Speech S2 Pro server for TTS (configured via `FISH_SPEECH_URL`)
- **Frontend**: None (this project will run locally only, user will check everything in DB)
- **Authentication**: None (this project will run locally only)

## Fast Verification Commands
- Run TypeScript compilation check: `npx tsc --noEmit`
- Run Prisma schema validation check: `npx prisma validate`
- Run linting checks: `npm run lint`

## Quick Rules & Guardrails
- **Language**: TypeScript with `strict: true`. No `any` types allowed.
- **Database Schema Updates**: Always run database sync/migration (`npx prisma db push` or `npx prisma migrate dev`) whenever the Prisma schema (`schema.prisma`) or database structure is altered.

## Deep Context References
For specific implementation tasks, refer to:
- `.ai/requirements.md` — Feature specs & acceptance criteria
- `.ai/architecture.md` — Folder responsibility & database models
- `.ai/dos-and-donts.md` — Detailed safety rules & architectural patterns