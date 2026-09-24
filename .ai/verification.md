# Agent Verification Checklist

Before reporting completion to the user, perform these steps sequentially:

### 1. Fast Static Verification
* **TypeScript Compilation**:
  ```bash
  npx tsc --noEmit
  ```
  Ensure 0 type or compilation errors across the entire codebase.

* **Linting & Code Formatting**:
  ```bash
  npm run lint
  ```
  Ensure all ESLint rules and formatting checks pass.

* **Prisma Schema Validation**:
  ```bash
  npx prisma validate
  ```
  Ensure `prisma/schema.prisma` is valid, relations are consistent, and models are sound.

### 2. Automated Test Suite
* **Run All Tests**:
  ```bash
  npm run test
  ```
  Ensure all 19 test suites pass without regression.

* **Run Shorts & Subtitle Pipeline Tests**:
  ```bash
  npx jest src/services/shorts.service.test.ts src/controllers/shorts.controller.test.ts src/cron/shortsClipWorker.test.ts src/utils/subtitleBurner.test.ts src/cron/worker.test.ts
  ```

### 3. Database Integrity & State Check
* If database schema was modified:
  ```bash
  npx prisma db push
  ```
  Ensure changes apply cleanly without wiping or dropping existing tables.

### 4. Manual / Smoke Testing CLI
* **Horizontal 16:9 Subtitle Burn Smoke Test**:
  ```bash
  npx tsx scripts/burn_subtitles.ts "storage/assets/project_<id>/stitched_video_1440p.mp4" --style youtube-box
  ```

* **Vertical 9:16 Shorts Subtitle Burn Smoke Test**:
  ```bash
  npx tsx scripts/burn_subtitles.ts "storage/assets/project_<id>/shorts/clip_1_raw_9x16.mp4" --aspect-ratio 9:16 --style shorts-box
  ```