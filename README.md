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

### Development Mode
Starts the server with auto-reload (utilizing `tsx watch`):
```bash
npm run dev
```

### Production Mode
Compiles TypeScript to `/dist` and runs the production node server:
```bash
npm run build
npm run start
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

## Database Schema
Refer to [.ai/architecture.md](file:///e:/Video%20creation/.ai/architecture.md) for the Prisma schema design including the `Persona`, `VideoProject`, and `VideoPart` models.

## License
MIT License
