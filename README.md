# AI Video Generator (Backend)

A Node.js backend service that automates the multi-step pipeline for generating video assets (audio and images) using locally hosted AI models. 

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
