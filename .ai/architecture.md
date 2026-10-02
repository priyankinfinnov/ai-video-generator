# Architecture & Directory Map

This document outlines the codebase layout, system topology, database models, and component responsibilities.

---

## Directory Responsibilities

The codebase follows a modular layout organized by layer and domain concern:

* **`src/server.ts`**: Dedicated REST API HTTP Server entry point exposing client endpoints (GET, POST, PATCH, DELETE) and `/health` probe on `config.PORT` (default: 6001) without background worker execution.
* **`src/worker.ts`**: Dedicated Background Worker Server entry point running `WorkerDaemon` (7-phase single-GPU pipeline), `ShortsClipWorker` (9:16 vertical video carving & smart reframing), `AutomationWorker` (5-minute scheduled social publishing), and optional worker health check server on `config.WORKER_PORT` (default: 6002).
* **`src/index.ts`**: Primary API entry point re-exporting `src/server.ts`.
* **`src/config/`**: Environment variable validation and service client initializations (`env.ts`, `prisma.ts`, `db.ts`).
* **`src/controllers/`**: Express route handlers validating payloads and delegating to services (`auth.controller.ts`, `user.controller.ts`, `team.controller.ts`, `persona.controller.ts`, `project.controller.ts`, `shorts.controller.ts`, `socialAuth.controller.ts`, `automation.controller.ts`).
* **`src/routes/`**: Express router definitions (`api.routes.ts`) mounting public auth/docs routes and protected team-scoped routes.
* **`src/middlewares/`**: Express middleware suite including JWT authentication (`auth.middleware.ts`), team tenancy verification (`team.middleware.ts`), Zod schema payload validation (`validation.middleware.ts`), centralized error handling (`errorHandler.middleware.ts`), and configurable in-memory rate limiting (`rateLimiter.middleware.ts`).
* **`src/schemas/`**: Zod validation schemas for requests (`api.schemas.ts`).
* **`src/docs/`**: Interactive Swagger OpenAPI 3.0 specification (`swagger.ts`) served at `/docs` and `/api/docs`.
* **`src/types/`**: TypeScript type definitions and Express request augmentations (`auth.types.ts`).
* **`src/services/`**: Core business services including authentication (`auth.service.ts`), team management (`team.service.ts`), user operations (`user.service.ts`), social account auth & token renewal (`socialAuth.service.ts`), YouTube Data API v3 uploads (`youtubeUpload.service.ts`), Instagram Reels direct resumable publishing (`instagramPublish.service.ts`), automated scheduling & cooldown engine (`automation.service.ts`), script generation, translation, LLM judging, chapter splitting, Whisper transcription, smart reframing, and local model API clients (`pipeline.service.ts`, `shorts.service.ts`).
* **`src/cron/`**: Background worker daemon (`worker.ts`), single-GPU resource manager (`gpuCoordinator.ts`), dedicated shorts carving/subtitling worker (`shortsClipWorker.ts`), social automation scheduler daemon (`automationWorker.ts`), and cron execution documentation (`crons.md`).
* **`src/utils/`**: Media utilities and security helpers including standardized API error formatting (`errors.ts`), password hashing/JWT token management (`auth.ts`), standardized query pagination (`pagination.ts`), automated FFmpeg video/audio segment stitching, 1440p upscaling orchestration (`ffmpegStitcher.ts`), and 9:16 / 16:9 subtitle burning (`subtitleBurner.ts`).
* **`scripts/`**: Automation tools including high-throughput neural video upscaling (`upscale_video.py`), CPU content-aware smart reframing (`smart_reframe.py`), subtitle burning (`burn_subtitles.ps1`), safe database migrations (`run_migration.ts`), end-to-end live API verification (`verify_live_api.ts`), and hardware telemetry analysis (`performance/`).
* **`prisma/`**: PostgreSQL configuration and schema definitions (`schema.prisma`).
* **`storage/`**: Local filesystem storage containing generated assets (`storage/assets/`), persona presets (`storage/personas/`), export outputs (`storage/exports/`), and local ONNX vision models (`storage/models/reframe/`).
* **`video-upscaler/`**: Dedicated Docker container setup (`setup-upscaler.md`), Dockerfile, and docker-compose for high-throughput Phase 6 video super-resolution (`realesr-general-x4v3.pth` SRVGGNetCompact) to 1440p master resolution.
* **`comfyui-minimax-h3/`**: Setup guide (`setup-minimax-h3.md`), docker compose, node patch (`patch_turbo.py`), and API workflows for MiniMax H3 video generation.
* **`comfyui-flashhead/`**: Setup guide (`setup-flashhead.md`) and API workflow for SoulX FlashHead talking head video generation.
* **`comfyui-ltx/`**: Setup guide (`setup-ltx.md`) and workflow files for LTX video generation.
* **`.codegraph/`**: Local SQLite AST knowledge graph database indexed via `@colbymchenry/codegraph` for instantaneous code symbol search, caller/callee tracing, and blast radius impact analysis.
* **`.agents/skills/`**: Custom development automation skills including post-development code and artifact cleanup (`cleanup-code/SKILL.md`).

