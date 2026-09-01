# Pipeline Execution & Single-GPU Workflow

This document details the complete end-to-end video asset generation pipeline, model execution phases, LLM script iteration loops, GPU resource coordination, and automated media stitching.

---

## Pipeline Overview

The pipeline operates as a detached, persistent background workflow. An API request creates a project record in `PENDING` state, after which the background worker daemon handles all downstream generation steps sequentially and phase-by-phase to fit within a single-GPU resource budget.

```mermaid
graph TD
    A[1. Persona Setup] --> B[2. Detached API POST /api/projects]
    B --> C[3. Script Gen, Lang Check, Judge Loop & Splitting]
    C --> D[4. Phased Single-GPU Asset Generation]
    D --> E[Phase 1: LLM Planning]
    D --> F[Phase 2: TTS Synthesis & Whisper]
    D --> G[Phase 3: ImageGen Synthesis]
    D --> H[Phase 4: VideoGen MiniMax H3]
    D --> I[Phase 5: FlashHead Talking Head]
    E --> J[5. Automated FFmpeg Stitching & Export]
    F --> J
    G --> J
    H --> J
    I --> J
```

---

## 1. Persona Configuration

Personas store creator presets in PostgreSQL (`Persona` table) and referenced files in `storage/personas/<personaId>/`:
* **Topics**: Niche content guidelines (`Persona.topics`).
* **Character Sheet**: Core visual reference sheet (`characterSheetPath`).
* **Head Picture**: Optional custom head portrait for talking head generation (`headPicturePath`), falling back to `characterSheetPath` if null.
* **Voice Reference Audio**: Audio sample used for voice cloning in TTS (`referenceAudioPath`).
* **Writing DNA**: Writing style instructions (`writingDnaPath`).
* **Visual DNA**: Artistic direction guidelines (`visualDnaPath`).
* **Script & Video Prompts**: System prompt templates (`scriptPromptPath`, `videoPromptPath`).
* **Script Judge Guidelines**: Quality evaluation criteria (`scriptJudgePath`, with default fallback to `storage/personas/1/1_script_judge.md`).

---

## 2. Detached API & Project Initialization

* **Endpoint**: `POST /api/projects`
* **Inputs**:
  * `personaId`: Active persona ID.
  * `rawInputText`: Optional raw topic / script prompt.
  * `generatedScript`: Optional pre-supplied complete script (bypasses raw LLM script generation).
  * `roughLengthInMins`: Target video duration in minutes.
  * `type`: Project variant enum (defaults to `FULL_AI_GENERATED_VIDEO`, extensible with `AUDIOBOOK` and `TALKING_HEAD_VIDEO`).
  * `language`: Project language enum (defaults to `ENGLISH`, with `GERMAN` and `SPANISH`).
* **Execution**: Validates persona, computes initial target word count (`wordCount`), creates a `VideoProject` record in `PENDING` state, and returns immediately to the client.

---

## 3. Script Lifecycle & Pre-Processing (Worker Phase 1)

When the background worker picks up a `PENDING` project:

1. **Script Generation**: If `generatedScript` was not pre-supplied, the local LLM generates a complete script using the persona's `writingDnaPath` and `scriptPromptPath`.
2. **Language Verification & Translation**: `verifyScriptLanguage` samples initial sentences via LLM against `project.language`. If a mismatch is detected, `translateScript` translates the script while strictly preserving structure, tone, and formatting.
3. **LLM Script Judge & Improvement Loop**:
   * Evaluates script quality using persona's `scriptJudgePath` (fallback `storage/personas/1/1_script_judge.md`).
   * Logs every iteration to `ScriptIterationLog` (`attemptNumber`, `scriptText`, `verdict`, `score`, `judgeFeedback`).
   * If score < 85, sends critique and feedback back to LLM for revision (up to 3 maximum attempts).
4. **Deterministic Chapter Splitting**:
   * `splitScriptIntoChapters` divides the approved script into complete ~20-25 word statements using clause boundary parsing and `enforceMaxChapterLength`.
   * Guarantees 100% linear script coverage with 0% duplication and 0 dropped words.
