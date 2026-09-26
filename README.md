# AI Video Generator (Backend)

A Node.js backend service that automates the multi-step pipeline for generating full AI video assets, audiobooks, and talking head videos using locally hosted AI models, automated FFmpeg stitching, and automated post-stitch AI 1440p upscaling.

## Getting Started

### Prerequisites
- Node.js (v18+)
- PostgreSQL Database
- Locally hosted AI model APIs (configured via environment variables)

### Local Model Servers (Docker)

#### Lemonade Server Setup
LLM optimizations configuration for Lemonade Server (`user.Qwen3.6-27B-MTP-GGUF-UD-Q4_K_XL-unsloth`):

```json
{
    "model_name": "user.Qwen3.6-27B-MTP-GGUF-UD-Q4_K_XL-unsloth",
    "recipe": "llamacpp",
    "recipe_options": {
        "ctx_size": 32768,
        "llamacpp_args": "--n-gpu-layers 99 --flash-attn on --spec-type draft-mtp --spec-draft-n-max 4 --ubatch-size 1024 --batch-size 2048 --cache-type-k q8_0 --cache-type-v q8_0 --threads 6 --threads-batch 6"
    }
}
```

#### Fish Speech S2-Pro TTS Server
Run the Fish Speech TTS server using a native Docker volume for optimal NVMe loading speed:

```powershell
# First-time setup (create volume and copy model weights)
docker volume create fish_speech_checkpoints
docker run --rm -v "E:\Hugging-Face-Models\hub\models--fishaudio--s2-pro\snapshots\1de9996b6be38b745688de084d87a5633f714e4e:/src:ro" -v "fish_speech_checkpoints:/dst" alpine sh -c "cp -av /src/. /dst/"

# Run container (with --compile for PyTorch JIT/TorchScript kernel fusion acceleration)
docker run -d --name fish-speech-s2pro --gpus all --restart unless-stopped -p 40001:40001 -v fish_speech_checkpoints:/app/checkpoints/s2-pro --entrypoint /app/.venv/bin/python fishaudio/fish-speech:latest tools/api_server.py --llama-checkpoint-path /app/checkpoints/s2-pro --decoder-checkpoint-path /app/checkpoints/s2-pro/codec.pth --listen 0.0.0.0:40001 --device cuda --compile
```

