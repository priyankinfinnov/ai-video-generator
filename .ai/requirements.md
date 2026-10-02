# Product Requirements & Scope

## Core Goal
Building a backend-driven automation platform for AI video content creation and vertical shorts conversion. The system manages creator personas (topics, reference images, audio, DNA styles) and orchestrates a multi-step video asset generation pipeline. To guarantee reliability when running local resource-intensive AI models (TTS, ImageGen, VideoGen, TalkingHead, Upscaling), asset generation runs inside a persistent background worker server decoupled from the REST API HTTP server. This allows the system to auto-recover and resume execution without losing progress if a process is killed or a model fails.

---

## Implemented Platform Scope

### 1. User Authentication, Multi-Tenancy & Access Control
- **User Accounts & Security**: Email + password registration and login with bcrypt hashing combined with a system secret pepper (`PASSWORD_PEPPER`).
- **Token Lifecycle**: 30-day session JWT authentication (`authenticateJwt`) and one-time email verification JWT tokens.
- **Team Multi-Tenancy**: Organization/workspace isolation where every user belongs to an assigned `Team`. All non-user business models (`Persona`, `VideoProject`, `VideoPart`, `VideoPartAsset`, `ScriptIterationLog`, `ShortsProject`, `ShortsClip`) possess foreign key references to `teamId`.
- **Enforced Access Control**: `requireTeamAccess` middleware intercepts all business routes, enforcing `teamId` presence in body, query parameters, or `X-Team-ID` headers, verifying user membership (403 Forbidden), and ensuring cross-tenant data isolation.

### 2. Standardized REST API & Service Decoupling
- **Decoupled Dual-Service Architecture**:
  - **REST API HTTP Server** (`src/server.ts`, port `6001`, `npm run dev:api`): Lightweight, stateless Express server exposing CRUD endpoints without running background workers.
  - **Background Worker Server** (`src/worker.ts`, health port `6002`, `npm run dev:worker`): Dedicated execution server running `WorkerDaemon` and `ShortsClipWorker`.
- **Standardized API Error Responses**: All endpoints and middlewares return uniform error envelopes (`StandardErrorResponse`: `{ error: string, message: string, statusCode: number, details?: unknown }`) via `sendApiError` and centralized `globalErrorHandler` / `notFoundHandler`.
- **Configurable In-Memory Rate Limiting**: `createRateLimiter` middleware protecting sensitive endpoints (`/api/auth/login`, `/api/auth/signup`, `/api/auth/verify`) using configurable time windows, request limits, and IP/User ID tracking strategies with `X-RateLimit-*` and `Retry-After` headers.
- **Request Validation & Pagination**: Zod schema validation (`validateBody`) and centralized pagination envelope (`page`, `pageSize`, `totalCount`, `totalPages`).
- **Interactive Documentation**: Interactive Swagger OpenAPI 3.0 documentation served at `/docs`, `/api/docs`, and `/api/docs.json`.

### 3. Persona Management & CRUD
- **Full CRUD Support**: Complete REST operations (`GET`, `POST`, `PATCH`, `DELETE` at `/api/personas`) scoped to the authenticated user's `teamId`.
- **Persona Profiles**: Target topics, writing DNA, visual DNA, script prompt, video prompt, script judge criteria, voice reference audio, character sheets, and custom head pictures.
- **Partial Updates & Path Clearing**: `PATCH /api/personas/:id` supports updating any subset of persona fields and clearing optional file paths by passing `null`.

### 4. Orchestration, Script Generation & LLM Judge Loop
- **Project Initiation Endpoint**: `POST /api/projects` initiating `FULL_AI_GENERATED_VIDEO`, `AUDIOBOOK`, or `TALKING_HEAD_VIDEO` projects in `ENGLISH`, `GERMAN`, or `SPANISH`, persisting in `PENDING` status.
- **Script Generation & Translation**: Local LLM generation guided by persona DNA guidelines, with automated language verification and translation.
- **LLM Judge Loop**: Up to 3 evaluation cycles scored against persona judge guidelines, logged to `ScriptIterationLog`.
- **Chapter Splitting & TTS Optimization**: Deterministic ~20-25 word chapter splitting and speech-optimized rewriting with inline Fish Speech tags.

