# Project Overview
This is a backend-only automation pipeline for generating video assets (audio & images) from creator personas and script ideas. The core workflow leverages locally hosted AI models to execute the following pipeline step-by-step, updating execution statuses in the database at each stage:

1. **Persona Configuration**: Retrieve a pre-configured persona from the database (containing targeted topics, reference images, and stylistic guidelines).
2. **Script Generation & Refining**: Accept a raw input or topic from the user, generate a script using a local LLM, and refine it.
3. **Script Splitting**: Segment the refined script into individual logical parts (sentences or sections).
4. **Asset Generation**: Parallelly or sequentially generate audio (via local TTS) and images (via local ImageGen) for each segment. Image generation utilizes the persona's reference images to maintain strict visual brand consistency across parts.
5. **Asset Export**: Package and export all generated audio and image files to a local directory using a numbered sequence (e.g., `aud_001.mp3`, `img_001.png`) so a human editor can compile easily in some video editing software and render the final video.

The execution is triggered via a single orchestrator endpoint that initiates the pipeline and handles the status transitions in the DB.


## Tech stack 
- Nodejs for backend.
- Postgress DB for Database and Prisma for ORM.
- Local file directory for file storage (audios, videos, images)
- No frontend (this project will run locally only, user will check everything in DB)
- No authentication or authorization (this project will run locally only)

## Fast Verification Commands
Agents MUST run these commands to verify changes before marking a task complete:
to be updated later

## Quick Rules & Guardrails
- **Language**: TypeScript with `strict: true`. No `any` types allowed.

## Deep Context References
For specific implementation tasks, refer to:
- `.ai/requirements.md` — Feature specs & acceptance criteria
- `.ai/architecture.md` — Folder responsibility & database models
- `.ai/dos-and-donts.md` — Detailed safety rules & architectural patterns