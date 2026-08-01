# Architecture & Directory Map

## Directory Responsibilities

The codebase follows a modular structure separated by concern:
*   **`src/config/`**: Manages environment variables validation and database/external clients initialization.
*   **`src/controllers/`**: Express route handlers, validating inputs and invoking services.
*   **`src/routes/`**: Express route definitions.
*   **`src/services/`**: Core business logic (script generation, splitting, local AI model clients).
*   **`src/cron/`**: Background worker polling `PENDING` parts, handling TTS/ImageGen, and managing auto-recovery.
*   **`prisma/`**: Database configuration and schema definitions.
*   **`storage/`**: Local filesystem storage containing generated assets and final exports.

## Data Flow

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Router as Express API
    participant DB as PostgreSQL
    participant Worker as Worker Daemon
    participant LocalAI as Local AI Servers (Lemonade & Fish Speech)

    User->>Router: POST /api/projects (Topic/Outline, optional roughLengthInMins)
    Router->>DB: Validate Persona & Create Project (status: PENDING)
    Router-->>User: Return Created Project (status: PENDING)

    loop Worker Daemon Polling Cycle
        Worker->>DB: Poll for PENDING VideoProjects
        alt Pending Project Found
            Worker->>DB: Update status to SCRIPT_GENERATION_IN_PROGRESS
            Worker->>LocalAI: LLM: Generate, Refine Script & Rewrite with TTS expressiveness tags
            LocalAI-->>Worker: Return Tagged Script
            Worker->>DB: Update Project with generatedScript & status: PARTS_SPLITTING_IN_PROGRESS
            Worker->>Worker: Split script into sentences/parts
            Worker->>DB: Save split parts to VideoPart table (status: PENDING)
            Worker->>DB: Update Project status to PARTS_SPLITTING_COMPLETED
        end

        Worker->>DB: Poll for uncompleted VideoParts (audio/image status: PENDING/FAILED)
        DB-->>Worker: Return batch of parts
        Worker->>DB: Update Part status to GENERATING
        
        Worker->>LocalAI: LLM: Prompt TTS & Image prompt refinement (ttsText & imagePrompt)
        
        Note over Worker,LocalAI: TTS audio generation runs sequentially per part
        Worker->>LocalAI: Call TTS API (Fish Speech S2 Pro) with ttsText
        LocalAI-->>Worker: Return audio stream/file
        Worker->>Worker: Save audio file directly (aud_00X.mp3) & record audioGenSec
        
        Worker->>LocalAI: Call ImageGen API (Lemonade Server) with imagePrompt & reference images
        LocalAI-->>Worker: Return image stream/file
        Worker->>Worker: Save image file directly (img_00X.png) & record imageGenSec
        
        Worker->>DB: Save file paths, ttsText, imagePrompt, audioGenSec, imageGenSec & set status COMPLETED
        
        alt Project Completed
            Worker->>DB: Check if all parts for Project are COMPLETED
            DB-->>Worker: Yes, all parts completed
            Worker->>DB: Update Project status to COMPLETED and set exportDirectory
        end
    end
