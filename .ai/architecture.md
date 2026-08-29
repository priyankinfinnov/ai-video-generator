# Architecture & Directory Map

## Directory Responsibilities

The codebase follows a modular structure separated by concern:
*   **`src/config/`**: Manages environment variables validation and database/external clients initialization.
*   **`src/controllers/`**: Express route handlers, validating inputs and invoking services.
*   **`src/routes/`**: Express route definitions.
*   **`src/services/`**: Core business logic (script generation, splitting, Whisper transcription, local AI model clients).
*   **`src/cron/`**: Background worker daemon (`worker.ts`), single-GPU resource manager (`gpuCoordinator.ts`), and cron lifecycle documentation (`crons.md`).
*   **`scripts/performance/`**: Hardware performance telemetry scripts & log correlation analysis suite (`monitor_performance.ps1`, `analyze_performance.ts`, `PERFORMANCE_MONITORING.md`).
*   **`prisma/`**: Database configuration and schema definitions (`schema.prisma`).
*   **`storage/`**: Local filesystem storage containing generated assets, persona presets, and final exports.
*   **`comfyui-minimax-h3/setup-minimax-h3.md`**: Guide and setup steps for local ComfyUI MiniMax H3 video generation.
*   **`comfyui-minimax-h3/patch_turbo.py`**: Node patch script for ComfyUI MiniMax H3 audio-conditioned video generation.
*   **`comfyui-minimax-h3/workflows/`**: ComfyUI API workflows including Text-to-Video (`fin-api-in-t-minimax_h3_t2v-gguf.json`) and Audio-Conditioned Ref2Video (`fin-api-turbo-cache-in-ti-minimax_h3_ref2va-w4aB.json`).
*   **`comfyui-ltx/setup-ltx.md`**: Guide and setup steps for local ComfyUI video generation.
*   **`comfyui-ltx/workflows/comfy_ltx2.3_workflow.json`**: ComfyUI LTX-Video 2.3 workflow configuration file.

