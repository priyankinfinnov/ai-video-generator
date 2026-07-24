# Project Overview
Main goal of this project is to be a backend only project for video content creation. There will be multiple personas saved in DB (which have details like topics they write about, refence images and more such info). Then we will have a video creation service which takes persona as an input and video content/script from user and create assets for a video. We will use diff models (hosted locally) for diff tasks such as script generation (and refining), spliting script into multiple parts and then for each part it does audio generation and image generation (which uses reference image from persona for consistency). We will then export all audio and images (names as numbered sequence for ordering) into a local directory (which will be picked up by human editor to edit and render video). All steps of the pipeline should be done step by step with updates of status to the respective tables. Video creation should be one main endpoint which triggers all the steps in order.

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