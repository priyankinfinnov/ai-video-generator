/**
 * Main REST API Application Entry Point.
 * 
 * Note: Background cron and single-GPU worker daemons (WorkerDaemon, ShortsClipWorker)
 * have been decoupled into their own dedicated worker process (`src/worker.ts`).
 * 
 * To run the REST API:
 *   npm run dev:api (or npm run dev)
 * 
 * To run the Background Worker:
 *   npm run dev:worker
 */

import app, { server, gracefulShutdown } from "./server";

export { server, gracefulShutdown };
export default app;