---

## System Topology & Data Flow

```mermaid
sequenceDiagram
    autonumber
    actor Client as Web Client / User
    participant API as Express API Server (Port 6001)
    participant DB as PostgreSQL DB
    participant Worker as Background Worker Server (Port 6002)
    participant Daemon as WorkerDaemon (7-Phase GPU)
    participant Shorts as ShortsClipWorker (9:16 CPU)
    participant Auto as AutomationWorker (5-Min Social Cron)
    participant GPU as GPU Coordinator
    participant Models as Local AI Models (Lemonade, Fish Speech, ComfyUI, Whisper, YuNet ONNX)
    participant Social as Social APIs (YouTube v3, Meta Graph rupload)

    Client->>API: POST /api/auth/login (email, password)
    API-->>Client: Return 30-day JWT Bearer token
    Client->>API: POST /api/projects (rawInputText or generatedScript, type, language)
    API->>DB: Validate Persona/Team & Persist Project (status: PENDING)
    API-->>Client: Return 201 Created Project (status: PENDING)

    par Long-Form Pipeline Loop (WorkerDaemon)
        Worker->>Daemon: Poll next PENDING task
        Daemon->>DB: Fetch project & part records
        Daemon->>GPU: ensurePhaseEnvironment(targetPhase)
        GPU->>Models: Manage containers & VRAM loading (10s health check polling)
        Daemon->>Models: Generate Script / Audio / Video / Upscale / Subtitles
        Models-->>Daemon: Return asset files & execution telemetry
        Daemon->>DB: Update database state & mark COMPLETED
    and Shorts Conversion Loop (ShortsClipWorker)
        Worker->>Shorts: Poll next PENDING shorts clip
        Shorts->>Models: CPU Smart Reframing (YuNet 15% pad, double split, blur stack)
        Shorts->>Models: Whisper clip transcription & dynamic word-highlight ASS burning
        Shorts->>DB: Persist final 9:16 subtitled MP4 & mark COMPLETED
    and Social Publishing Loop (AutomationWorker)
        Worker->>Auto: Poll active automations (every 5 mins)
        Auto->>DB: Check scheduledPostAt, cooldownHours, & pending media
        Auto->>Social: Upload YouTube 1440p draft / Shorts or direct Instagram Reel
        Social-->>Auto: Return video ID / media ID and permalinks
        Auto->>DB: Record youtubeUrl / studioUrl / instagramUrl & update status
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
    Team ||--o{ PersonaSocialAccount : "owns"
    Team ||--o{ Automation : "owns"
    Persona ||--o{ VideoProject : "creates"
    Persona ||--o{ VideoPart : "owns"
    Persona ||--o{ PersonaSocialAccount : "has"
    Persona ||--o{ Automation : "configures"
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
        UploadStatus youtubeStatus
        String youtubeVideoId
        String youtubeUrl
        String youtubeStudioUrl
        DateTime youtubeUploadedAt
        String youtubeErrorMessage
        Float scriptGenSec
        Float partsSplittingSec
        Float ttsRewriteSec
        Float partsCreationSec
        Float totalAudioGenSec
        Float totalVideoGenSec
        Float upscaleGenSec
        Float subtitlesGenSec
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
        Float promptGenSec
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
        Float judgeGenSec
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
        String errorMessage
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
        UploadStatus youtubeStatus
        String youtubeVideoId
        String youtubeUrl
        DateTime youtubeUploadedAt
        String youtubeErrorMessage
        UploadStatus instagramStatus
        String instagramMediaId
        String instagramUrl
        DateTime instagramUploadedAt
        String instagramErrorMessage
        Float duration
        Float renderSec
        Float subtitlesSec
        Int retryCount
        DateTime createdAt
        DateTime updatedAt
    }

    PersonaSocialAccount {
        Int id PK
        Int teamId FK
        Int personaId FK
        SocialPlatform platform
        String accountId
        String accountName
        String username
        String profilePictureUrl
        String accessToken
        String refreshToken
        DateTime tokenExpiresAt
        DateTime lastRefreshedAt
        Boolean isConnected
        DateTime createdAt
        DateTime updatedAt
    }

    Automation {
        Int id PK
        Int teamId FK
        Int personaId FK
        SocialPlatform platform
        AutomationTarget target
        UploadType uploadType
        ScheduleFrequency frequency
        String timeRangeStart
        String timeRangeEnd
        Int cooldownHours
        DateTime scheduledPostAt
        DateTime lastRunAt
        DateTime lastSuccessAt
        UploadStatus lastRunStatus
        String lastRunError
        Boolean isEnabled
        DateTime createdAt
        DateTime updatedAt
    }

    AutomationRun {
        Int id PK
        Int teamId FK
        Int automationId FK
        Int personaId FK
        SocialPlatform platform
        AutomationTarget targetType
        UploadType uploadType
        Int videoProjectId FK
        Int shortsClipId FK
        AutomationRunStatus status
        DateTime startedAt
        DateTime completedAt
        String title
        String postUrl
        String mediaId
        String errorMessage
        Boolean isManualTrigger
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
* **`type`** (Enum: `FULL_AI_GENERATED_VIDEO`, `AUDIOBOOK`, `TALKING_HEAD_VIDEO`, `REMOTION_VIDEO`): Project variant.
* **`language`** (Enum: `ENGLISH`, `GERMAN`, `SPANISH`): Project script language.
* **`status`** (Enum `VideoProjectStatus`): Current pipeline status (`PENDING` .. `VIDEO_PLANNING_PENDING` .. `ASSET_GENERATION_IN_PROGRESS` .. `UPSCALING_PENDING` .. `UPSCALING_IN_PROGRESS` .. `BURNING_SUBTITLES_PENDING` .. `BURNING_SUBTITLES_IN_PROGRESS` .. `COMPLETED` / `FAILED`).
* **`isPublished`** (Boolean): Indicates whether the video project has been published (defaults to `false`).
* **`publishedLink`** (String, Optional): External URL of the published video for future reference.
* **`youtubeStatus`** (Enum `UploadStatus`): YouTube upload lifecycle status (`NOT_UPLOADED`, `SCHEDULED`, `UPLOADING`, `DRAFT`, `PUBLISHED`, `FAILED`).
* **`youtubeVideoId`** (String, Optional): YouTube Video ID returned by YouTube Data API v3.
* **`youtubeUrl`** (String, Optional): Public YouTube watch URL (`https://www.youtube.com/watch?v=...`).
* **`youtubeStudioUrl`** (String, Optional): Direct link to YouTube Studio video editor (`https://studio.youtube.com/video/.../edit`).
* **`youtubeUploadedAt`** (DateTime, Optional): Timestamp of successful YouTube upload.
* **`youtubeErrorMessage`** (String, Optional): Error details if YouTube upload fails.
* **`scriptGenSec`, `partsSplittingSec`, `ttsRewriteSec`, `partsCreationSec`** (Float, Optional): Phase execution benchmarks.
* **`totalAudioGenSec`, `totalVideoGenSec`, `upscaleGenSec`, `subtitlesGenSec`** (Float, Optional): Aggregate audio, video synthesis, 1440p upscaling, and subtitle generation metrics.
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
* **`assetType`** (Enum `AssetType`: `IMAGE`, `VIDEO`, `TALKING_HEAD`, `REMOTION`): Media asset type.
* **`prompt`** (String, Optional): Structured visual planning prompt.
* **`generationPromptText`** (String, Optional): Final expanded prompt sent to AI generation engines.
* **`path`** (String, Optional): File path to generated asset (`img_00X.png` / `vid_00X_X.mp4`).
* **`status`** (Enum `PartAssetStatus`): Generation status (`PENDING`, `GENERATING`, `COMPLETED`, `FAILED`).
* **`desiredDuration`** (Float, Optional): Target duration in seconds for video clips.
* **`promptGenSec`** (Float, Optional): Latency of prompt expansion in seconds.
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
* **`judgeGenSec`** (Float, Optional): Latency of LLM judge evaluation in seconds.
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
* **`youtubeStatus`** (Enum `UploadStatus`): YouTube Shorts upload lifecycle status (`NOT_UPLOADED`, `SCHEDULED`, `UPLOADING`, `DRAFT`, `PUBLISHED`, `FAILED`).
* **`youtubeVideoId`** (String, Optional): YouTube Video ID returned by YouTube Data API v3.
* **`youtubeUrl`** (String, Optional): Direct YouTube Shorts URL (`https://www.youtube.com/shorts/...`).
* **`youtubeUploadedAt`** (DateTime, Optional): Timestamp of successful YouTube Shorts upload.
* **`youtubeErrorMessage`** (String, Optional): Error diagnostics if YouTube Shorts upload fails.
* **`instagramStatus`** (Enum `UploadStatus`): Instagram Reels upload lifecycle status (`NOT_UPLOADED`, `SCHEDULED`, `UPLOADING`, `DRAFT`, `PUBLISHED`, `FAILED`).
* **`instagramMediaId`** (String, Optional): Meta Graph media ID.
* **`instagramUrl`** (String, Optional): Public Instagram Reel permalink (`https://www.instagram.com/reel/.../`).
* **`instagramUploadedAt`** (DateTime, Optional): Timestamp of successful Instagram Reel publishing.
* **`instagramErrorMessage`** (String, Optional): Error diagnostics if Instagram publishing fails.
* **`duration`** (Float, Optional): Clip duration in seconds.
* **`renderSec`** (Float, Optional): Time taken by FFmpeg to carve and concatenate segments.
* **`subtitlesSec`** (Float, Optional): Time taken to burn vertical subtitles.
* **`retryCount`** (Int): Attempt counter.
* **`errorMessage`** (String, Optional): Failure diagnostics.
* **`createdAt` / `updatedAt`** (DateTime): Timestamps.

