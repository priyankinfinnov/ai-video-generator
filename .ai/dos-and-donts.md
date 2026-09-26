# Coding Standards: Do's and Don'ts

## DO's
- **DO** use **CodeGraph** (`codegraph_explore` MCP tool or CLI `codegraph explore` / `query` / `callers` / `impact`) as the first step when planning tasks, searching for code functions, understanding architecture, or tracing call hierarchies before modifying files.
- **DO** write unit tests in `*.test.ts` alongside every new service, controller, utility, or worker.
- **DO** pull all AI service URLs, API keys, and model identifiers (`LEMONADE_API_URL`, `LEMONADE_API_KEY`, `LLM_MODEL`, `TTS_MODEL`, `TTS_API_URL`, `IMAGEGEN_MODEL`, `COMFYUI_API_URL`) dynamically from `config` / environment variables (`src/config/env.ts`).
- **DO** ensure all Prisma/SQL migrations and database schema updates are executed safely and non-destructively (`npx prisma db push` without wipe flags) so that existing database data is preserved without loss.
- **DO** enforce even-pixel dimensions and even crop offsets in FFmpeg `crop` filter expressions (e.g. `2*trunc(ih*9/32)` and `2*trunc((iw-ow)/4)`) to prevent YUV420p chroma subsampling corruption and encoder crashes.
- **DO** use vertical canvas dimensions (`PlayResX: 1080, PlayResY: 1920`) and mobile safe-zone vertical margins (`marginV: 440`) when rendering subtitles for 9:16 Shorts and Reels, keeping captions safely above platform UI overlays (channel name, caption, sound title, like/share buttons).
- **DO** decouple heavy GPU phases from CPU-bound tasks: execute LLM candidate discovery and verification in `WorkerDaemon` under `gpuCoordinator.ensurePhaseEnvironment("LLM")`, while executing FFmpeg segment carving and subtitle burning in `ShortsClipWorker` on CPU threads without locking GPU VRAM.
- **DO** maintain strict non-destructive file operations: store generated vertical clips and subtitles in `storage/assets/project_<id>/shorts/` while preserving long-form master videos (`stitched_video_1440p.mp4`, `stitched_video.mp4`) completely untouched.
- **DO** auto-recover stuck tasks: enforce timeout thresholds (>10 minutes) for background tasks stuck in progress states (`CARVING_IN_PROGRESS`, `BURNING_SUBTITLES_IN_PROGRESS`) and retry failed items with backoff cooldowns.
- **DO** enforce team multi-tenancy verification on all non-user APIs: require `teamId` in request body/query/headers, verify that the authenticated user belongs to that team (`requireTeamAccess`), and filter/validate that target entities (`persona`, `project`, `shortsProject`, `shortsClip`) belong to that `teamId` before reading or mutating data.
- **DO** maintain the decoupled dual-service architecture: keep the REST API server (`src/server.ts`, port 6001, `npm run dev:api`) lightweight and stateless, running long-running model generations, upscaling, and background queues exclusively in the background worker server (`src/worker.ts`, port 6002, `npm run dev:worker`).
- **DO** use CPU content-aware smart reframing (`scripts/smart_reframe.py` with YuNet face tracking with 15% bounding box padding, 2% deadband stabilization, `DOUBLE_SPLIT` two-up split screen, and `BLUR_STACK`) for 9:16 vertical shorts conversion, falling back to centered crop if vision models are absent.
- **DO** standardize all REST API error responses using `sendApiError(res, statusCode, message, options?)` (`src/utils/errors.ts`) ensuring every failure returns uniform `{ error, message, statusCode, details? }`, and protect sensitive endpoints with configurable in-memory rate limiting (`createRateLimiter`).

## DON'Ts
- **DON'T** perform blind, token-expensive multi-file text grep and read loops across the codebase when CodeGraph can return precise AST symbol definitions and call paths in a single query.
- **DON'T** introduce new npm dependencies without explicit user confirmation.
- **DON'T** start background worker loops or daemons (`WorkerDaemon`, `ShortsClipWorker`) inside `src/server.ts` or during HTTP request handling.
- **DON'T** hardcode server ports — always read `config.PORT` (default 6001) and `config.WORKER_PORT` (default 6002).
- **DON'T** store secrets or hardcode configuration in code — always pull from environment variables (`config` in `src/config/env.ts`). Never hardcode values for `LEMONADE_API_URL`, `LEMONADE_API_KEY`, `LLM_MODEL`, `TTS_MODEL`, `TTS_API_URL`, or `IMAGEGEN_MODEL`.
- **DON'T** run destructive database migration or sync commands (such as `npx prisma db push --force-reset` or table drops) that result in data loss.
- **DON'T** apply 16:9 ASS subtitles (`PlayResX: 1920, PlayResY: 1080`) directly onto 9:16 vertical video without specifying `aspectRatio: "9:16"` — doing so causes severe $0.56\times$ horizontal squishing and $1.78\times$ vertical stretching.
- **DON'T** place subtitles in the bottom 25% (under 400px from bottom) or top 15% of vertical video on Shorts/Reels where native app buttons, progress bars, and header icons will obscure them.
- **DON'T** use odd pixel numbers in FFmpeg crop coordinates (e.g. `(iw-ow)/2`), which triggers invalid chroma alignment errors in YUV420p.
- **DON'T** hold single-GPU locks during long-running CPU video operations like FFmpeg encoding or audio extraction.
- **DON'T** overwrite or mutate the original input video during subtitle burning or segment carving; always produce a separate output file.
- **DON'T** expose or mutate any team-scoped resource without validating that the authenticated user has verified access to that resource's `teamId`.
- **DON'T** send unstandardized or ad-hoc error responses like `{ msg: "..." }` or raw strings; always use `sendApiError()` or throw `ApiError`.