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
