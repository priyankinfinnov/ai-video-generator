# Architecture & Directory Map

This document outlines the codebase layout, system topology, database models, and component responsibilities.

---

## Directory Responsibilities

The codebase follows a modular layout organized by layer and domain concern:

* **`src/server.ts`**: Dedicated REST API HTTP Server entry point exposing client endpoints (GET, POST, PATCH, DELETE) and `/health` probe on `config.PORT` (6001) without background worker execution.
* **`src/worker.ts`**: Dedicated Background Worker Server entry point running `WorkerDaemon` (7-phase single-GPU pipeline), `ShortsClipWorker` (9:16 vertical video carving), and optional worker health check server on `config.WORKER_PORT` (6002).
* **`src/index.ts`**: Primary API entry point re-exporting `src/server.ts`.
* **`src/config/`**: Environment variable validation and service client initializations (`env.ts`, `prisma.ts`).
* **`src/controllers/`**: Express route handlers validating payloads and delegating to services (`auth.controller.ts`, `user.controller.ts`, `team.controller.ts`, `persona.controller.ts`, `project.controller.ts`, `shorts.controller.ts`).
* **`src/routes/`**: Express router definitions (`api.routes.ts`) mounting public auth/docs routes and protected team-scoped routes.
* **`src/middlewares/`**: Express middleware suite including JWT authentication (`auth.middleware.ts`) and Zod schema payload validation (`validation.middleware.ts`).
* **`src/schemas/`**: Zod validation schemas for requests (`api.schemas.ts`).
* **`src/docs/`**: Interactive Swagger OpenAPI 3.0 specification (`swagger.ts`) served at `/docs` and `/api/docs`.
* **`src/types/`**: TypeScript type definitions and Express request augmentations (`auth.types.ts`).
* **`src/services/`**: Core business services including authentication (`auth.service.ts`), team management (`team.service.ts`), user operations (`user.service.ts`), script generation, translation, LLM judging, chapter splitting, Whisper transcription, and local model API clients (`pipeline.service.ts`, `shorts.service.ts`).
* **`src/cron/`**: Background worker daemon (`worker.ts`), single-GPU resource manager (`gpuCoordinator.ts`), dedicated shorts carving/subtitling worker (`shortsClipWorker.ts`), and cron execution documentation (`crons.md`).
* **`src/utils/`**: Media utilities and security helpers including password hashing/JWT token management (`auth.ts`), standardized query pagination (`pagination.ts`), automated FFmpeg video/audio segment stitching, 1440p upscaling orchestration (`ffmpegStitcher.ts`), and 9:16 / 16:9 subtitle burning (`subtitleBurner.ts`).
* **`scripts/`**: Automation tools including high-throughput neural video upscaling (`upscale_video.py`), subtitle burning (`burn_subtitles.ps1`), safe database migrations (`run_migration.ts`), end-to-end live API verification (`verify_live_api.ts`), and hardware telemetry analysis (`performance/`).
* **`prisma/`**: PostgreSQL configuration and schema definitions (`schema.prisma`).
* **`storage/`**: Local filesystem storage containing generated assets, persona presets, and export outputs.
* **`video-upscaler/`**: Dedicated Docker container setup (`setup-upscaler.md`), Dockerfile, and docker-compose for high-throughput Phase 6 video super-resolution (`realesr-general-x4v3.pth` SRVGGNetCompact) to 1440p master resolution.
* **`comfyui-minimax-h3/`**: Setup guide (`setup-minimax-h3.md`), docker compose, node patch (`patch_turbo.py`), and API workflows for MiniMax H3 video generation.
* **`comfyui-flashhead/`**: Setup guide (`setup-flashhead.md`) and API workflow for SoulX FlashHead talking head video generation.
* **`comfyui-ltx/`**: Setup guide (`setup-ltx.md`) and workflow files for LTX video generation.

---

## System Topology & Data Flow

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant API as Express API
    participant DB as PostgreSQL DB
    participant Worker as Worker Daemon
    participant GPU as GPU Coordinator
    participant Models as Local AI Models (Lemonade, Fish Speech, ComfyUI, Whisper)

    User->>API: POST /api/projects (rawInputText or generatedScript, type, language)
    API->>DB: Validate Persona & Create Project (status: PENDING)
    API-->>User: Return Project (status: PENDING)

    loop Background Daemon Single-GPU Cycle
        Worker->>DB: Query for next PENDING task (Script, TTS, Image, Video, FlashHead, Stitching, Upscaling)
        Worker->>GPU: ensurePhaseEnvironment(targetPhase)
        GPU->>Models: Manage containers & model VRAM loading (10s health check polling)
        Worker->>Models: Invoke Local AI service request
        Models-->>Worker: Return generated script / asset / transcription payload
        Worker->>DB: Save asset file & update database state (atomic progress persist)
    end