## Data Flow

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Router as Express API
    participant DB as PostgreSQL
    participant Worker as Worker Daemon
    participant GPU as GPU Coordinator
    participant LocalAI as Local AI Servers (Lemonade/Omniroute, Fish Speech & Whisper)

    User->>Router: POST /api/projects (rawInputText or pre-supplied generatedScript, optional roughLengthInMins)
    Router->>DB: Validate Persona & Create Project (status: PENDING, wordCount, rawInputText optional)
    Router-->>User: Return Created Project (status: PENDING)

    loop Worker Daemon Single-GPU Phased Cycle
        Note over Worker,GPU: Phase 1: LLM Tasks (Script generation, Chapter Splitting, Video Planning & Asset Prompt generation)
        Worker->>DB: Check for PENDING VideoProjects, VIDEO_PLANNING_PENDING projects, or VideoPartAssets lacking prompt
        alt PENDING Project Found
            Worker->>GPU: ensurePhaseEnvironment('LLM')
            GPU->>LocalAI: Stop Fish Speech Docker, unload non-LLM models if LLM_PROVIDER=lemonade & load LLM model (poll 10s)
            Worker->>DB: Update status to SCRIPT_GENERATION_IN_PROGRESS
            opt If generatedScript not pre-supplied
                Worker->>LocalAI: LLM: Generate script using persona writing DNA & script prompt guidelines
                LocalAI-->>Worker: Return Script
            end
            Worker->>LocalAI: LLM: Split script into ~20-25 word complete statements (splitScriptIntoChapters)
            LocalAI-->>Worker: Return Split Chapters Array
            Worker->>LocalAI: LLM: Rewrite entire script for TTS in 1 request (Fish Speech S2 Pro tags)
            LocalAI-->>Worker: Return Full TTS Script
            Worker->>Worker: Align TTS script with chapters via word matching (alignTtsToChapters)
            Worker->>DB: Save split chapter parts (partText & ttsText) to VideoPart table (chapterPrompt: null, audioStatus: PENDING)
            Worker->>DB: Update Project status to PARTS_CREATION_COMPLETED
        else VIDEO_PLANNING_PENDING Project Found
            Worker->>GPU: ensurePhaseEnvironment('LLM')
            Worker->>DB: Update status to VIDEO_PLANNING_IN_PROGRESS
            Worker->>LocalAI: LLM: Generate video chapters in batches (generateVideoChapters) using persona visual DNA, video prompt guidelines & TTS audio timing bounds
            LocalAI-->>Worker: Return Chapter JSON Array Batches
            Worker->>DB: Save chapter prompts & create VideoPartAsset (assetType: VIDEO/IMAGE, prompt: chapter JSON)
            Worker->>DB: Update Project status to VIDEO_PLANNING_COMPLETED -> ASSET_GENERATION_IN_PROGRESS
        else Missing Asset Prompt Found
            Worker->>GPU: ensurePhaseEnvironment('LLM')
            Worker->>LocalAI: LLM: Generate 16:9 cinematic prompt from partText
            LocalAI-->>Worker: Return prompt
            Worker->>DB: Update VideoPartAsset with generated prompt
        end

        Note over Worker,GPU: Phase 2: TTS Tasks (Runs only when ALL LLM tasks complete)
        Worker->>DB: Poll for 1 VideoPart with audioStatus PENDING/FAILED
        alt Audio Task Found
            Worker->>GPU: ensurePhaseEnvironment('TTS')
            GPU->>LocalAI: Unload Lemonade models & start Fish Speech Docker (--compile enabled, poll 10s health check)
            Worker->>DB: Update audioStatus to GENERATING
            Worker->>LocalAI: Call TTS API (Fish Speech S2 Pro) with ttsText & persona referenceAudioPath
            LocalAI-->>Worker: Return audio file
            Worker->>LocalAI: Whisper Transcribe audio file for word-level timestamps & exact audio duration
            LocalAI-->>Worker: Return wordTimestamps JSON (formatted via formatWordTimestamps) & audioDuration
            Worker->>Worker: Save audio file (aud_00X.mp3), record audioGenSec, audioDuration & wordTimestamps
            Worker->>DB: Set audioStatus COMPLETED
            opt All Audio Parts Completed for Project
                Worker->>DB: Update Project status to VIDEO_PLANNING_PENDING
            end
        end

        Note over Worker,GPU: Phase 3: ImageGen Tasks (Runs only when ALL LLM & TTS tasks complete)
        Worker->>DB: Poll for 1 VideoPartAsset with status PENDING/FAILED and assetType = IMAGE
        alt Image Asset Task Found
            Worker->>GPU: ensurePhaseEnvironment('IMAGEGEN')
            GPU->>LocalAI: Stop Fish Speech & ComfyUI Docker, unload non-ImageGen models & load ImageGen model (poll 10s)
            Worker->>DB: Update VideoPartAsset status to GENERATING
            Worker->>LocalAI: Call ImageGen API with prompt (16:9 ratio) & reference images
            LocalAI-->>Worker: Return image file
            Worker->>Worker: Save image file (img_00X.png), record genSec & generationPromptText
            Worker->>DB: Set VideoPartAsset status COMPLETED
        end

        Note over Worker,GPU: Phase 4: VideoGen Tasks (Runs only when ALL LLM, TTS & ImageGen tasks complete)
        Worker->>DB: Poll for 1 VideoPartAsset with status PENDING/FAILED and assetType = VIDEO
        alt Video Asset Task Found
            Worker->>GPU: ensurePhaseEnvironment('VIDEOGEN')
            GPU->>LocalAI: Stop Fish Speech Docker, unload Lemonade models & start ComfyUI Docker (poll 10s health check)
            Worker->>DB: Update VideoPartAsset status to GENERATING
            Worker->>LocalAI: Call ComfyUI API (MiniMax H3) passing prompt & generated voiceover audio (aud_00X.mp3)
            LocalAI-->>Worker: Return video file
            Worker->>Worker: Save video file (vid_00X_X.mp4), record genSec & generationPromptText
            Worker->>DB: Set VideoPartAsset status COMPLETED
        end

        alt Project Completed
            Worker->>DB: Check if all parts audio & assets for Project are COMPLETED
            DB-->>Worker: Yes, all completed
            Worker->>DB: Calculate totalAudioGenSec & totalVideoGenSec, update Project status to COMPLETED and set exportDirectory
        end
    end
