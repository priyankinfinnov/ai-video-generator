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
    E --> J[5. Automated FFmpeg Stitching]
    F --> J
    G --> J
    H --> J
    I --> J
    J --> K[Phase 6: AI 1440p Upscaling]
    K --> L[6. 1440p Master Video Export & Completion]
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
  * `teamId`: Target team workspace ID (provided in body or via `X-Team-ID` header, verified by `requireTeamAccess`).
  * `personaId`: Active persona ID (verified to belong to `teamId`).
  * `rawInputText`: Optional raw topic / script prompt.
  * `generatedScript`: Optional pre-supplied complete script (bypasses raw LLM script generation).
  * `roughLengthInMins`: Target video duration in minutes.
  * `type`: Project variant enum (defaults to `FULL_AI_GENERATED_VIDEO`, extensible with `AUDIOBOOK` and `TALKING_HEAD_VIDEO`).
  * `language`: Project language enum (defaults to `ENGLISH`, with `GERMAN` and `SPANISH`).
* **Execution**: Validates team access and persona ownership, computes initial target word count (`wordCount`), creates a `VideoProject` record in `PENDING` state, and returns immediately to the client.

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
├──────────────┼───────────────────────────────┼──────────────────────────────┤
│ Phase 6      │ Stop TTS/MiniMax/FlashHead;   │ High-throughput AI super-    │
│ (Upscaling)  │ Unload Lemonade models;       │ resolution (SRVGGNetCompact  │
│              │ Start video_upscaler_api      │ realesr-general-x4v3.pth) +  │
│              │ container (/app/storage,      │ inline GPU bicubic scaling to│
│              │ /app/scripts, /app/models).   │ 1440p (2560x1440) @ >35 FPS. │
└──────────────┴───────────────────────────────┴──────────────────────────────┘
```

### Detailed Phase Execution & State Transitions

* **Phase 1 (LLM)**:
  * Stops `fish-speech-s2pro`, `comfyui_minimax_h3_api`, `comfyui_flashhead_api`, and `video_upscaler_api` containers.
  * Unloads non-LLM models from Lemonade Server (when `LLM_PROVIDER = lemonade`) and loads `LLM_MODEL`.
  * Completes script generation and chapter splitting for `PENDING` projects.
  * Executes video asset planning (`planVideoAssetsForProject`) in batches for `VIDEO_PLANNING_PENDING` projects using persona visual DNA (`visualDnaPath`), video prompt (`videoPromptPath`), and audio timing bounds (`generateVideoChapters`), populating `VideoPartAsset` prompt fields.
* **Phase 2 (TTS)**:
  * Stops ComfyUI, FlashHead, and Upscaler containers, and unloads Lemonade models to free GPU VRAM.
  * Starts optimized `fish-speech-s2pro` Docker container (with `--compile` PyTorch JIT acceleration enabled) and polls HTTP health.
  * Transcribes generated audio via Whisper (`WhisperTranscriber`, model `Xenova/whisper-small`) to store exact `wordTimestamps` (formatted via `formatWordTimestamps`).
  * Measures physical audio duration via `getExactAudioDurationInSeconds` with 2-decimal floating-point precision (`Math.round(rawDuration * 100) / 100`) to record `VideoPart.audioDuration`, permanently avoiding cumulative timeline drift across multi-part stitched media.
  * **Project Type Routing upon Audio Completion**:
    * `FULL_AI_GENERATED_VIDEO`: Status updated to `VIDEO_PLANNING_PENDING`.
    * `AUDIOBOOK`: Skips video planning directly to audio stitching and project completion.
    * `TALKING_HEAD_VIDEO`: Creates talking head visual assets (`AssetType = TALKING_HEAD`) and updates status to `ASSET_GENERATION_IN_PROGRESS`.
* **Phase 3 (ImageGen)**:
  * Stops non-ImageGen containers, loads `IMAGEGEN_MODEL` on Lemonade Server.
  * Invokes ImageGen sequentially for image assets (`img_001.png`) using configured dimensions (`IMAGEGEN_SIZE`, `IMAGEGEN_ASPECT_RATIO`, `IMAGEGEN_QUALITY`), saving expanded visual prompts to `VideoPartAsset.generationPromptText`.
* **Phase 4 (VideoGen - MiniMax H3)**:
  * Stops TTS, FlashHead, and Upscaler containers, unloads Lemonade models, starts `comfyui-minimax-h3` container (`comfyui_minimax_h3_api`).
  * Invokes `videoGenClient` sequentially for video assets (`vid_001_1.mp4`) in `VideoPartAsset` (`assetType = VIDEO`) using ComfyUI API workflows (`fin-api-in-t-minimax_h3_t2v-gguf.json` or `fin-api-turbo-cache-in-ti-minimax_h3_ref2va-w4aB.json`), passing generated voiceover audio files alongside visual prompts.
* **Phase 5 (FlashHead / TalkingHeadGen)**:
  * Stops TTS, MiniMax H3, and Upscaler containers, unloads Lemonade models, starts `comfyui-flashhead` container (`comfyui_flashhead_api`).
  * Invokes `flashHeadClient` sequentially for talking head video assets (`vid_001_1.mp4`) in `VideoPartAsset` (`assetType = TALKING_HEAD`) using `flashhead_pro_workflow_api.json` driven by persona head picture (`Persona.headPicturePath`, fallback to `Persona.characterSheetPath`) and voiceover audio.
* **Phase 6 (Upscaling)**:
  * Stops `fish-speech-s2pro`, `comfyui_minimax_h3_api`, and `comfyui_flashhead_api` containers, and unloads all Lemonade models to free maximum GPU VRAM.
  * Starts and verifies dedicated `video_upscaler_api` container (`video-upscaler/`), leveraging its isolated PyTorch GPU runtime, CUDA environment, and mounted directories (`/app/storage`, `/app/scripts`, and `/app/models`).
  * `WorkerDaemon` queries projects in `UPSCALING_PENDING`, transitions status to `UPSCALING_IN_PROGRESS`, and triggers `FFmpegStitcher.upscaleProjectVideo`.

### Workload Loop & Failure Resilience
* **Immediate Recurrence**: When work exists in the database (`didWork == true`), tasks execute back-to-back immediately with `0ms` delay. When all active work completes, the worker sleeps until the next cron interval.
* **Telemetry & Auto-Recovery**: Records per-part execution times (`audioGenSec`, `genSec`) and aggregate project telemetry (`totalAudioGenSec`, `totalVideoGenSec`, `upscaleGenSec`). If an API times out or container process exits, `retryCount` manages retries, while database persistence allows resume-polling to pick up remaining pending items without losing progress.

---

## 5. Automated FFmpeg Stitching & Export

When all audio parts and visual assets reach `COMPLETED` status:

1. **`FFmpegStitcher` Utility**: Invoked via `src/utils/ffmpegStitcher.ts` with configurable concurrency limit (`MAX_CONCURRENT_STITCHING_TASKS`).
2. **`AUDIOBOOK` Projects**: `stitchProjectAudio` concatenates TTS voiceover files (`aud_001.mp3` .. `aud_00N.mp3`) into `stitched_audio.mp3` in `storage/assets/project_<id>/` and marks the project `COMPLETED`.
3. **`FULL_AI_GENERATED_VIDEO` & `TALKING_HEAD_VIDEO` Projects**: `stitchProjectVideo` combines visual tracks (VIDEO, IMAGE, or TALKING_HEAD) with TTS voiceovers to render the initial 480p output variants:
   * **`stitched_video_480p.mp4`**: Base stitched video with 100% voiceover audio (internal asset audio discarded), serving as the immutable input source for upscaling.
   * **`stitched_video_only_480p.mp4`**: Visual track with audio streams stripped (`-an -c:v copy`).
   * **`stitched_video.mp4`** & **`stitched_video_only.mp4`**: Default playable copies for immediate access prior to upscaling.
   * **`stitched_audio.mp3`**: Concatenated voiceover audio track.
4. **Transition to Upscaling**: Upon successful stitching of video projects, the system updates `VideoProject.status` to `UPSCALING_PENDING` (instead of immediately completing), enqueueing the project for Phase 6 single-GPU neural upscaling.

---

## 6. Automated Post-Stitch AI 1440p Upscaling

To ensure optimal YouTube playback quality and VP09/AV01 codec allocation on YouTube without pixel blurriness, the system executes an automated two-stage upscaling pipeline:

1. **Idempotent Input Architecture**:
   * The upscaler always reads from immutable `storage/assets/project_<id>/stitched_video_480p.mp4`, preventing accidental re-upscaling if re-run.
2. **Neural Super-Resolution & GPU Scaling Engine (`scripts/upscale_video.py`)**:
   * Executed via `docker exec video_upscaler_api python /app/scripts/upscale_video.py`.
   * **Stage 1 (Lightweight Compact Super-Resolution)**: Loads `realesr-general-x4v3.pth` (SRVGGNetCompact) into CUDA in FP16 precision using `spandrel` ModelLoader with batch size 16. Frames are read continuously via FFmpeg stdout rawvideo pipe and processed in GPU batches from native 480p (e.g., 864x480).
   * **Stage 2 (Inline GPU Bicubic Interpolation)**: Directly interpolates tensors in CUDA memory (`torch.nn.functional.interpolate`) to standard YouTube 1440p QHD (2560x1440) in <0.5ms per batch, bypassing CPU scaling bottlenecks.
   * **Audio Lossless Preservation**: Voiceover audio from the original video is muxed via `-c:a copy` directly into the container without re-encoding, ensuring sample-accurate sync.
   * **Hardware Acceleration**: Video encoding uses `h264_nvenc` (with fallback to `libx264 -preset ultrafast`), `-pix_fmt yuv420p`, delivering ~35–60+ FPS high-throughput rendering on RTX 4090 hardware (<5 GB VRAM).
3. **Artifact Output & Stripping**:
   * Generates `stitched_video_1440p.mp4` and strips audio to create `stitched_video_only_1440p.mp4`.
   * Copies 1440p outputs to `stitched_video.mp4` and `stitched_video_only.mp4` for standard master playback.
4. **Transition to Subtitle Burning**:
   * Transitions `VideoProject.status` from `UPSCALING_IN_PROGRESS` to `BURNING_SUBTITLES_PENDING` and records the total upscaling duration in `VideoProject.upscaleGenSec`.

---

## 7. Automated Subtitle Burning (Phase 7)

1. **Worker Pickup**: `WorkerDaemon` queries projects in `BURNING_SUBTITLES_PENDING`, transitioning status to `BURNING_SUBTITLES_IN_PROGRESS`.
2. **GPU Environment**: Prepares phase `BURNING_SUBTITLES` via `GpuCoordinator` (unloads Lemonade models and stops heavy Docker containers to maximize available system memory).
3. **Burning Process**:
   * Reads 1440p master video (`stitched_video_1440p.mp4` or fallback `stitched_video.mp4`).
   * Burns static YouTube-box style subtitles (`highlightWords: false`, `style: "youtube-box"`).
   * Generates `stitched_video_1440p_subtitled.mp4` and YouTube-ready `.srt` cues.
   * Copies final subtitled video to master alias `stitched_video_subtitled.mp4`.
4. **Completion**: Transitions `VideoProject.status` to `COMPLETED` and logs duration in `VideoProject.subtitlesGenSec`.

---

## 8. Reels & YouTube Shorts Conversion Pipeline

The Reels/Shorts conversion pipeline transforms completed long-form videos into viral, standalone 9:16 vertical video assets tailored for YouTube Shorts and Instagram Reels:

```mermaid
flowchart TD
    API["POST /api/shorts-projects\n(videoProjectId, teamId)"] --> DB_Shorts["Create ShortsProject\n(status: PENDING)"]
    
    subgraph PrimaryWorker ["Primary WorkerDaemon in src/worker.ts (Single-GPU)"]
        DB_Shorts --> WhisperASR["1. Local Whisper ASR\n(extractWordTimestamps)"]
        WhisperASR --> GPU_Lock["2. gpuCoordinator.ensurePhaseEnvironment('LLM')\n(Halts TTS/ComfyUI/Upscaler, loads LLM)"]
        GPU_Lock --> LLM_Discover["3. LLM Candidate Discovery\n(Extracts 30-60s viral hooks with segments)"]
        LLM_Discover --> LLM_Verify["4. LLM Verification Pass\n(Audits timestamps, flow & verbatim matching)"]
        LLM_Verify --> PopulateClips["5. Insert ShortsClip records\n(status: PENDING)\nUpdate ShortsProject (CLIPS_IN_PROGRESS)"]
    end

    subgraph ClipWorker ["Dedicated ShortsClipWorker in src/worker.ts (Background Daemon)"]
        PopulateClips --> PollClip["6. Polls next PENDING ShortsClip"]
        PollClip --> Reframe["7. CPU Smart Reframing & Carving\n(scripts/smart_reframe.py: YuNet 15% pad, DOUBLE_SPLIT, BLUR_STACK)"]
        Reframe --> FFmpegConcat["8. FFmpeg Concat Demuxer\n(Produces raw stitched 9:16 video)"]
        FFmpegConcat --> BurnVertSubs["9. 9:16 Vertical Subtitle Burner\n(PlayResX: 1080, PlayResY: 1920, MarginV: 440)"]
        BurnVertSubs --> CompleteShort["10. Update ShortsClip (COMPLETED)\nCheck if all clips done -> ShortsProject (COMPLETED)"]
    end