#### ComfyUI MiniMax H3 Server
For setup instructions, GGUF model links, Docker compose execution (with host storage and scripts volume mounts), Turbo LoRA acceleration, and workflow API export, refer to [setup-minimax-h3.md](file:///e:/Video%20creation/comfyui-minimax-h3/setup-minimax-h3.md).

#### Dedicated Video Upscaler Service
For setup instructions, Docker compose execution, SRVGGNetCompact (`realesr-general-x4v3.pth`) super-resolution, inline 1440p GPU scaling, and performance benchmarks, refer to [setup-upscaler.md](file:///e:/Video%20creation/video-upscaler/setup-upscaler.md).

#### ComfyUI LTX-2.3 Server
For setup instructions, GGUF model downloads, Docker container execution, custom node installation, and workflow API exports, refer to [setup-ltx.md](file:///e:/Video%20creation/comfyui-ltx/setup-ltx.md).


### Installation
```bash
# Clone the repository
git clone https://github.com/priyankinfinnov/ai-video-generator.git
cd ai-video-generator

# Install dependencies
npm install

# Run database migrations (requires DATABASE_URL in .env)
npx prisma db push
```

## Running the Application

The backend is split into two independent services:
1. **REST API Server (`src/server.ts`)**: Accepts client requests, exposes all RESTful endpoints (GET, POST, PATCH, DELETE), validates payloads, and immediately returns state without blocking the Node.js event loop with AI generation.
2. **Background Worker Server (`src/worker.ts`)**: Runs persistent background daemons (`WorkerDaemon`, `ShortsClipWorker`, and `GpuCoordinator`) to poll PostgreSQL, orchestrate single-GPU VRAM across 7 generation phases, perform LLM inference, TTS voiceover synthesis, image/video generation, video stitching, 1440p upscaling, subtitle burning, and vertical shorts carving.

### Development Mode
Run the REST API and Worker in separate terminals:
```bash
# Terminal 1: REST API Server (port 6001)
npm run dev:api

# Terminal 2: Background Worker Daemon (health check on port 6002)
npm run dev:worker
```

### Production Mode
Compile TypeScript to `/dist` and run the production node services:
```bash
npm run build

# Start REST API Server
npm run start:api

# Start Background Worker Server
npm run start:worker
```

### Database GUI (Prisma Studio)
Launch the Prisma visual dashboard to view and manage database tables (Persona, VideoProject, VideoPart):
```bash
npx prisma studio
```

## Verification & Testing

### Run Automated Tests
Executes unit tests using Jest:
```bash
npm run test
```

### Type Checking
Runs TypeScript compiler checks without emitting files:
```bash
npx tsc --noEmit
```

### Linting
Runs ESLint syntax and formatting checks:
```bash
npm run lint
```

## Reels & YouTube Shorts Conversion Pipeline

The platform includes an automated pipeline for converting generated long-form videos into high-retention 9:16 vertical shorts/reels:

1. **Shorts Project Creation**:
   ```bash
   POST /api/shorts-projects
   Content-Type: application/json

   {
     "videoProjectId": 81
   }
   ```
2. **Local Whisper Transcription**: Extracts sample-accurate word-level timestamps (`[start - end] word`) from the source audio/video.
3. **Single-GPU LLM Candidate Discovery & Verification**:
   - The primary worker (`WorkerDaemon`) locks the `LLM` phase via `GpuCoordinator` (stopping heavy containers, ensuring Lemonade LLM is active).
   - Generates 30–60s viral short concepts with full editorial freedom to mix and match multiple segments across the entire video (e.g. hook injection from late climax, fluff removal, non-chronological storytelling).
   - Runs an automated LLM verification pass to audit timestamps, narrative flow, and continuity.
   - Populates child entries in the `ShortsClip` table with `status: PENDING`.
4. **Dedicated Background Carving & Subtitle Worker (`ShortsClipWorker`)**:
   - Periodically queries `ShortsClip` where `status: PENDING`.
   - Carves segments with FFmpeg 9:16 center-crop (`crop='2*trunc(ih*9/32)':'ih':'2*trunc((iw-ow)/4)':0,scale=1080:1920:flags=lanczos`).
   - Stitches multi-segment clips together.
   - Burns mobile-optimized subtitles in the safe zone (`marginV: 440` above platform UI overlays, `PlayResX: 1080, PlayResY: 1920`) with dynamic word highlighting.
   - Saves final videos to `storage/assets/project_<id>/shorts/` and updates status to `COMPLETED`.

## Database Schema & Architecture
Refer to [.ai/architecture.md](file:///e:/Video%20creation/.ai/architecture.md) for the Prisma schema design including `Persona`, `VideoProject`, `VideoPart`, `ShortsProject`, and `ShortsClip` models. Detailed pipeline documentation can be found in:
* [.ai/shorts-pipeline.md](file:///e:/Video%20creation/.ai/shorts-pipeline.md) — Reels & Shorts conversion pipeline specification and worker architecture
* [src/services/shorts.service.md](file:///e:/Video%20creation/src/services/shorts.service.md) — Shorts service API, Whisper transcription, and LLM candidate discovery
* [src/cron/shortsClipWorker.md](file:///e:/Video%20creation/src/cron/shortsClipWorker.md) — Dedicated background worker daemon for 9:16 carving and subtitle burning
* [src/utils/subtitleBurner.md](file:///e:/Video%20creation/src/utils/subtitleBurner.md) — Subtitle burner utility, dynamic word highlighter, and vertical safe-zone presets

## License
MIT License

