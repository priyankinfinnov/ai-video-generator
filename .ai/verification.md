# Agent Verification Checklist

Before reporting completion to the user, perform these steps sequentially:

### 1. Fast Static & Code Intelligence Verification
* **TypeScript Compilation**:
  ```bash
  npx tsc --noEmit
  ```
  Ensure 0 type or compilation errors across the entire codebase (`strict: true`).

* **Linting & Code Formatting**:
  ```bash
  npm run lint
  ```
  Ensure all ESLint rules and formatting checks pass without warnings or errors.

* **Prisma Schema Validation**:
  ```bash
  npx prisma validate
  ```
  Ensure `prisma/schema.prisma` is valid, relations are consistent, and models are sound.

* **CodeGraph Index Status**:
  ```bash
  codegraph status
  ```
  Confirm the AST knowledge graph index is healthy and up to date.

---

### 2. Automated Test Suites
* **Run All Tests**:
  ```bash
  npm test
  ```
  Ensure all 32 test suites (330+ unit/integration tests) pass without regression.

* **Targeted Auth, Tenancy, Errors & Rate Limiting Tests**:
  ```bash
  npx jest src/utils/errors.test.ts src/middlewares/errorHandler.middleware.test.ts src/middlewares/rateLimiter.middleware.test.ts src/middlewares/team.middleware.test.ts src/controllers/auth.controller.test.ts src/services/auth.service.test.ts
  ```

* **Targeted Shorts & Subtitle Pipeline Tests**:
  ```bash
  npx jest src/services/shorts.service.test.ts src/controllers/shorts.controller.test.ts src/cron/shortsClipWorker.test.ts src/utils/subtitleBurner.test.ts src/cron/worker.test.ts
  ```

---

### 3. Live End-to-End API Verification
* **Automated Live E2E Suite**:
  ```bash
  npx ts-node scripts/verify_live_api.ts
  ```
  Spins up the REST API on port 6001 and executes automated live verifications covering:
  1. Swagger OpenAPI endpoint (`GET /api/docs.json`)
  2. User registration (`POST /api/auth/signup`) and one-time verification token flow
  3. Pre-verification login rejection (403 Forbidden)
  4. Token verification (`GET /api/auth/verify?token=...`)
  5. Post-verification login (`POST /api/auth/login`) with 30-day JWT issuance
  6. Current profile retrieval (`GET /api/auth/me`) and team user listing (`GET /api/users`)
  7. In-memory rate limiting burst validation (verifying HTTP 429 and `Retry-After` headers)
  8. Team ID enforcement on non-user routes (missing `teamId` -> 400, unauthorized `teamId` -> 403)
  9. Persona full CRUD and partial update (`PATCH /api/personas/:id`)
  10. Video project creation, listing, detail, patching, and deletion
  11. Shorts project initialization and lifecycle tracking
  12. Standard error envelope structure verification (`{ error, message, statusCode }`)

---

### 4. Service Health Probes
* **REST API Server** (`npm run dev:api`):
  Verify probe at `GET http://localhost:6001/health` and Swagger UI at `http://localhost:6001/docs`.
* **Background Worker Server** (`npm run dev:worker`):
  Verify worker health probe at `GET http://localhost:6002/health` reporting `gpuPhase`, `workerDaemon`, and `shortsClipWorker` states.

---

### 5. Database Integrity & State Check
* If database schema was modified:
  ```bash
  npx prisma db push
  ```
  Ensure changes apply cleanly without wiping or dropping existing tables (never pass `--force-reset`).

---

### 6. Manual / Smoke Testing CLI
* **Horizontal 16:9 Subtitle Burn Smoke Test**:
  ```bash
  npx tsx scripts/burn_subtitles.ts "storage/assets/project_<id>/stitched_video_1440p.mp4" --style youtube-box
  ```

* **Vertical 9:16 Shorts Subtitle Burn Smoke Test**:
  ```bash
  npx tsx scripts/burn_subtitles.ts "storage/assets/project_<id>/shorts/clip_1_raw_9x16.mp4" --aspect-ratio 9:16 --style shorts-box
  ```