```

For full phase-by-phase single-GPU execution details, see [Pipeline Execution & Single-GPU Workflow](file:///e:/Video%20creation/.ai/pipeline-execution.md).

---

## Database Schema & Tables

PostgreSQL schema managed via Prisma (`prisma/schema.prisma`).

```mermaid
erDiagram
    Team ||--|{ User : "members"
    Team ||--|| User : "admin"
    Team ||--o{ Persona : "owns"
    Team ||--o{ VideoProject : "owns"
    Team ||--o{ VideoPart : "owns"
    Team ||--o{ VideoPartAsset : "owns"
    Team ||--o{ ScriptIterationLog : "owns"
    Team ||--o{ ShortsProject : "owns"
    Team ||--o{ ShortsClip : "owns"
    Persona ||--o{ VideoProject : "creates"
    Persona ||--o{ VideoPart : "owns"
    VideoProject ||--|{ VideoPart : "has"
    VideoProject ||--|{ VideoPartAsset : "has"
    VideoProject ||--o{ ScriptIterationLog : "logs"
    VideoProject ||--o{ ShortsProject : "converts_to"
    ShortsProject ||--|{ ShortsClip : "contains"
    VideoPart ||--|{ VideoPartAsset : "has"

    User {
        Int id PK
        String email
        String password
        String name
        String phoneNumber
        Boolean isVerified
        Boolean isEnabled
        Int teamId FK
        DateTime createdAt
        DateTime updatedAt
    }

    Team {
        Int id PK
        String name
        Int adminUserId FK
        DateTime createdAt
        DateTime updatedAt
    }

    Persona {
        Int id PK
        Int teamId FK
        String name
        String[] topics
        String characterSheetPath
        String headPicturePath
        String referenceAudioPath
        String writingDnaPath
        String visualDnaPath
        String scriptPromptPath
        String videoPromptPath
        String scriptJudgePath
        DateTime createdAt
        DateTime updatedAt
    }

    VideoProject {
        Int id PK
        Int teamId FK
        Int personaId FK
        String rawInputText
        Float roughLengthInMins
        String generatedScript
        Int wordCount
        ProjectType type
        ProjectLanguage language
        VideoProjectStatus status
        Boolean isPublished
        String publishedLink
        Float scriptGenSec
        Float partsSplittingSec
        Float ttsRewriteSec
        Float partsCreationSec
        Float totalAudioGenSec
        Float totalVideoGenSec
        Float upscaleGenSec
        String exportDirectory
        DateTime createdAt
        DateTime updatedAt
    }

    VideoPart {
        Int id PK
        Int teamId FK
        Int projectId FK
        Int personaId FK
        Int sequenceNumber
        String partText
        String ttsText
        String audioPath
        PartAssetStatus audioStatus
        Float audioGenSec
        Float audioDuration
        String wordTimestamps
        Int retryCount
        DateTime createdAt
        DateTime updatedAt
    }

    VideoPartAsset {
        Int id PK
        Int teamId FK
        Int projectId FK
        Int videoPartId FK
        AssetType assetType
        String prompt
        String generationPromptText
        String path
        PartAssetStatus status
        Float desiredDuration
        Float genSec
        Int retryCount
        DateTime createdAt
        DateTime updatedAt
    }

    ScriptIterationLog {
        Int id PK
        Int teamId FK
        Int projectId FK
        Int attemptNumber
        String scriptText
        String verdict
        Int score
        String judgeFeedback
        DateTime createdAt
    }

    ShortsProject {
        Int id PK
        Int teamId FK
        Int videoProjectId FK
        ShortsProjectStatus status
        String transcript
        String llmRawOutput
        String llmVerifiedOutput
        Float transcribeSec
        Float llmSearchSec
        Float llmVerifySec
        Float totalRenderSec
        String exportDirectory
        DateTime createdAt
        DateTime updatedAt
    }

    ShortsClip {
        Int id PK
        Int teamId FK
        Int shortsProjectId FK
        String title
        String shortsTranscript
        String viralityReason
        Json segments
        ShortsClipStatus status
        String videoPath
        String rawVideoPath
        String subtitlesPath
        Float duration
        Float renderSec
        Float subtitlesSec
        Int retryCount
        DateTime createdAt
        DateTime updatedAt
    }
```

### 1. `User` Table (`Users`)
Stores registered platform users with secure peppered bcrypt password hashes, status flags, and team associations.
* **`id`** (Int, PK): Unique identifier.
* **`email`** (String, Unique): User's primary email address.
* **`password`** (String): Bcrypt hashed password combined with a system-wide secret pepper (`PASSWORD_PEPPER`).
* **`name`** (String): User's full display name.
* **`phoneNumber`** (String, Optional): User's phone number.
* **`isVerified`** (Boolean): Email verification flag (must be true before logging in).
* **`isEnabled`** (Boolean): Account active flag (disabled accounts are blocked by `authenticateJwt`).
* **`teamId`** (Int, FK, Optional): Assigned [Team](file:///e:/Video%20creation/.ai/architecture.md#2-team-table-teams) ID.
* **`createdAt` / `updatedAt`** (DateTime): Timestamps.

### 2. `Team` Table (`Teams`)
Represents an isolated multi-tenant organization or creator workspace. Every user automatically gets a personal team upon registration with the user assigned as `adminUserId`.
* **`id`** (Int, PK): Unique identifier.
* **`name`** (String): Team workspace name.
* **`adminUserId`** (Int, FK): Foreign key referencing the admin [User](file:///e:/Video%20creation/.ai/architecture.md#1-user-table-users).
* **`createdAt` / `updatedAt`** (DateTime): Timestamps.

### 3. `Persona` Table (`Personas`)
Stores content creator persona guidelines and asset paths, scoped to a team.
* **`id`** (Int, PK): Unique identifier.
* **`teamId`** (Int, FK): Multi-tenant reference to owning [Team](file:///e:/Video%20creation/.ai/architecture.md#2-team-table-teams).
* **`name`** (String): Persona name.
* **`topics`** (String[]): Topics/niches for script generation.
* **`characterSheetPath`** (String, Optional): File path to primary character reference sheet.
* **`headPicturePath`** (String, Optional): File path to head portrait image for talking head generation (falls back to `characterSheetPath`).
* **`referenceAudioPath`** (String, Optional): File path to voice reference audio file for TTS voice cloning.
* **`writingDnaPath`** (String, Optional): Path to writing DNA style guidelines file.
* **`visualDnaPath`** (String, Optional): Path to visual DNA style guidelines file.
* **`scriptPromptPath`** (String, Optional): Path to script generation prompt file.
* **`videoPromptPath`** (String, Optional): Path to video planning prompt file.
* **`scriptJudgePath`** (String, Optional): Path to LLM script judge evaluation prompt file.
* **`createdAt` / `updatedAt`** (DateTime): Timestamps.

### 4. `VideoProject` Table (`VideoProjects`)
Tracks video generation project lifecycle and aggregate execution telemetry, scoped to a team.
* **`id`** (Int, PK): Unique identifier.
* **`teamId`** (Int, FK): Multi-tenant reference to owning [Team](file:///e:/Video%20creation/.ai/architecture.md#2-team-table-teams).
* **`personaId`** (Int, FK): Reference to parent [Persona](file:///e:/Video%20creation/.ai/architecture.md#3-persona-table-personas).
* **`rawInputText`** (String, Optional): Original topic or raw user input prompt.
* **`roughLengthInMins`** (Float, Optional): User-requested video duration target in minutes.
* **`generatedScript`** (String, Optional): LLM-generated or pre-supplied script.
* **`wordCount`** (Int, Optional): Calculated target word count.
* **`type`** (Enum: `FULL_AI_GENERATED_VIDEO`, `AUDIOBOOK`, `TALKING_HEAD_VIDEO`): Project variant.
* **`language`** (Enum: `ENGLISH`, `GERMAN`, `SPANISH`): Project script language.
* **`status`** (Enum `VideoProjectStatus`): Current pipeline status (`PENDING` .. `VIDEO_PLANNING_PENDING` .. `ASSET_GENERATION_IN_PROGRESS` .. `UPSCALING_PENDING` .. `UPSCALING_IN_PROGRESS` .. `COMPLETED` / `FAILED`).
* **`isPublished`** (Boolean): Indicates whether the video project has been published (defaults to `false`).
* **`publishedLink`** (String, Optional): External URL of the published video for future reference.
* **`scriptGenSec`, `partsSplittingSec`, `ttsRewriteSec`, `partsCreationSec`** (Float, Optional): Phase execution benchmarks.
* **`totalAudioGenSec`, `totalVideoGenSec`, `upscaleGenSec`** (Float, Optional): Aggregate audio, video synthesis, and 1440p upscaling metrics.
* **`exportDirectory`** (String, Optional): Output directory path for exported files.
* **`createdAt` / `updatedAt`** (DateTime): Timestamps.

### 5. `VideoPart` Table (`VideoParts`)
Represents each split chapter (~20-25 words) of the script, its TTS text, and generated audio track, scoped to a team.
* **`id`** (Int, PK): Unique identifier.
* **`teamId`** (Int, FK): Multi-tenant reference to owning [Team](file:///e:/Video%20creation/.ai/architecture.md#2-team-table-teams).
* **`projectId`** (Int, FK): Foreign key to [VideoProject](file:///e:/Video%20creation/.ai/architecture.md#4-videoproject-table-videoprojects).
* **`personaId`** (Int, FK): Foreign key to [Persona](file:///e:/Video%20creation/.ai/architecture.md#3-persona-table-personas).
* **`sequenceNumber`** (Int): Chapter index order.
* **`partText`** (String): Exact split chapter script text.
* **`ttsText`** (String, Optional): Speech synthesis optimized text with Fish Speech inline tags.
* **`audioPath`** (String, Optional): Path to generated audio file (`aud_00X.mp3`).
* **`audioStatus`** (Enum `PartAssetStatus`): Audio generation status (`PENDING`, `GENERATING`, `COMPLETED`, `FAILED`).
* **`audioGenSec`** (Float, Optional): Duration of TTS synthesis in seconds.
* **`audioDuration`** (Float, Optional): Length of voiceover audio in seconds.
* **`wordTimestamps`** (JSON String, Optional): Whisper word-level timing intervals (`formatWordTimestamps`).
* **`retryCount`** (Int): Attempt counter.
* **`createdAt` / `updatedAt`** (DateTime): Timestamps.

### 6. `VideoPartAsset` Table (`VideoPartAssets`)
Represents visual assets (images, videos, talking head clips) attached to a `VideoPart`, scoped to a team.
* **`id`** (Int, PK): Unique identifier.
* **`teamId`** (Int, FK): Multi-tenant reference to owning [Team](file:///e:/Video%20creation/.ai/architecture.md#2-team-table-teams).
* **`projectId`** (Int, FK): Foreign key to `VideoProject`.
* **`videoPartId`** (Int, FK): Foreign key to `VideoPart`.
* **`assetType`** (Enum `AssetType`: `IMAGE`, `VIDEO`, `TALKING_HEAD`): Media asset type.
* **`prompt`** (String, Optional): Structured visual planning prompt.
* **`generationPromptText`** (String, Optional): Final expanded prompt sent to AI generation engines.
* **`path`** (String, Optional): File path to generated asset (`img_00X.png` / `vid_00X_X.mp4`).
* **`status`** (Enum `PartAssetStatus`): Generation status (`PENDING`, `GENERATING`, `COMPLETED`, `FAILED`).
* **`desiredDuration`** (Float, Optional): Target duration in seconds for video clips.
* **`genSec`** (Float, Optional): Time taken to synthesize asset in seconds.
* **`retryCount`** (Int): Attempt counter.
* **`createdAt` / `updatedAt`** (DateTime): Timestamps.

### 7. `ScriptIterationLog` Table (`ScriptIterationLogs`)
Logs script judge evaluation scores and feedback during script improvement iterations, scoped to a team.
* **`id`** (Int, PK): Unique identifier.
* **`teamId`** (Int, FK): Multi-tenant reference to owning [Team](file:///e:/Video%20creation/.ai/architecture.md#2-team-table-teams).
* **`projectId`** (Int, FK): Foreign key to `VideoProject`.
* **`attemptNumber`** (Int): Judge iteration attempt count (1..3).
* **`scriptText`** (String): Evaluated script content.
* **`verdict`** (String, Optional): Evaluation decision (`APPROVED` / `NEEDS_REVISION`).
* **`score`** (Int, Optional): Numerical score (0-100).
* **`judgeFeedback`** (String, Optional): Detailed judge critique and feedback.
* **`createdAt`** (DateTime): Timestamp of evaluation.

### 8. `ShortsProject` Table (`ShortsProjects`)
Manages the end-to-end conversion lifecycle of a long-form video into vertical Reels / Shorts, scoped to a team.
* **`id`** (Int, PK): Unique identifier.
* **`teamId`** (Int, FK): Multi-tenant reference to owning [Team](file:///e:/Video%20creation/.ai/architecture.md#2-team-table-teams).
* **`videoProjectId`** (Int, FK): Foreign key to source [VideoProject](file:///e:/Video%20creation/.ai/architecture.md#4-videoproject-table-videoprojects).
* **`status`** (Enum `ShortsProjectStatus`): Pipeline progress state (`PENDING`, `TRANSCRIBING`, `SEGMENT_SEARCH_IN_PROGRESS`, `VERIFYING`, `CLIPS_IN_PROGRESS`, `COMPLETED`, `FAILED`).
* **`transcript`** (String, Optional): Formatted word-level timestamped transcript extracted from the source media via Whisper.
* **`llmRawOutput`** (String, Optional): Unparsed candidate JSON returned from the LLM discovery pass.
* **`llmVerifiedOutput`** (String, Optional): Verified, audited JSON returned from the LLM verification pass.
* **`errorMessage`** (String, Optional): Error details if any stage fails.
* **`transcribeSec`** (Float, Optional): Duration of Whisper speech transcription.
* **`llmSearchSec`** (Float, Optional): Latency of LLM candidate discovery.
* **`llmVerifySec`** (Float, Optional): Latency of LLM verification pass.
* **`totalRenderSec`** (Float, Optional): Sum of FFmpeg carving, stitching, and subtitle burning duration across all clips.
* **`exportDirectory`** (String, Optional): Storage directory where output shorts are rendered (`storage/assets/project_<id>/shorts/`).
* **`createdAt` / `updatedAt`** (DateTime): Timestamps.

### 9. `ShortsClip` Table (`ShortsClips`)
Represents an individual viral short extracted from a long-form video project, scoped to a team.
* **`id`** (Int, PK): Unique identifier.
* **`teamId`** (Int, FK): Multi-tenant reference to owning [Team](file:///e:/Video%20creation/.ai/architecture.md#2-team-table-teams).
* **`shortsProjectId`** (Int, FK): Foreign key to parent [ShortsProject](file:///e:/Video%20creation/.ai/architecture.md#8-shortsproject-table-shortsprojects).
* **`title`** (String): Catchy, hook-driven short title.
* **`shortsTranscript`** (String): Full continuous transcript of the short.
* **`viralityReason`** (String, Optional): Content strategy rationale for why this clip hooks viewers and drives retention.
* **`segments`** (Json): Array of chronological segment intervals (`{ start_time: number, end_time: number, segment_transcript: string }`).
* **`status`** (Enum `ShortsClipStatus`): Execution status (`PENDING`, `CARVING_IN_PROGRESS`, `BURNING_SUBTITLES_IN_PROGRESS`, `COMPLETED`, `FAILED`).
* **`videoPath`** (String, Optional): Final 9:16 subtitled MP4 file path.
* **`rawVideoPath`** (String, Optional): Carved and stitched 9:16 MP4 video path prior to subtitle burning.
* **`subtitlesPath`** (String, Optional): Generated `.ass` / `.srt` subtitle file path.
* **`duration`** (Float, Optional): Clip duration in seconds.
* **`renderSec`** (Float, Optional): Time taken by FFmpeg to carve and concatenate segments.
* **`subtitlesSec`** (Float, Optional): Time taken to burn vertical subtitles.
* **`retryCount`** (Int): Attempt counter.
* **`errorMessage`** (String, Optional): Failure diagnostics.
* **`createdAt` / `updatedAt`** (DateTime): Timestamps.

---

## REST API & Multi-Tenancy Architecture

All endpoints (except public auth and Swagger documentation) are protected by the `authenticateJwt` middleware. Requests must provide a Bearer JWT token in the `Authorization` header (`Authorization: Bearer <token>`).

### Security & Authentication Flow
1. **Sign-up (`POST /api/auth/signup`)**: Validates input via Zod schema (`email`, `password`, `name`, `phoneNumber`). Hashes password with bcrypt + `PASSWORD_PEPPER`. Creates User and automatically provisions a personal Team (`adminUserId` set to new User ID). Emits a one-time verification token (JWT) logged to console.
2. **Email Verification (`GET|POST /api/auth/verify`)**: Validates token and flips `isVerified: true`.
3. **Login (`POST /api/auth/login`)**: Verifies credentials, confirms `isVerified: true` and `isEnabled: true`, and issues a 30-day JWT signed with `JWT_SECRET`.
4. **Current Profile (`GET /api/auth/me`)**: Returns user profile and associated team details.

### Pagination Mechanism
All `GET` list endpoints utilize standardized pagination parsed via `parsePagination`:
- **Query parameters**: `page` (default `1`, min `1`), `limit` / `pageSize` (default `20`, min `1`, max `100`).
- **Standard Envelope**:
  ```json
  {
    "data": [...],
    "pagination": {
      "page": 1,
      "pageSize": 20,
      "totalCount": 42,
      "totalPages": 3,
      "hasNextPage": true,
      "hasPrevPage": false
    }
  }
  ```

### API Endpoints Summary

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/docs` / `/api/docs` | Public | Interactive Swagger OpenAPI 3.0 Documentation UI |
| `GET` | `/api/docs.json` | Public | Raw OpenAPI 3.0 JSON specification |
| `POST` | `/api/auth/signup` | Public | Register new user + auto-provision default team |
| `GET/POST`| `/api/auth/verify` | Public | Verify user email with JWT verification token |
| `POST` | `/api/auth/login` | Public | Login with email + password, receive 30-day JWT |
| `GET` | `/api/auth/me` | JWT | Get current authenticated user and team info |
| `GET` | `/api/users` | JWT | List users in current team (paginated) |
| `GET` | `/api/users/:id` | JWT | Get user details by ID (team-scoped) |
| `PATCH`| `/api/users/:id/status`| JWT | Enable or disable user account |
| `GET` | `/api/teams/current` | JWT | Get current team details and member list |
| `POST` | `/api/teams/members` | JWT | Add/assign existing user to current team |
| `POST` | `/api/personas` | JWT | Create creator persona (scoped to team) |
| `GET` | `/api/personas` | JWT | List creator personas (paginated, scoped to team) |
| `GET` | `/api/personas/:id` | JWT | Get creator persona by ID (scoped to team) |
| `DELETE`| `/api/personas/:id` | JWT | Delete creator persona (scoped to team) |
| `POST` | `/api/projects` | JWT | Create video generation project (scoped to team) |
| `GET` | `/api/projects` | JWT | List video projects (paginated, scoped to team) |
| `GET` | `/api/projects/:id` | JWT | Get full project details and parts (scoped to team) |
| `PATCH`| `/api/projects/:id` | JWT | Update project publishing link or metadata |
| `DELETE`| `/api/projects/:id` | JWT | Delete video project and associated records |
| `POST` | `/api/shorts-projects`| JWT | Initialize vertical short conversion (scoped to team) |
| `GET` | `/api/shorts-projects`| JWT | List shorts conversion projects (paginated) |
| `GET` | `/api/shorts-projects/:id`| JWT | Get shorts project details and clips |
| `GET` | `/api/shorts-projects/:id/clips`| JWT | List generated shorts clips for project |
| `GET` | `/api/shorts-clips/:id` | JWT | Get specific shorts clip details |

---

## Single-GPU Architecture & Resource Isolation

To optimize GPU hardware utilization and avoid out-of-memory crashes:
1. **Isolated Phases**: Models (LLM, TTS, ImageGen, VideoGen MiniMax H3, FlashHead, AI 1440p Upscaling) are dynamically loaded and unloaded in strictly sequential phases by `GpuCoordinator`.
2. **Container Lifecycle**: Docker containers (`fish-speech-s2pro`, `comfyui_minimax_h3_api`, `comfyui_flashhead_api`, `video_upscaler_api`) are started and stopped on demand, verified via recursive 10-second health checks. Phase 6 video super-resolution runs in the isolated `video_upscaler_api` container with `/app/storage`, `/app/scripts`, and `/app/models` mounts.
3. **Atomic Resilience**: Task execution updates DB status per item, enabling seamless background recovery if an AI service fails or is interrupted.

For complete execution logic, refer to [Pipeline Execution & Single-GPU Workflow](file:///e:/Video%20creation/.ai/pipeline-execution.md).