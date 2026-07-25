# Project Overview
This is a backend-only automation pipeline for generating video assets (audio & images) from creator personas and script ideas. The core workflow leverages locally hosted AI models to execute the pipeline step-by-step, updating execution statuses in the database to ensure progress is persistent and recoverable:

1. **Persona Configuration**: Retrieve a pre-configured persona from the database (containing targeted topics, reference images, and stylistic guidelines).
2. **Script Generation & Refining**: Accept a raw input or topic from the user, generate a script using a local LLM, and refine it.
3. **Script Splitting**: Segment the refined script into individual logical parts (sentences or sections) and write them to the database in a `PENDING` state.
4. **Asset Generation (Cron/Worker Mode)**: A background cron job periodically polls the database for pending segments. It processes them in small chunks/parts, invoking local TTS (for audio) and local ImageGen (for images, keeping consistency using the persona's reference images). If the process is killed or a model fails, the cron resume-polls remaining pending parts to auto-recover without losing progress.
5. **Asset Export**: Once all segments for a project are completed, package and export the audio and image files to a local directory using a numbered sequence (e.g., `aud_001.mp3`, `img_001.png`) so a human editor can compile easily in video editing software.

The initial pipeline (steps 1–3) is triggered via an orchestrator endpoint. Step 4 is processed independently via a background cron/worker to guarantee reliability and auto-recovery. Step 5 is triggered automatically when the cron detects all parts of a project are completed.

## Tech stack 
- **Runtime**: Node.js (Express framework) & TypeScript (with `strict: true`)
- **Database**: PostgreSQL with Prisma ORM
- **Storage**: Local directory for file storage (audios, videos, images)
- **Models**: Locally hosted Lemonade server (OpenAI-compatible APIs for LLM, TTS, and Image Gen) running at `http://localhost:13305` (Ollama is not used)
- **Frontend**: None (this project will run locally only, user will check everything in DB)
- **Authentication**: None (this project will run locally only)

## Fast Verification Commands
- Run TypeScript compilation check: `npx tsc --noEmit`
- Run Prisma schema validation check: `npx prisma validate`
- Run linting checks: `npm run lint`

## Quick Rules & Guardrails
- **Language**: TypeScript with `strict: true`. No `any` types allowed.

## Deep Context References
For specific implementation tasks, refer to:
- `.ai/requirements.md` — Feature specs & acceptance criteria
- `.ai/architecture.md` — Folder responsibility & database models
- `.ai/dos-and-donts.md` — Detailed safety rules & architectural patterns