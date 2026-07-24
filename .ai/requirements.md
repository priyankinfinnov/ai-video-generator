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
- **Asset Exporting**: Automatically packages and copies all finalized audio and image assets to a local directory in a clean sequence (`aud_001.mp3`, `img_001.png`) when all segments of a project are done.

## Out of Scope (Do Not Implement)
- Frontend client interface (database status checks only).
- User authentication and authorization.
- Video compilation/rendering (handled by human editors).
- Hosting the local AI models (assume accessible local endpoints).