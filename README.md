# AI Video Generator (Backend)

A Node.js backend service that automates the multi-step pipeline for generating video assets (audio and images) using locally hosted AI models. 

## Overview
This is a local, backend-only project designed to assist video creators. The workflow operates as follows:
1. **Persona Selection**: Uses pre-configured creator personas saved in the DB (which define their target topics and reference images for visual consistency).
2. **Script Generation**: Takes a topic or raw script outline from the user, generates a full script using a local LLM, and refines it.
3. **Script Splitting**: Divides the script into logical parts/sentences, inserting them into the database with a pending status.
4. **Asset Generation (Cron/Worker)**: A background cron job polls for pending segments and processes them incrementally (audio via local TTS, images via local ImageGen with persona consistency). If the service is killed or encounters errors, the cron automatically picks up where it left off on the next run.
5. **Asset Export**: Once all parts of a project are fully generated, the assets are exported to a designated local directory using a numbered sequence (e.g., `aud_001.mp3`, `img_001.png`) for easy compilation in video editing software.

All steps in the pipeline update their execution status step-by-step in the PostgreSQL database to ensure fault tolerance.

## Tech Stack
- **Runtime**: Node.js & TypeScript (with `strict: true`)
- **Database**: PostgreSQL with Prisma ORM
- **Storage**: Local directory for generated audio and image assets
- **Models**: Locally hosted AI models for script generation, TTS (audio), and Image generation

## Getting Started

### Prerequisites
- Node.js (v18+)
- PostgreSQL Database
- Locally hosted AI model APIs (configured via environment variables)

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

## Database Schema
Refer to [.ai/architecture.md](file:///e:/Video%20creation/.ai/architecture.md) for the Prisma schema design including the `Persona`, `VideoProject`, and `VideoPart` models.

## License
MIT License