```

## Database Schema & Tables

Below is the proposed Prisma-compatible database schema design for Postgres.

```mermaid
erDiagram
    Persona ||--o{ VideoProject : "creates"
    Persona ||--o{ VideoPart : "owns"
    VideoProject ||--|{ VideoPart : "has"

    Persona {
        Int id PK
        String name
        String[] topics
        String[] referenceImages
        DateTime createdAt
        DateTime updatedAt
    }

    VideoProject {
        Int id PK
        Int personaId FK
        String rawInputText
        Float roughLengthInMins
        String generatedScript
        String status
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
        String imagePrompt
        String audioPath
        String imagePath
        String audioStatus
        String imageStatus
        Float audioGenSec
        Float imageGenSec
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
- **`createdAt`** (DateTime): Timestamp of creation.
- **`updatedAt`** (DateTime): Timestamp of the last update.

### 2. `VideoProject` Table
Tracks the high-level video generation tasks.
- **`id`** (Int, Primary Key, Auto-increment): Unique identifier.
- **`personaId`** (Int, Foreign Key): Reference to the active [Persona](file:///e:/Video%20creation/.ai/architecture.md#1-persona-table).
- **`rawInputText`** (String): The original topic, ideas, or script prompt provided by the user.
- **`roughLengthInMins`** (Float, Optional): Target video duration in minutes requested by the user.
- **`generatedScript`** (String, Optional): The complete, refined script generated by the LLM.
- **`status`** (Enum / String): Represents the current step in the pipeline.
  - `PENDING`
  - `SCRIPT_GENERATION_IN_PROGRESS`
  - `SCRIPT_GENERATION_COMPLETED`
  - `PARTS_SPLITTING_IN_PROGRESS`
  - `PARTS_SPLITTING_COMPLETED`
  - `ASSET_GENERATION_IN_PROGRESS`
  - `COMPLETED`
  - `FAILED`
- **`exportDirectory`** (String, Optional): Local file system path where the completed audio and image assets are saved.
- **`createdAt`** (DateTime): Timestamp of project creation.
- **`updatedAt`** (DateTime): Timestamp of the last status update.

### 3. `VideoPart` Table
Represents each split section/sentence of the script with its corresponding audio/image assets.
- **`id`** (Int, Primary Key, Auto-increment): Unique identifier.
- **`projectId`** (Int, Foreign Key): Reference to the parent [VideoProject](file:///e:/Video%20creation/.ai/architecture.md#2-videoproject-table).
- **`personaId`** (Int, Foreign Key): Reference to the [Persona](file:///e:/Video%20creation/.ai/architecture.md#1-persona-table) (copied from project for direct querying/consistency).
- **`sequenceNumber`** (Int): Order of the part in the video (e.g., 1, 2, 3) for numbered sequencing.
- **`partText`** (String): The specific subsection or sentence of the script.
- **`ttsText`** (String, Optional): LLM-refined text optimized for speech synthesis.
- **`imagePrompt`** (String, Optional): LLM-generated prompt optimized for image generation.
- **`audioPath`** (String, Optional): Local file path to the generated audio file.
- **`imagePath`** (String, Optional): Local file path to the generated image file.
- **`audioStatus`** (Enum / String): Status of the audio generation for this part (`PENDING`, `GENERATING`, `COMPLETED`, `FAILED`).
- **`imageStatus`** (Enum / String): Status of the image generation for this part (`PENDING`, `GENERATING`, `COMPLETED`, `FAILED`).
- **`audioGenSec`** (Float, Optional): Duration in seconds it took to generate the audio asset.
- **`imageGenSec`** (Float, Optional): Duration in seconds it took to generate the image asset.
- **`retryCount`** (Int, Default 0): Number of attempts made to generate assets for this part.
- **`createdAt`** (DateTime): Timestamp of part creation.
- **`updatedAt`** (DateTime): Timestamp of the last update.

## Cron Recovery Flow

To ensure robustness against model timeouts, api limits, or process crashes:
1. **Polling**: The cron process polls `VideoPart` records where `audioStatus` or `imageStatus` is `PENDING` (or has been `GENERATING` for longer than a specific timeout threshold, e.g., 5 minutes, to recover from killed/crashed tasks).
2. **Sequential Processing**: Tasks are processed in small chunks/sequential order.
3. **Atomic Updates**: Once the Lemonade server (OpenAI-compatible LLM/TTS/ImageGen API) returns successfully, the file is saved to the local directory, and the database status is immediately updated to `COMPLETED` along with its file path.
4. **Resiliency**: If a failure or exit occurs, any already-completed parts remain saved in the database with their file paths intact. The next execution cycle of the cron picks up from the first uncompleted part.
5. **Project Completion**: When the cron detects all parts of a `VideoProject` have transitioned to `COMPLETED` for both audio and image statuses, it sets the `VideoProject` status to `COMPLETED` and sets the `exportDirectory` to point to the project folder (where assets are already generated in sequential names `aud_001.mp3`, `img_001.png`, etc.).