### 10. `PersonaSocialAccount` Table (`PersonaSocialAccounts`)
Stores OAuth2 linked credentials and social accounts for a Persona, scoped to a team.
* **`id`** (Int, PK): Unique identifier.
* **`teamId`** (Int, FK): Multi-tenant reference to owning [Team](file:///e:/Video%20creation/.ai/architecture.md#2-team-table-teams).
* **`personaId`** (Int, FK): Foreign key to parent [Persona](file:///e:/Video%20creation/.ai/architecture.md#3-persona-table-personas).
* **`platform`** (Enum `SocialPlatform`: `YOUTUBE`, `INSTAGRAM`): Target platform.
* **`accountId`** (String): External platform account ID (YouTube channel ID or Instagram Business account ID).
* **`accountName`** (String): Display name of the channel or page.
* **`username`** (String, Optional): Channel custom URL or Instagram handle.
* **`profilePictureUrl`** (String, Optional): Avatar thumbnail URL.
* **`accessToken`** (String): OAuth access token (or long-lived 60-day Instagram token).
* **`refreshToken`** (String, Optional): OAuth refresh token for unattended token renewals.
* **`tokenExpiresAt`** (DateTime, Optional): Expiration timestamp for the current access token.
* **`lastRefreshedAt`** (DateTime, Optional): Timestamp of the last token refresh operation.
* **`isConnected`** (Boolean): Connection status flag (default `true`).
* **`createdAt` / `updatedAt`** (DateTime): Timestamps.

### 11. `Automation` Table (`Automations`)
Defines recurring social publishing schedules per persona, platform, and content format, scoped to a team.
* **`id`** (Int, PK): Unique identifier.
* **`teamId`** (Int, FK): Multi-tenant reference to owning [Team](file:///e:/Video%20creation/.ai/architecture.md#2-team-table-teams).
* **`personaId`** (Int, FK): Foreign key to parent [Persona](file:///e:/Video%20creation/.ai/architecture.md#3-persona-table-personas).
* **`platform`** (Enum `SocialPlatform`: `YOUTUBE`, `INSTAGRAM`): Target social platform.
* **`target`** (Enum `AutomationTarget`: `PROJECT`, `SHORTS_CLIP`): Format target (Long-form 1440p project vs 9:16 vertical shorts clip).
* **`uploadType`** (Enum `UploadType`: `DRAFT`, `PUBLISH`): Upload privacy/mode (YouTube Studio Draft vs Public post).
* **`frequency`** (Enum `ScheduleFrequency`: `HOURLY`, `DAILY`, `WEEKLY`): Schedule cadence.
* **`timeRangeStart`** (String): Preferred posting time window start (`"HH:mm"`, 24-hour format).
* **`timeRangeEnd`** (String): Preferred posting time window end (`"HH:mm"`, 24-hour format).
* **`cooldownHours`** (Int): Minimum elapsed hours required since the last upload for this persona + platform + format before posting again (default `24`).
* **`scheduledPostAt`** (DateTime, Optional): Randomly computed execution time within the `[timeRangeStart, timeRangeEnd]` window for the current cycle.
* **`lastRunAt`** (DateTime, Optional): Timestamp when the automation worker last executed this rule.
* **`lastSuccessAt`** (DateTime, Optional): Timestamp when the automation last successfully uploaded a post.
* **`lastRunStatus`** (Enum `UploadStatus`, Optional): Status of the most recent execution attempt.
* **`lastRunError`** (String, Optional): Error details if the last run failed.
* **`isEnabled`** (Boolean): Active toggle (default `true`).
* **`createdAt` / `updatedAt`** (DateTime): Timestamps.

---

## REST API & Multi-Tenancy Architecture

All endpoints (except public auth and Swagger documentation) are protected by the `authenticateJwt` middleware. Requests must provide a Bearer JWT token in the `Authorization` header (`Authorization: Bearer <token>`).

### Security & Authentication Flow
1. **Sign-up (`POST /api/auth/signup`)**: Validates input via Zod schema (`email`, `password`, `name`, `phoneNumber`). Hashes password with bcrypt + `PASSWORD_PEPPER`. Creates User and automatically provisions a personal Team (`adminUserId` set to new User ID). Emits a one-time verification token (JWT) logged to console.
2. **Email Verification (`GET|POST /api/auth/verify`)**: Validates token and flips `isVerified: true`.
3. **Login (`POST /api/auth/login`)**: Verifies credentials, confirms `isVerified: true` and `isEnabled: true`, and issues a 30-day JWT signed with `JWT_SECRET`.
4. **Current Profile (`GET /api/auth/me`)**: Returns user profile and associated team details.

### Team Tenancy & Access Enforcement (`requireTeamAccess`)
Every API endpoint other than the user APIs (`/api/auth/*` and `/api/users/*`) strictly requires a valid `teamId`.
* **Resolution Order**: The middleware inspects `req.body.teamId`, `req.query.teamId`, and `req.headers["x-team-id"]`.
* **Validation**:
  * Missing or malformed `teamId` returns `400 Bad Request` with `StandardErrorResponse`.
  * If the authenticated user does not belong to the resolved `teamId`, the request is immediately rejected with `403 Forbidden`.
* **Resource Isolation**: All service methods and repository queries for `Persona`, `VideoProject`, `VideoPart`, `VideoPartAsset`, `ShortsProject`, and `ShortsClip` explicitly filter by `teamId` to eliminate cross-tenant data leakage.

### Standardized Error Handling Architecture
All API endpoints, middlewares, and route handlers adhere to a unified error envelope defined by `StandardErrorResponse` (`src/utils/errors.ts`):
```json
{
  "error": "BAD_REQUEST",
  "message": "Target resource does not belong to specified team",
  "statusCode": 400,
  "details": []
}
```
* **`sendApiError(res, statusCode, message, options?)`**: Standard utility for dispatching uniform error responses. Automatically populates standard error names (e.g., `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `RATE_LIMIT_EXCEEDED`, `INTERNAL_SERVER_ERROR`).
* **`ApiError`**: Operational exception class extending `Error` with `statusCode`, error code, and optional `details`.
* **`globalErrorHandler`** (`src/middlewares/errorHandler.middleware.ts`): Terminal Express error middleware catching unhandled exceptions, Zod validation failures, and operational errors, converting them into `StandardErrorResponse`.
* **`notFoundHandler`**: Catches unmapped routes and returns standardized 404 errors.

### Configurable In-Memory Rate Limiting
Sensitive authentication routes and public endpoints are guarded by `createRateLimiter` (`src/middlewares/rateLimiter.middleware.ts`):
* **Storage Engine**: `MemoryRateLimitStore` with background garbage collection (`setInterval`) to purge expired windows.
* **Tracking Strategies**:
  * `ip`: Tracks client IP (accounting for proxies via `x-forwarded-for`). Used on unauthenticated endpoints.
  * `userId`: Tracks authenticated `req.user.id`. Used on protected routes.
  * `userOrIp`: Prefers `req.user.id` when authenticated, falling back to client IP.
* **Response Headers**:
  * `X-RateLimit-Limit`: Maximum requests allowed within the window.
  * `X-RateLimit-Remaining`: Remaining request quota.
  * `X-RateLimit-Reset`: Unix timestamp when the current quota window resets.
  * `Retry-After`: Cooldown duration in seconds when rate limit is exceeded (HTTP `429 Too Many Requests`).
* **Active Endpoint Policies**:
  * `POST /api/auth/login`: 5 requests per 15-minute window (`strategy: "ip"`).
  * `POST /api/auth/signup`: 10 requests per 1-hour window (`strategy: "ip"`).
  * `GET/POST /api/auth/verify`: 10 requests per 15-minute window (`strategy: "ip"`).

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

| Method | Endpoint | Auth | Scope / Headers | Description |
|---|---|---|---|---|
| `GET` | `/health` | Public | None | REST API Server health check probe |
| `GET` | `/docs` / `/api/docs` | Public | None | Interactive Swagger OpenAPI 3.0 Documentation UI |
| `GET` | `/api/docs.json` | Public | None | Raw OpenAPI 3.0 JSON specification |
| `POST` | `/api/auth/signup` | Public | Rate-limited (10/hr) | Register new user + auto-provision default team |
| `GET/POST`| `/api/auth/verify` | Public | Rate-limited (10/15m) | Verify user email with JWT verification token |
| `POST` | `/api/auth/login` | Public | Rate-limited (5/15m) | Login with email + password, receive 30-day JWT |
| `GET` | `/api/auth/me` | JWT | None | Get current authenticated user and team info |
| `GET` | `/api/users` | JWT | None | List users in current team (paginated) |
| `GET` | `/api/users/:id` | JWT | None | Get user details by ID (team-scoped) |
| `PATCH`| `/api/users/:id/status`| JWT | None | Enable or disable user account |
| `GET` | `/api/teams/current` | JWT | None | Get current team details and member list |
| `POST` | `/api/teams/members` | JWT | None | Add/assign existing user to current team |
| `POST` | `/api/personas` | JWT | `teamId` (body/header) | Create creator persona (scoped to team) |
| `GET` | `/api/personas` | JWT | `teamId` (query/header) | List creator personas (paginated, scoped to team) |
| `GET` | `/api/personas/:id` | JWT | `teamId` (query/header) | Get creator persona by ID (scoped to team) |
| `PATCH`| `/api/personas/:id` | JWT | `teamId` (body/header) | Update creator persona fields (scoped to team) |
| `DELETE`| `/api/personas/:id` | JWT | `teamId` (query/header) | Delete creator persona (scoped to team) |
| `POST` | `/api/projects` | JWT | `teamId` (body/header) | Create video generation project (scoped to team) |
| `GET` | `/api/projects` | JWT | `teamId` (query/header) | List video projects (paginated, scoped to team) |
| `GET` | `/api/projects/:id` | JWT | `teamId` (query/header) | Get full project details and parts (scoped to team) |
| `PATCH`| `/api/projects/:id` | JWT | `teamId` (body/header) | Update project publishing link or metadata |
| `DELETE`| `/api/projects/:id` | JWT | `teamId` (query/header) | Delete video project and associated records |
| `GET` | `/api/video-parts` | JWT | `teamId`, `videoProjectId` (query) | List video parts (paginated, scoped to team & project) |
| `GET` | `/api/video-parts/:id` | JWT | `teamId` (query/header) | Get video part details by ID (scoped to team) |
| `GET` | `/api/video-part-assets` | JWT | `teamId`, `videoProjectId` (query) | List video part assets (paginated, scoped to team & project) |
| `GET` | `/api/video-part-assets/:id`| JWT | `teamId` (query/header) | Get video part asset details by ID (scoped to team) |
| `GET` | `/api/script-iteration-logs`| JWT | `teamId`, `videoProjectId` (query) | List script iteration logs (paginated, scoped to team & project) |
| `GET` | `/api/script-iteration-logs/:id`| JWT | `teamId` (query/header) | Get script iteration log details by ID (scoped to team) |
| `POST` | `/api/shorts-projects`| JWT | `teamId` (body/header) | Initialize vertical short conversion (scoped to team) |
| `GET` | `/api/shorts-projects`| JWT | `teamId` (query/header) | List shorts conversion projects (paginated, scoped to team) |
| `GET` | `/api/shorts-projects/:id`| JWT | `teamId` (query/header) | Get shorts project details and clips |
| `DELETE`| `/api/shorts-projects/:id`| JWT | `teamId` (query/header) | Delete shorts conversion project and generated clips |
| `GET` | `/api/shorts-clips` | JWT | `teamId`, `videoProjectId` (query) | List shorts clips (paginated, scoped to team & project) |
| `GET` | `/api/shorts-clips/:id` | JWT | `teamId` (query/header) | Get specific shorts clip details |
| `PATCH`| `/api/shorts-clips/:id` | JWT | `teamId` (body/header) | Update shorts clip metadata or social fields |
| `GET` | `/api/auth/youtube/url` | JWT | `teamId`, `personaId` (query) | Generate YouTube OAuth2 authorization consent URL |
| `GET` | `/api/auth/youtube/callback` | Public | OAuth `code` & `state` | Handle YouTube OAuth2 redirect callback and store tokens |
| `GET` | `/api/auth/instagram/url` | JWT | `teamId`, `personaId` (query) | Generate Meta Graph OAuth authorization consent URL |
| `GET` | `/api/auth/instagram/callback` | Public | OAuth `code` & `state` | Handle Meta Graph OAuth callback, exchange 60-day token, and store |
| `GET` | `/api/personas/:id/social-accounts` | JWT | `teamId` (query/header) | List connected social accounts for a persona (sanitized) |
| `DELETE`| `/api/personas/:personaId/social-accounts/:platform` | JWT | `teamId` (query/header) | Disconnect social platform account from persona |
| `POST` | `/api/automations` | JWT | `teamId` (body/header) | Create new social posting automation rule |
| `GET` | `/api/automations` | JWT | `teamId` (query/header) | List automations (paginated, filter by `personaId`, `platform`, `target`) |
| `GET` | `/api/automations/:id` | JWT | `teamId` (query/header) | Get automation rule details by ID |
| `PATCH`| `/api/automations/:id` | JWT | `teamId` (body/header) | Update automation rule or toggle enabled state |
| `DELETE`| `/api/automations/:id` | JWT | `teamId` (query/header) | Delete automation rule |
| `POST` | `/api/automations/:id/trigger` | JWT | `teamId` (body/header) | Manually trigger execution of an automation immediately |

> [!NOTE]
> The Background Worker Server exposes its own dedicated health telemetry probe at `GET http://localhost:6002/health` (configurable via `WORKER_PORT` and `ENABLE_WORKER_HEALTH_SERVER`), reporting overall worker uptime, active `gpuPhase`, and execution states of `workerDaemon`, `shortsClipWorker`, and `automationWorker`.

---

## Single-GPU Architecture & Resource Isolation

To optimize GPU hardware utilization and avoid out-of-memory crashes:
1. **Isolated Phases**: Models (LLM, TTS, ImageGen, VideoGen MiniMax H3, FlashHead, AI 1440p Upscaling) are dynamically loaded and unloaded in strictly sequential phases by `GpuCoordinator`.
2. **Container Lifecycle**: Docker containers (`fish-speech-s2pro`, `comfyui_minimax_h3_api`, `comfyui_flashhead_api`, `video_upscaler_api`) are started and stopped on demand, verified via recursive 10-second health checks. Phase 6 video super-resolution runs in the isolated `video_upscaler_api` container with `/app/storage`, `/app/scripts`, and `/app/models` mounts.
3. **Atomic Resilience**: Task execution updates DB status per item, enabling seamless background recovery if an AI service fails or is interrupted.

For complete execution logic, refer to [Pipeline Execution & Single-GPU Workflow](file:///e:/Video%20creation/.ai/pipeline-execution.md).

---

## Content-Aware Smart Reframing & 9:16 Video Carving Architecture

Rather than blindly center-cropping 16:9 widescreen footage into 9:16 vertical video, the pipeline incorporates an intelligent CPU-based vision analysis engine (`scripts/smart_reframe.py`) executed during the shorts carving phase by `ShortsClipWorker`:

1. **Lightweight CPU ONNX Models**:
   - **Face Detection (`YuNet`)**: `storage/models/reframe/face_detection_yunet_2023mar.onnx` detects presenter faces with 0.40 confidence threshold, tracking head positions across shot boundaries.
   - **Text & Slide Detection (`PaddleOCR PP-OCRv3`)**: `storage/models/reframe/text_detection_en_ppocrv3_2023may.onnx` identifies wide presentation slides, diagrams, and code snippets.
2. **15% Bounding Box Padding**:
   - Applies 15% margin around the upper-body and head crop to provide natural breathing room and prevent claustrophobic crops. Offsets are strictly clamped within $[0, video\_w - crop\_w]$.
3. **2% Deadband Stabilization**:
   - Suppresses micro-jitter when the subject is relatively stationary within a 2% width window, delivering stable, broadcast-grade framing.
4. **Adaptive Framing Layout Modes**:
   - **`CROP`**: Subject-centered dynamic tracking following the speaker with smooth panning across shot cuts.
   - **`DOUBLE_SPLIT`**: True two-up split screen triggered when BOTH a presenter AND slide/diagram content appear on opposite sides. The vertical canvas is divided into two distinct 1080x960 zones without duplicating the speaker (top = presenter with 15% head padding, bottom = external slide with dimmed blur backing).
   - **`BLUR_STACK`**: Blurred background stack triggered when wide diagrams/slides (>35% width over multiple lines) appear without a presenter.
   - **Center-Crop Fallback**: Automatic fallback to 9:16 Lanczos center-crop if ONNX vision analysis fails or models are absent.
5. **Shot Boundary Cut Detection**:
   - Detects scene cuts (luminance delta > 0.26 or face position displacement > 18% width) to reset framing instantly without jarring whip-pans.

For full technical specifications and filter graph recipes, refer to [Shorts Pipeline Specification](file:///e:/Video%20creation/.ai/shorts-pipeline.md).