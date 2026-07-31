# Project Overview
This is a backend-only automation pipeline for generating video assets (audio & images) from creator personas and script ideas. The core workflow leverages locally hosted AI models to execute the pipeline step-by-step, updating execution statuses in the database to ensure progress is persistent and recoverable:

1. **Persona Configuration**: Retrieve a pre-configured persona from the database (containing targeted topics, reference images, and stylistic guidelines).
2. **Script Generation & Refining**: Accept a raw input or topic from the user (along with optional target video duration in minutes), generate a script using a local LLM, and refine it.
3. **Script Splitting**: Segment the refined script into individual logical parts (sentences or sections) and write them to the database in a `PENDING` state.
4. **Asset Generation & Sequencing (Cron/Worker Mode)**: A background cron job periodically polls the database for pending segments. It processes them in small chunks:
   - Refines TTS prompts (`ttsText`) and image prompts (`imagePrompt`) via LLM prior to generation.
   - Invokes TTS (using Fish Speech S2 Pro / local Lemonade Server) for audio generation.
   - Invokes ImageGen (incorporating persona reference images) via Lemonade Server.
   - Measures and stores asset generation times (`audioGenSec`, `imageGenSec`).
   Assets are saved directly using a numbered sequence (e.g., `aud_001.mp3`, `img_001.png`) in the project's directory. If the process is killed or a model fails, the cron resume-polls remaining pending parts to auto-recover without losing progress.

The initial pipeline (steps 1–3) is triggered via an orchestrator endpoint. Step 4 is processed independently via a background cron/worker to guarantee reliability, auto-recovery, and transition to COMPLETED when all parts of a project are done.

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