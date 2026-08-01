# Project Overview
This is a backend-only automation pipeline for generating video assets (audio & images) from creator personas and script ideas. The core workflow leverages locally hosted AI models to execute the pipeline step-by-step, updating execution statuses in the database to ensure progress is persistent and recoverable:

1. **Persona Configuration**: Retrieve a pre-configured persona from the database (containing targeted topics, reference images, and stylistic guidelines).
2. **Project Creation (Detached API)**: Accept a raw input topic and optional duration via API (`POST /api/projects`), validate the persona, create a `VideoProject` record in `PENDING` state, and return immediately.
3. **Script Generation, TTS Tagging & Splitting (Worker Mode)**: The background worker daemon picks up `PENDING` projects, generates the script via local LLM, refines it with persona style guidelines, rewrites it with expressive inline TTS control tags (`[inhale]`, `[gasp]`, `[pause]`, etc.), and splits it into logical parts (`VideoPart`) in a `PENDING` state.
4. **Asset Generation & Sequencing (Worker Mode)**: The background worker periodically polls the database for pending parts:
   - Refines TTS prompts (`ttsText`) and image prompts (`imagePrompt`) via LLM prior to generation.
   - Invokes TTS (using Fish Speech S2 Pro) sequentially for audio generation to prevent server overload.
   - Invokes ImageGen (incorporating persona reference images) via Lemonade Server.
   - Tracks asset generation times (`audioGenSec`, `imageGenSec`) and failure recovery via `retryCount`.
   Assets are saved directly using a numbered sequence (e.g., `aud_001.mp3`, `img_001.png`) in the project's directory. If the process is killed or a model fails, the background worker resume-polls remaining pending parts to auto-recover without losing progress.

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