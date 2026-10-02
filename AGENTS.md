# Project Overview

This is a backend-only automation pipeline for generating video assets (audio, images, AI video, and talking head videos) from creator personas and script ideas. The system operates as a persistent background workflow leveraging locally hosted AI models to execute each pipeline stage step-by-step, recording progress in PostgreSQL to guarantee resilience and auto-recovery.

For the full detailed step-by-step pipeline execution and single-GPU phase coordination specification, refer to [Pipeline Execution & Single-GPU Workflow](file:///e:/Video%20creation/.ai/pipeline-execution.md).

---

## Core Pipeline Summary

1. **Persona Configuration**: Retrieves persona guidelines (`topics`, `writingDnaPath`, `visualDnaPath`, `scriptPromptPath`, `videoPromptPath`, `scriptJudgePath`, `referenceAudioPath`, `characterSheetPath`, and `headPicturePath`).
2. **Project Creation & Management (Decoupled REST API & Multi-Tenancy)**: Accepts requests (`POST /api/projects`) with raw topics or pre-supplied scripts, project types (`FULL_AI_GENERATED_VIDEO`, `AUDIOBOOK`, `TALKING_HEAD_VIDEO`), and target languages (`ENGLISH`, `GERMAN`, `SPANISH`), returning immediately while project status is `PENDING`. Features team-based multi-tenancy (`teamId`), JWT authentication with bcrypt + pepper password security, email verification workflow, in-memory configurable rate limiting (`createRateLimiter`), standardized API error responses (`StandardErrorResponse` with `{ error, message, statusCode, details? }` via `sendApiError`), Zod request validation, centralized pagination (`page`, `pageSize`, `totalCount`, `totalPages`), interactive Swagger documentation (`/docs`, `/api/docs`), and full CRUD REST operations (`GET`, `POST`, `PATCH`, `DELETE`) on port 6001 via `src/server.ts` completely decoupled from background processing. Exposes filtered GET endpoints for Video Parts (`/api/video-parts`), Video Part Assets (`/api/video-part-assets`), Script Iteration Logs (`/api/script-iteration-logs`), Shorts Clips (`/api/shorts-clips`), and Automation Runs (`/api/automations/runs`) with multi-tenant filtering by `teamId`.
3. **Script Generation, Verification, Judge Loop & Splitting**: Generates/translates scripts, evaluates quality via LLM judge loop (up to 3 attempts, logged to `ScriptIterationLog`), splits into ~20-25 word chapters, rewrites text for speech synthesis, and populates initial `VideoPart` DB records.
4. **Phased Single-GPU Asset Generation**: Dynamically coordinates single-GPU VRAM across 7 execution phases (LLM planning, TTS voiceover with Whisper word-timestamps, ImageGen widescreen visual synthesis, VideoGen MiniMax H3 video synthesis, FlashHead talking head synthesis, Post-Stitch AI 1440p upscaling, and Automated Subtitle Burning) with 10-second health polling and immediate recurrence (`0ms` delay).
5. **Automated FFmpeg Stitching, 1440p Upscaling & Subtitle Pipeline**: Combines generated audio tracks and visual assets into base 480p output files (`stitched_video_480p.mp4`, `stitched_video_only_480p.mp4`, `stitched_audio.mp3`) in `storage/assets/project_<id>/`, transitions project status to `UPSCALING_PENDING`, executes high-throughput AI super-resolution (`realesr-general-x4v3.pth` SRVGGNetCompact) with inline GPU bicubic 1440p scaling via dedicated `video-upscaler` Docker (`scripts/upscale_video.py`) to produce a final 1440p QHD master (`stitched_video_1440p.mp4` and `stitched_video.mp4`), transitions project status to `BURNING_SUBTITLES_PENDING`, burns YouTube-box subtitles to generate `stitched_video_1440p_subtitled.mp4` (and `stitched_video_subtitled.mp4`), and marks the project `COMPLETED`.
6. **Automated Reels & YouTube Shorts Conversion Pipeline**: Converts completed long-form video projects into viral 9:16 vertical shorts (`POST /api/shorts-projects`). Transcribes audio using local Whisper word-level timestamps, coordinates single-GPU VRAM for LLM candidate discovery (30-60s retention clips with full freedom to mix and match multiple segments from across the video) and verification pass, records pending entries in `ShortsClip`, and employs a dedicated background worker (`ShortsClipWorker`) executing CPU content-aware smart reframing (`scripts/smart_reframe.py` with OpenCV Zoo YuNet face tracking, 15% bbox padding, true two-up split screen `DOUBLE_SPLIT`, blurred slide stack `BLUR_STACK`, and center-crop fallback), multi-segment stitching, and burning safe-zone dynamic word-highlight subtitles (`burnVerticalShortSubtitles`) into `storage/assets/project_<id>/shorts/`.
7. **Social Media Automations & Cross-Platform Publishing**: Manages automated publishing to YouTube and Instagram Reels. Supports OAuth2 linking for creators (`PersonaSocialAccount`), automation schedules (`Automation`) targeting long-form projects (Studio drafts with formatted chapter timestamps, description, and tags) and vertical clips (YouTube Shorts & Instagram Reels via Meta Graph direct resumable upload). Features randomized posting windows (`timeRangeStart` to `timeRangeEnd`), database-enforced cooldowns (`cooldownHours`), manual one-click trigger (`POST /api/automations/:id/trigger`), direct on-demand upload endpoints (`POST /api/projects/:id/upload` and `POST /api/shorts-clips/:id/upload`), and a dedicated 5-minute background worker daemon (`AutomationWorker`) polling pending projects and clips. Historical runs and posting attempts are recorded in real-time in `AutomationRun` and queried via `GET /api/automations/runs`. Traceable URLs (`youtubeUrl`, `youtubeStudioUrl`, `instagramUrl`) and statuses (`NOT_UPLOADED`, `SCHEDULED`, `UPLOADING`, `DRAFT`, `PUBLISHED`, `FAILED`) are saved directly on `VideoProject` and `ShortsClip`.

---

## Tech Stack

* **Runtime**: Node.js (Express framework) & TypeScript (`strict: true`)
* **Architecture**: Decoupled dual-service layout separating the lightweight REST API Server (`src/server.ts`, port `6001`, `npm run dev:api`) from the Background Worker Server (`src/worker.ts`, health port `6002`, `npm run dev:worker`) running `WorkerDaemon` single-GPU coordination, `ShortsClipWorker` 9:16 carving, and `AutomationWorker` social publishing daemon (5-minute poll interval).
* **Database**: PostgreSQL with Prisma ORM (multi-tenant with `Users`, `Teams`, and team-scoped resources)
* **Authentication, Rate Limiting & Multi-Tenancy**: Email + password signup/login with peppered bcrypt, 30-day JWT authentication (`authenticateJwt`), email verification token flow, in-memory configurable rate limiting middleware (`createRateLimiter`, supporting IP and User ID strategies with `X-RateLimit-*` and `Retry-After` headers), standardized error responses (`StandardErrorResponse` via `sendApiError`), team-based multi-tenancy (`teamId` foreign keys on all business models), Zod schema validation (`validateBody`), centralized pagination (`parsePagination`), and Swagger OpenAPI 3.0 UI (`/docs`, `/api/docs`).
* **Storage**: Local directory for file assets (`storage/`)
* **Local AI Models**:
  * **LLM & ImageGen**: Locally hosted Lemonade Server or Omniroute router (`LLM_PROVIDER`, `LLM_API_URL`, `LLM_API_KEY`, `LLM_MODEL` defaulting to `Qwen3.6-27B-MTP-GGUF-UD-Q4_K_XL-unsloth`, `LEMONADE_API_URL`)
  * **TTS**: Fish Speech S2 Pro server with PyTorch `--compile` acceleration (`TTS_API_URL`)
  * **VideoGen**: ComfyUI MiniMax H3 (`COMFYUI_API_URL`, `comfyui-minimax-h3/patch_turbo.py`, and `comfyui-minimax-h3/workflows/h3-singularity-SLA-API.json`)
  * **Talking Head**: ComfyUI SoulX FlashHead (`COMFYUI_FLASHHEAD_API_URL` and `comfyui-flashhead/workflows/flashhead_pro_workflow_api.json`)
  * **Video Upscaler**: Dedicated Docker container (`video-upscaler/`, `video_upscaler_api`) running SRVGGNetCompact (`realesr-general-x4v3.pth`) with inline GPU bicubic scaling to 1440p master
  * **Smart Reframing & Detection**: OpenCV Zoo ONNX models (`storage/models/reframe/face_detection_yunet_2023mar.onnx` and `text_detection_en_ppocrv3_2023may.onnx`) running on CPU in `scripts/smart_reframe.py` for face tracking with 15% bbox padding, true two-up split screen (`DOUBLE_SPLIT`), and blurred stack (`BLUR_STACK`)
* **Audio Transcription**: Whisper (`src/utils/whisperTranscriber.ts`) for speech-to-text word timestamp extraction (`formatWordTimestamps`)
* **Social APIs & Publishing**: YouTube Data API v3 (`googleapis`) for 1440p long-form Studio drafts & vertical Shorts with chapter metadata; Meta Graph API v20.0 (`rupload.facebook.com`) for direct binary chunked resumable upload of Instagram Reels.
* **Performance Telemetry**: Hardware monitoring & log correlation suite (`scripts/performance/PERFORMANCE_MONITORING.md`)
* **Frontend**: Decoupled Next.js web application running on port `6003` consuming the REST API on port `6001` with Bearer JWT tokens

* **Code Intelligence**: **CodeGraph** local SQLite AST knowledge graph (`@colbymchenry/codegraph`) with tree-sitter indexing (`.codegraph/`).

---

## Fast Verification Commands

* Run REST API Server: `npm run dev:api` (port 6001)
* Run Background Worker: `npm run dev:worker` (port 6002)
* Setup Test Database: `npm run db:test:setup` (creates & syncs `ai_video_generator_test`)
* Run Jest Unit Test Suite: `npm run test` (`NODE_ENV=test`)
* Run Live End-to-End API Verification: `npm run test:e2e` (port 6011, `NODE_ENV=test`)
* Run Social Automations E2E Verification: `npm run test:automations` (port 6011, `NODE_ENV=test`)
* Run Complete Test Pipeline: `npm run test:all`
* Run TypeScript compilation check: `npx tsc --noEmit`
* Run Prisma schema validation check: `npx prisma validate`
* Run linting checks: `npm run lint`
* Check CodeGraph index status: `codegraph status`

---

## Quick Rules & Guardrails

* **Code Intelligence & Planning (CodeGraph Mandatory)**: Always utilize **CodeGraph** (`codegraph_explore` MCP tool or CLI `codegraph explore` / `codegraph query` / `codegraph callers` / `codegraph callees` / `codegraph impact`) as the primary tool whenever planning implementations, looking for code functions/classes/interfaces, surveying architecture, tracing call chains, or analyzing blast radius before edits. Do NOT fall back to blind grep/read loops across the repository when CodeGraph delivers exact, line-numbered AST symbol source and call paths in a single round-trip.
* **Language**: TypeScript with `strict: true`. No `any` types allowed.
* **Standardized Error Handling & Rate Limiting**: All API endpoints, controllers, and middlewares must return errors using `sendApiError(res, statusCode, message, options?)` strictly adhering to `StandardErrorResponse` (`{ error, message, statusCode, details? }`). Never output unstructured error objects or ad-hoc strings. Public auth endpoints (`/auth/login`, `/auth/signup`, `/auth/verify`) must enforce in-memory rate limiting (`createRateLimiter`), with IP tracking for unauthenticated endpoints and User ID tracking for authenticated endpoints.
* **Test Environment Isolation (`NODE_ENV=test`)**: All unit and E2E integration tests MUST execute under `NODE_ENV=test` using `.env.test`, targeting the isolated PostgreSQL test database (`ai_video_generator_test`) on test port `6011` with isolated storage (`./storage/test_assets`). Never run unit tests or E2E scripts against the development database (`ai_video_generator`) on port `6001`. `src/config/env.ts` enforces a strict runtime assertion guard that aborts execution immediately if `NODE_ENV=test` ever points to the dev database.
* **Database Schema Updates**: Always run database sync/migration (`npx prisma db push` or `npx prisma migrate dev`) whenever `schema.prisma` or database structure is altered. Ensure all migrations and commands are strictly non-destructive (never execute `--force-reset` or data-wiping commands). For test database updates, use `npm run db:test:push`.
* **Environment Variables & Configuration**: Always pull AI service endpoints, API keys, and model identifiers dynamically from environment variables (`config` in `src/config/env.ts`). Development settings are loaded from `.env` while test settings are loaded from `.env.test` when `NODE_ENV=test`. Never hardcode configuration variables (`PORT`, `WORKER_PORT`, `ENABLE_WORKER_HEALTH_SERVER`, `PASSWORD_PEPPER`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `LLM_PROVIDER`, `LLM_API_URL`, `LLM_API_KEY`, `LEMONADE_API_URL`, `LEMONADE_API_KEY`, `LLM_MODEL`, `TTS_MODEL`, `TTS_API_URL`, `IMAGEGEN_MODEL`, `IMAGEGEN_SIZE`, `IMAGEGEN_ASPECT_RATIO`, `IMAGEGEN_QUALITY`, `COMFYUI_API_URL`, `COMFYUI_FLASHHEAD_API_URL`, `PAUSE_LLM_GENERATION`, `PAUSE_AUDIO_GENERATION`, `PAUSE_VIDEO_GENERATION`). Voice cloning reference audio paths are configured per persona in database (`Persona.referenceAudioPath`), not global env variables.
* **Team Tenancy & Multi-Tenant Access Control**: Every API endpoint other than the user APIs (`/api/auth/*` and `/api/users/*`) requires `teamId` in the request body, query parameters, or `X-Team-ID` header. Requests are intercepted by `requireTeamAccess` middleware to verify the authenticated user has access to that team (403 if unauthorized, 400 if missing/invalid). All resource lookups and mutations (`persona`, `project`, `shortsProject`, `shortsClip`) must be strictly scoped to that `teamId` before reading or updating data.

---

## Deep Context References

For specific implementation details and specifications, refer to:
* [.ai/pipeline-execution.md](file:///e:/Video%20creation/.ai/pipeline-execution.md) — End-to-end pipeline execution, LLM judge loop & GPU phase coordination
* [.ai/architecture.md](file:///e:/Video%20creation/.ai/architecture.md) — System directory map, database models & data flow topology
* [.ai/requirements.md](file:///e:/Video%20creation/.ai/requirements.md) — Feature specs & acceptance criteria
* [.ai/dos-and-donts.md](file:///e:/Video%20creation/.ai/dos-and-donts.md) — Detailed safety rules & architectural patterns
* [.ai/working-with-docker.md](file:///e:/Video%20creation/.ai/working-with-docker.md) — Docker build caching, container lifecycle, and runtime optimization guidelines
* [src/cron/crons.md](file:///e:/Video%20creation/src/cron/crons.md) — Background worker daemon & single-GPU coordinator execution model
* [scripts/performance/PERFORMANCE_MONITORING.md](file:///e:/Video%20creation/scripts/performance/PERFORMANCE_MONITORING.md) — Performance monitoring & telemetry analysis guide
* [comfyui-minimax-h3/setup-minimax-h3.md](file:///e:/Video%20creation/comfyui-minimax-h3/setup-minimax-h3.md) — ComfyUI MiniMax H3 setup guide and workflow execution steps
* [comfyui-flashhead/setup-flashhead.md](file:///e:/Video%20creation/comfyui-flashhead/setup-flashhead.md) — ComfyUI SoulX FlashHead talking head setup guide and workflow execution steps
* [video-upscaler/setup-upscaler.md](file:///e:/Video%20creation/video-upscaler/setup-upscaler.md) — Dedicated Video Upscaler setup guide and workflow execution steps
* [comfyui-echomimic/setup-echomimic-v3.md](file:///e:/Video%20creation/comfyui-echomimic/setup-echomimic-v3.md) — ComfyUI EchoMimic V3 setup guide and workflow execution steps
* [comfyui-ltx/setup-ltx.md](file:///e:/Video%20creation/comfyui-ltx/setup-ltx.md) — ComfyUI setup guide and workflow execution steps
* [.ai/shorts-pipeline.md](file:///e:/Video%20creation/.ai/shorts-pipeline.md) — Reels & YouTube Shorts conversion pipeline specification, smart reframing, and worker architecture
* [src/services/shorts.service.md](file:///e:/Video%20creation/src/services/shorts.service.md) — Shorts service API, Whisper transcription, LLM candidate discovery & verification
* [src/cron/shortsClipWorker.md](file:///e:/Video%20creation/src/cron/shortsClipWorker.md) — Dedicated background worker daemon for 9:16 carving and subtitle burning
* [src/utils/subtitleBurner.md](file:///e:/Video%20creation/src/utils/subtitleBurner.md) — Subtitle burner utility, dynamic word highlighter, and vertical safe-zone presets
* [scripts/smart_reframe.py](file:///e:/Video%20creation/scripts/smart_reframe.py) — Content-aware 9:16 reframing, YuNet face tracking with 15% bbox padding, and two-up split screen
* [scripts/verify_live_api.ts](file:///e:/Video%20creation/scripts/verify_live_api.ts) — Live API automated verification suite
* [.ai/social-automations-plan.md](file:///e:/Video%20creation/.ai/social-automations-plan.md) — Social automations, OAuth token management, YouTube/Instagram upload specs & worker daemon
* [.agents/skills/cleanup-code/SKILL.md](file:///e:/Video%20creation/.agents/skills/cleanup-code/SKILL.md) — Post-development code and artifact cleanup skill