5. **TTS Script Rewriting & Part Creation**:
   * `rewriteChaptersForTts` formats text for TTS synthesis in structured batches.
   * `alignTtsToChapters` maps rewritten text back to individual split lines.
   * Creates `VideoPart` DB records with initial `audioStatus = PENDING`.

---

## 4. Single-GPU Coordination & Phased Generation

To prevent GPU VRAM contention on single-GPU hardware, `WorkerDaemon` delegates model loading and container management to `GpuCoordinator` (`src/cron/gpuCoordinator.ts`). Phase switches execute with recursive 10-second health polling and respect pause flags (`PAUSE_LLM_GENERATION`, `PAUSE_AUDIO_GENERATION`, `PAUSE_VIDEO_GENERATION`).

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                       SINGLE-GPU PHASED CYCLE                               │
├──────────────┬───────────────────────────────┬──────────────────────────────┤
│ Phase        │ Hardware / Container Actions  │ Workloads                    │
├──────────────┼───────────────────────────────┼──────────────────────────────┤
│ Phase 1      │ Stop TTS/Video/FlashHead;     │ Script Gen, Splitting,       │
│ (LLM)        │ Ensure LLM_MODEL loaded on    │ Batched Video Planning       │
│              │ Lemonade Server.              │ (planVideoAssetsForProject / │
│              │                               │ generateVideoChapters),      │
│              │                               │ VideoPartAsset prompts.      │
├──────────────┼───────────────────────────────┼──────────────────────────────┤
│ Phase 2      │ Unload Lemonade models;       │ Sequential TTS synthesis     │
│ (TTS)        │ Start fish-speech-s2pro       │ (aud_00X.mp3) with voice     │
│              │ container (--compile flag).   │ cloning; Whisper timestamp   │
│              │                               │ extraction & formatting.     │
├──────────────┼───────────────────────────────┼──────────────────────────────┤
│ Phase 3      │ Stop TTS/Video/FlashHead;     │ 16:9 Widescreen ImageGen     │
│ (ImageGen)   │ Ensure IMAGEGEN_MODEL loaded  │ synthesis (img_00X.png),     │
│              │ on Lemonade Server.           │ store generationPromptText.  │
├──────────────┼───────────────────────────────┼──────────────────────────────┤
│ Phase 4      │ Unload Lemonade models;       │ Video synthesis              │
│ (VideoGen)   │ Start comfyui-minimax-h3      │ (vid_00X_X.mp4) using        │
│              │ container.                    │ audio-conditioned workflows. │
├──────────────┼───────────────────────────────┼──────────────────────────────┤
│ Phase 5      │ Unload Lemonade models;       │ Talking head synthesis       │
│ (FlashHead)  │ Start comfyui-flashhead       │ using persona head picture   │
│              │ container.                    │ & voiceover audio.           │
└──────────────┴───────────────────────────────┴──────────────────────────────┘
```

### Detailed Phase Execution & State Transitions

* **Phase 1 (LLM)**:
  * Stops `fish-speech-s2pro`, `comfyui-minimax-h3`, and `comfyui-flashhead` containers.
  * Unloads non-LLM models from Lemonade Server (when `LLM_PROVIDER = lemonade`) and loads `LLM_MODEL`.
  * Completes script generation and chapter splitting for `PENDING` projects.
  * Executes video asset planning (`planVideoAssetsForProject`) in batches for `VIDEO_PLANNING_PENDING` projects using persona visual DNA (`visualDnaPath`), video prompt (`videoPromptPath`), and audio timing bounds (`generateVideoChapters`), populating `VideoPartAsset` prompt fields.
* **Phase 2 (TTS)**:
  * Stops ComfyUI containers and unloads Lemonade models to free GPU VRAM.
  * Starts optimized `fish-speech-s2pro` Docker container (with `--compile` PyTorch JIT acceleration enabled) and polls HTTP health.
  * Invokes TTS sequentially for pending audio parts (`aud_001.mp3`, `aud_002.mp3`) using `Persona.referenceAudioPath` for voice cloning.
  * Transcribes generated audio via Whisper (`WhisperTranscriber`) to store exact `wordTimestamps` (formatted via `formatWordTimestamps`) and `audioDuration` on `VideoPart`.
  * **Project Type Routing upon Audio Completion**:
    * `FULL_AI_GENERATED_VIDEO`: Status updated to `VIDEO_PLANNING_PENDING`.
    * `AUDIOBOOK`: Skips video planning directly to audio stitching and project completion.
    * `TALKING_HEAD_VIDEO`: Creates talking head visual assets (`AssetType = TALKING_HEAD`) and updates status to `ASSET_GENERATION_IN_PROGRESS`.
* **Phase 3 (ImageGen)**:
  * Stops non-ImageGen containers, loads `IMAGEGEN_MODEL` on Lemonade Server.
  * Invokes ImageGen sequentially for image assets (`img_001.png`) using configured dimensions (`IMAGEGEN_SIZE`, `IMAGEGEN_ASPECT_RATIO`, `IMAGEGEN_QUALITY`), saving expanded visual prompts to `VideoPartAsset.generationPromptText`.
* **Phase 4 (VideoGen - MiniMax H3)**:
  * Stops TTS/FlashHead containers, unloads Lemonade models, starts `comfyui-minimax-h3` container.
  * Invokes `videoGenClient` sequentially for video assets (`vid_001_1.mp4`) in `VideoPartAsset` (`assetType = VIDEO`) using ComfyUI API workflows (`fin-api-in-t-minimax_h3_t2v-gguf.json` or `fin-api-turbo-cache-in-ti-minimax_h3_ref2va-w4aB.json`), passing generated voiceover audio files alongside visual prompts.
* **Phase 5 (FlashHead / TalkingHeadGen)**:
  * Stops TTS/VideoGen containers, unloads Lemonade models, starts `comfyui-flashhead` container (`comfyui_flashhead_api`).
  * Invokes `flashHeadClient` sequentially for talking head video assets (`vid_001_1.mp4`) in `VideoPartAsset` (`assetType = TALKING_HEAD`) using `flashhead_pro_workflow_api.json` driven by persona head picture (`Persona.headPicturePath`, fallback to `Persona.characterSheetPath`) and voiceover audio.

### Workload Loop & Failure Resilience
* **Immediate Recurrence**: When work exists in the database (`didWork == true`), tasks execute back-to-back immediately with `0ms` delay. When all active work completes, the worker sleeps until the next cron interval.
* **Telemetry & Auto-Recovery**: Records per-part execution times (`audioGenSec`, `genSec`) and aggregate project telemetry (`totalAudioGenSec`, `totalVideoGenSec`). If an API times out or container process exits, `retryCount` manages retries, while database persistence allows resume-polling to pick up remaining pending items without losing progress.

---

## 5. Automated FFmpeg Stitching & Export

When all audio parts and visual assets reach `COMPLETED` status:

1. **`FFmpegStitcher` Utility**: Invoked via `src/utils/ffmpegStitcher.ts` with configurable concurrency limit (`MAX_CONCURRENT_STITCHING_TASKS`).
2. **`AUDIOBOOK` Projects**: `stitchProjectAudio` concatenates TTS voiceover files (`aud_001.mp3` .. `aud_00N.mp3`) into `stitched_audio.mp3` in `storage/assets/project_<id>/` and marks the project `COMPLETED`.
3. **`FULL_AI_GENERATED_VIDEO` & `TALKING_HEAD_VIDEO` Projects**: `stitchProjectVideo` combines visual tracks (VIDEO, IMAGE, or TALKING_HEAD) with TTS voiceovers to render 3 export variants:
   * **`stitched_video.mp4`**: Full video with 100% voiceover audio.
   * **`stitched_audio.mp3`**: Concatenated voiceover audio track.
   * **`stitched_video_only.mp4`**: Visual track with audio streams stripped (`-an -c:v copy`).