### 5. Phased Single-GPU Asset Generation
- **GpuCoordinator VRAM Management**: Dynamic, sequential coordination of single-GPU memory across 7 phases (LLM, Fish Speech S2 Pro TTS, Lemonade ImageGen, ComfyUI MiniMax H3 VideoGen, ComfyUI SoulX FlashHead Talking Head, 1440p Neural Upscaling, and Subtitle Burning).
- **Auto-Recovery**: Persistent database status tracking (`PENDING`, `GENERATING`, `COMPLETED`, `FAILED`) enabling automatic resume on reboot without data loss.

### 6. Media Stitching, AI 1440p Upscaling & Subtitles
- **Automated FFmpeg Stitching**: Assembles generated audio and visual clips into base 480p files (`stitched_video_480p.mp4`, `stitched_audio.mp3`).
- **Post-Stitch 1440p AI Super-Resolution**: Isolated Docker container (`video-upscaler`, `realesr-general-x4v3.pth` SRVGGNetCompact) with inline GPU bicubic scaling to 2560x1440 QHD master at >35 FPS with lossless audio muxing.
- **Static YouTube-Box Subtitles**: Burns high-contrast YouTube-box subtitles onto the 1440p master video.

### 7. Automated Reels & YouTube Shorts Conversion Pipeline
- **Detached API**: `POST /api/shorts-projects` accepting `videoProjectId` and `teamId`.
- **Whisper Speech Transcription**: Audio transcription with sample-accurate word timestamps and acoustic boundary refinement.
- **Single-GPU LLM Discovery & Verification**: Retention-driven extraction of 30-60s multi-segment candidate clips with full mix-and-match freedom and verification against transcript.
- **CPU Content-Aware Smart Reframing (`scripts/smart_reframe.py`)**:
  - YuNet face detection with 15% bounding box padding and 2% deadband stabilization.
  - True two-up split screen (`DOUBLE_SPLIT`) without speaker duplication.
  - Blurred slide stack (`BLUR_STACK`) for wide diagrams and presentations.
  - Automatic fallback to centered 9:16 Lanczos crop.
- **Safe-Zone Dynamic Subtitle Burning**: ASS subtitles (`PlayResX: 1080, PlayResY: 1920, MarginV: 440`) with dynamic word-level highlighting positioned above mobile platform UI controls.

### 8. Social Media Automations & Execution History Tracking
- **Persona Social OAuth Integrations**: Connect YouTube channels and Instagram Professional accounts per persona via OAuth 2.0 with persistent token refresh.
- **Randomized Schedule Windows & Cooldown Engine**: Configure daily posting time windows (`timeRangeStart` to `timeRangeEnd`) with database-enforced cooldown protection (`cooldownHours`) preventing spam.
- **5-Minute Publishing Daemon (`AutomationWorker`)**: Dedicated worker daemon running in `src/worker.ts` polling active rules every 5 minutes.
- **Real-Time Execution Run Logging (`AutomationRun`)**: Records all automation execution attempts (`IN_PROGRESS`, `SUCCESS`, `FAILED`, `SKIPPED_NO_ASSETS`, `SKIPPED_COOLDOWN`, `SKIPPED_QUOTA`) in real-time in the `AutomationRun` table.
- **History & Runs REST API (`GET /api/automations/runs`)**: Exposes paginated, sorted, and filtered execution history for dynamic UI display (showing titles, timestamps, public URLs, error tracebacks, and persona tags).

---

## Decoupled Frontend Integration
- **Web Client Application**: Decoupled Next.js application (`AI-vid-frontend`, port `3000`) consuming the REST API on port `6001` with Bearer JWT tokens. Provides dashboards for persona management (view, create, edit, clone, filter, paginate), project tracking, shorts conversion, and automation posting history.

---

## Out of Scope (Do Not Implement in Backend)
- **Public Cloud Model Hosting**: Model execution is assumed to run on locally accessible endpoints and local Docker containers (Lemonade, Fish Speech, ComfyUI, Video Upscaler).
- **In-Process API Background Processing**: Heavy video/audio generation, upscaling, or reframing must never run inside the Express REST API request-response loop; all heavy work must run asynchronously in `src/worker.ts`.