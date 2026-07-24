# AI Video Generator (Backend)

A Node.js backend service that automates the multi-step pipeline for generating video assets (audio and images) using locally hosted AI models. 

## Overview
This is a local, backend-only project designed to assist video creators. The workflow operates as follows:
1. **Persona Selection**: Uses pre-configured creator personas saved in the DB (which define their target topics and reference images for visual consistency).
2. **Script Generation**: Takes a topic or raw script outline from the user, generates a full script using a local LLM, and refines it.
3. **Script Splitting**: Divides the script into logical parts/sentences.
4. **Asset Generation**: For each part, generates corresponding audio and image assets (using the persona's reference images to ensure consistent visual branding).
5. **Asset Export**: Saves the ordered, numbered audio and image assets into a designated local directory, ready for a human editor to compile easily in some video editing software and render the final video.

All steps in the pipeline update their execution status step-by-step in the PostgreSQL database.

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