```

## Database Schema & Tables

Below is the Prisma-compatible database schema design for Postgres.

```mermaid
erDiagram
    Persona ||--o{ VideoProject : "creates"
    Persona ||--o{ VideoPart : "owns"
    VideoProject ||--|{ VideoPart : "has"
    VideoProject ||--|{ VideoPartAsset : "has"
    VideoPart ||--|{ VideoPartAsset : "has"

    Persona {
        Int id PK
        String name
        String[] topics
        String[] referenceImages
        String referenceAudioPath
        String writingDnaPath
        String visualDnaPath
        String scriptPromptPath
        String videoPromptPath
        DateTime createdAt
        DateTime updatedAt
    }

    VideoProject {
        Int id PK
        Int personaId FK
        String rawInputText "optional"
        Float roughLengthInMins
        String generatedScript "optional"
        Int wordCount
        ProjectType type "default: FULL_AI_GENERATED_VIDEO"
        ProjectLanguage language "default: ENGLISH"
        String status
        Float scriptGenSec
        Float partsSplittingSec
        Float ttsRewriteSec
        Float partsCreationSec
        Float totalAudioGenSec
        Float totalVideoGenSec
        String exportDirectory
        DateTime createdAt
        DateTime updatedAt
    }

    VideoPart {
        Int id PK
        Int projectId FK
        Int personaId FK
        Int sequenceNumber
        String partText
        String ttsText
        String audioPath
        String audioStatus
        Float audioGenSec
        Float audioDuration
        String wordTimestamps
        Int retryCount
        DateTime createdAt
        DateTime updatedAt
    }

    VideoPartAsset {
        Int id PK
        Int projectId FK
        Int videoPartId FK
        String assetType
        String prompt
        String generationPromptText
        String path
        String status
        Float desiredDuration
        Float genSec
        Int retryCount
        DateTime createdAt
        DateTime updatedAt
    }
```

### 1. `Persona` Table
Stores details of the content creator personas.
- **`id`** (Int, Primary Key, Auto-increment): Unique identifier.
- **`name`** (String): Name of the persona.
- **`topics`** (String[] / JSON): List of topics or niches the persona writes about.
- **`referenceImages`** (String[] / JSON): Local file paths or URLs to reference images used to maintain visual consistency.
- **`referenceAudioPath`** (String, Optional): Local file path to the reference audio file used for persona voice cloning in TTS synthesis.
- **`writingDnaPath`** (String, Optional): Local file path / URL to the persona writing DNA file.
- **`visualDnaPath`** (String, Optional): Local file path / URL to the persona visual DNA file.
- **`scriptPromptPath`** (String, Optional): Local file path / URL to the persona script prompt file.
- **`videoPromptPath`** (String, Optional): Local file path / URL to the persona video prompt file.
- **`createdAt`** (DateTime): Timestamp of creation.
- **`updatedAt`** (DateTime): Timestamp of the last update.

### 2. `VideoProject` Table
Tracks the high-level video generation tasks.
- **`id`** (Int, Primary Key, Auto-increment): Unique identifier.
- **`personaId`** (Int, Foreign Key): Reference to the active [Persona](file:///e:/Video%20creation/.ai/architecture.md#1-persona-table).
- **`rawInputText`** (String): The original topic, ideas, or script prompt provided by the user.
- **`roughLengthInMins`** (Float, Optional): Target video duration in minutes requested by the user.
- **`generatedScript`** (String, Optional): The complete, refined script generated by the LLM.
- **`wordCount`** (Int, Optional): Total target word count calculated for the script based on duration.
- **`status`** (Enum / String): Represents the current step in the pipeline.
  - `PENDING`
  - `SCRIPT_GENERATION_IN_PROGRESS`
  - `SCRIPT_GENERATION_COMPLETED`
  - `PARTS_SPLITTING_IN_PROGRESS`
  - `PARTS_SPLITTING_COMPLETED`
  - `TTS_SCRIPT_REWRITING_IN_PROGRESS`
  - `TTS_SCRIPT_REWRITING_COMPLETED`
  - `PARTS_CREATION_IN_PROGRESS`
  - `PARTS_CREATION_COMPLETED`
  - `VIDEO_PLANNING_PENDING`
  - `VIDEO_PLANNING_IN_PROGRESS`
  - `VIDEO_PLANNING_COMPLETED`
  - `ASSET_GENERATION_IN_PROGRESS`
  - `COMPLETED`
  - `FAILED`
- **`scriptGenSec`** (Float, Optional): Time in seconds for script generation.
- **`partsSplittingSec`** (Float, Optional): Time in seconds for chapter splitting.
- **`ttsRewriteSec`** (Float, Optional): Time in seconds for TTS script rewriting.
- **`partsCreationSec`** (Float, Optional): Time in seconds for initial parts database creation.
- **`totalAudioGenSec`** (Float, Optional): Aggregate time in seconds across all TTS audio generation tasks.
- **`totalVideoGenSec`** (Float, Optional): Aggregate time in seconds across all visual asset generation tasks.
- **`exportDirectory`** (String, Optional): Local file system path where the completed audio and image assets are saved.
- **`createdAt`** (DateTime): Timestamp of project creation.
- **`updatedAt`** (DateTime): Timestamp of the last status update.

### 3. `VideoPart` Table
Represents each split section/sentence of the script with its corresponding audio asset and associated multi-asset references (`assets`).
- **`id`** (Int, Primary Key, Auto-increment): Unique identifier.
- **`projectId`** (Int, Foreign Key): Reference to the parent [VideoProject](file:///e:/Video%20creation/.ai/architecture.md#2-videoproject-table).
- **`personaId`** (Int, Foreign Key): Reference to the [Persona](file:///e:/Video%20creation/.ai/architecture.md#1-persona-table) (copied from project for direct querying/consistency).
- **`sequenceNumber`** (Int): Order of the part in the video (e.g., 1, 2, 3) for numbered sequencing.
- **`partText`** (String): The specific subsection or sentence of the script.
- **`ttsText`** (String, Optional): LLM-refined text optimized for speech synthesis with Fish Speech S2 Pro inline tags, generated via a single LLM request (`rewriteTextForTts`) and aligned with chapter script lines (`alignTtsToChapters`).
- **`audioPath`** (String, Optional): Local file path to the generated audio file.
- **`audioStatus`** (Enum / String): Status of the audio generation for this part (`PENDING`, `GENERATING`, `COMPLETED`, `FAILED`).
- **`audioGenSec`** (Float, Optional): Duration in seconds it took to generate the audio asset.
- **`audioDuration`** (Float, Optional): Length of the generated audio track in seconds.
- **`wordTimestamps`** (String / JSON, Optional): JSON payload containing word-level timestamps extracted via Whisper transcription, formatted into word-by-word timestamp intervals via `formatWordTimestamps` for downstream video planning prompts.
- **`retryCount`** (Int, Default 0): Number of attempts made to generate audio for this part.
- **`createdAt`** (DateTime): Timestamp of part creation.
- **`updatedAt`** (DateTime): Timestamp of the last update.

### 4. `VideoPartAsset` Table (`VideoPartAssets`)
Represents visual/media assets attached to a `VideoPart`.
- **`id`** (Int, Primary Key, Auto-increment): Unique identifier.
- **`projectId`** (Int, Foreign Key): Direct reference to the parent `VideoProject`.
- **`videoPartId`** (Int, Foreign Key): Reference to the parent `VideoPart`.
- **`assetType`** (Enum / String): Type of asset (`IMAGE`, `VIDEO`).
- **`prompt`** (String, Optional): LLM-generated visual prompt (or JSON video animation prompt for `VIDEO` assetType) for generating the asset.
- **`generationPromptText`** (String, Optional): The final expanded visual prompt text submitted to ImageGen/VideoGen AI models.
- **`path`** (String, Optional): Local file path to the generated asset file.
- **`status`** (Enum / String): Asset status (`PENDING`, `GENERATING`, `COMPLETED`, `FAILED`).
- **`desiredDuration`** (Float, Optional): Target duration in seconds for video asset generation.
- **`genSec`** (Float, Optional): Time in seconds taken to generate the asset.
- **`retryCount`** (Int, Default 0): Number of retry attempts.
- **`createdAt`** (DateTime): Creation timestamp.
- **`updatedAt`** (DateTime): Last update timestamp.

## Cron Recovery & GPU Coordination Flow

To ensure robustness against model timeouts, API limits, or process crashes on single-GPU setups:
1. **GPU Environment Coordination**: Prior to processing task workloads, `WorkerDaemon` calls `gpuCoordinator.ensurePhaseEnvironment(phase)` to dynamically allocate GPU VRAM:
   - **LLM Phase**: Stops `fish-speech-s2pro` and `comfyui-minimax-h3` Docker containers. If `LLM_PROVIDER` is `'lemonade'`, unloads non-LLM models on Lemonade Server and loads `LLM_MODEL` (defaulting to `Qwen3.6-27B-MTP-GGUF-UD-Q5_K_XL`) with 10-second recursive verification polling (`/v1/health` and `/api/v1/health` verifying `all_models_loaded`, `loaded_models`, or `model_loaded`); if using external/omniroute LLM providers (`LLM_PROVIDER != 'lemonade'`), skips Lemonade model load/unload calls.
   - **TTS Phase**: Stops `comfyui-minimax-h3` Docker container, unloads all Lemonade models, starts `fish-speech-s2pro` Docker container, and polls HTTP health every 10 seconds until ready.
   - **ImageGen Phase**: Stops `fish-speech-s2pro` and `comfyui-minimax-h3` Docker containers, unloads non-ImageGen models on Lemonade Server, and loads `IMAGEGEN_MODEL` with 10-second recursive verification.
   - **VideoGen Phase**: Stops `fish-speech-s2pro` Docker container, unloads all Lemonade models, starts `comfyui-minimax-h3` Docker container, and polls HTTP health every 10 seconds until ready.
2. **Phased Single-GPU Polling**: Tasks are strictly processed phase-by-phase across the database:
   - **Phase 1 (LLM)**: Script generation (`PENDING` projects) incorporating persona writing DNA and script prompt guidelines, script chapter splitting (`splitScriptIntoChapters`), batched video asset planning (`planVideoAssetsForProject` / `generateVideoChapters`) for `VIDEO_PLANNING_PENDING` projects incorporating audio timing bounds, and `prompt` generation for `VideoPartAsset` entries lacking prompt.
   - **Phase 2 (TTS)**: Audio synthesis for all pending audio parts (`aud_00X.mp3`) using persona reference audio (`Persona.referenceAudioPath`) when available for voice cloning. Transcribes completed audio via Whisper (`WhisperTranscriber`) to store exact `wordTimestamps` (formatted into word-by-word intervals via `formatWordTimestamps`) and `audioDuration`. Upon completing all audio parts for a project, updates project status to `VIDEO_PLANNING_PENDING`.
   - **Phase 3 (ImageGen)**: Image synthesis for all pending image assets (`img_00X.png`) in `VideoPartAsset` with 16:9 YouTube widescreen format (`IMAGEGEN_SIZE`, `IMAGEGEN_ASPECT_RATIO`, `IMAGEGEN_QUALITY`), storing expanded `generationPromptText`.
   - **Phase 4 (VideoGen)**: Video synthesis for all pending video assets (`vid_00X_X.mp4`) in `VideoPartAsset` (`assetType = VIDEO`) via ComfyUI MiniMax H3 Text-to-Video API, storing expanded `generationPromptText`.
3. **Immediate Task Recurrence**: When tasks exist in the database (`didWork == true`), the worker loops immediately with `0ms` delay to process tasks back-to-back. When no tasks remain, it sleeps until the next cron interval.
4. **Sequential Processing**: Exactly 1 task is executed per tick to prevent GPU memory contention between LLM, TTS, ImageGen, and VideoGen models.
5. **Atomic Updates & Resiliency**: Once the AI server returns successfully, the file is saved locally, and DB status is updated to `COMPLETED`. If a failure or exit occurs, completed parts and assets remain saved, while failed parts/assets enter retry backoff.
6. **Project Completion**: When all parts audio statuses and all `VideoPartAsset` statuses reach `COMPLETED` for a `VideoProject`, the worker calculates aggregate metrics (`totalAudioGenSec`, `totalVideoGenSec`), updates project status to `COMPLETED`, and sets `exportDirectory`.