```

### 1. Detached API Project Creation
* **Endpoint**: `POST /api/shorts-projects` with body `{ videoProjectId: number, teamId: number }` (or `X-Team-ID` header).
* **Behavior**: Validates team access via `requireTeamAccess` and verifies that the referenced `VideoProject` exists and has exported media files (`stitched_audio.mp3` or `stitched_video_1440p.mp4`). Creates a `ShortsProject` in `PENDING` status scoped to `teamId` and returns immediately.

### 2. Speech Transcription & Word-Level Timestamps
* The worker daemon invokes `extractWordTimestamps` ([whisperTranscriber.ts](file:///e:/Video%20creation/src/utils/whisperTranscriber.ts)) using the native ONNX `@xenova/transformers` model (`Xenova/whisper-tiny`).
* Extracts sample-accurate start and end intervals per word and constructs a structured timestamped script formatted with second intervals (`[start - end] text`).
* Saves formatted transcript into `ShortsProject.transcript` and updates status to `SEGMENT_SEARCH_IN_PROGRESS`.

### 3. Single-GPU LLM Candidate Discovery & Verification
* **GPU Coordination**: Invokes `gpuCoordinator.ensurePhaseEnvironment("LLM")`, stopping heavy Docker containers and ensuring `config.LLM_MODEL` is pinned on Lemonade Server.
* **Discovery Pass**: Prompts the LLM with viral retention instructions (30–60s duration, 3-second hook, standalone value, ordered non-overlapping segments).
* **Verification Pass**: Audits the proposed JSON against the timestamped transcript to guarantee that timestamps are valid, chronological, and match the spoken transcript verbatim without hallucinations or missing words.
* **Database Population**: Inserts each verified short into `ShortsClip` with `status: PENDING`, setting parent `ShortsProject.status = CLIPS_IN_PROGRESS`.

### 4. Dedicated Background Shorts Worker (`ShortsClipWorker`)
* An independent background daemon running every 3 seconds (`src/cron/shortsClipWorker.ts`) inside `src/worker.ts` handles clip rendering without competing for GPU VRAM.
* **Content-Aware Smart Reframing & 9:16 Carving (`scripts/smart_reframe.py`)**:
  * Executes CPU vision analysis using OpenCV Zoo YuNet face detection and PaddleOCR slide detection.
  * Applies **15% bounding box padding** to ensure head and torso breathing room, with **2% deadband stabilization** to prevent micro-jitter.
  * Supports adaptive layouts:
    * **`CROP`**: Smooth dynamic subject panning tracking speaker face positions.
    * **`DOUBLE_SPLIT`**: True two-up vertical split screen (top = presenter with 15% headroom, bottom = slide/screen without speaker duplication).
    * **`BLUR_STACK`**: Blurred background stack for wide presentation slides without presenter.
    * **Center-Crop Fallback**: Centered 9:16 Lanczos crop if vision models or faces are absent.
* **Segment Concatenation**: Merges multiple segments into `clip_<id>_raw_9x16.mp4` via the FFmpeg concat demuxer.
* **Safe-Zone 9:16 Subtitle Burning**:
  * Employs `burnVerticalShortSubtitles` ([subtitleBurner.ts](file:///e:/Video%20creation/src/utils/subtitleBurner.ts)).
  * Sets ASS canvas geometry to `PlayResX: 1080` and `PlayResY: 1920` (preventing squished text).
  * Enforces safe-zone margin `MarginV: 440` (positioning subtitles safely in the lower-middle third above YouTube Shorts/Reels UI buttons and titles).
  * Automatically re-transcribes the stitched vertical short with Whisper for sample-accurate word alignment, burning dynamic yellow word-highlight subtitles (`clip_<id>_subtitled.mp4`).
* **Finalization**: Updates `ShortsClip.status = COMPLETED` with video paths and render telemetry. When all sibling clips finish, marks `ShortsProject.status = COMPLETED`.

