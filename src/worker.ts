import http from "http";
import express from "express";
import { config } from "./config/env";
import { prisma, disconnectDb } from "./config/db";
import { workerDaemon } from "./cron/worker";
import { shortsClipWorker } from "./cron/shortsClipWorker";
import { automationWorker } from "./cron/automationWorker";
import { gpuCoordinator } from "./cron/gpuCoordinator";
import { initTimestampLogger } from "./utils/logger";

// Enable automatic console timestamping for worker telemetry correlation
initTimestampLogger();

console.log("==================================================================");
console.log("🚀 [Worker Server]: Initializing Dedicated Background Worker Daemon");
console.log("==================================================================");

let healthServer: http.Server | null = null;
let isShuttingDown = false;

/**
 * Initializes and starts the worker health check server for observability and container probes.
 */
const startWorkerHealthServer = (): http.Server | null => {
  if (!config.ENABLE_WORKER_HEALTH_SERVER) {
    console.log("[Worker Server]: Worker HTTP health server is disabled by configuration.");
    return null;
  }

  const app = express();
  const port = config.WORKER_PORT;

  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "worker",
      uptime: Math.round(process.uptime()),
      gpuPhase: gpuCoordinator.getCurrentPhase(),
      workerDaemon: {
        running: workerDaemon.getIsRunning(),
        processing: workerDaemon.getIsProcessing(),
      },
      shortsClipWorker: {
        running: shortsClipWorker.getIsRunning(),
        processing: shortsClipWorker.getIsProcessing(),
      },
      automationWorker: {
        running: automationWorker.getIsRunning(),
        processing: automationWorker.getIsProcessing(),
      },
      timestamp: new Date().toISOString(),
    });
  });

  const server = app.listen(port, () => {
    console.log(`[Worker Server]: Health endpoint listening at http://localhost:${port}/health`);
  });

  server.on("error", (err: NodeJS.ErrnoException) => {
    if (err.code === "EADDRINUSE") {
      console.warn(`[Worker Server]: Port ${port} is in use; worker running in headless mode without health server.`);
    } else {
      console.error("[Worker Server]: Health server error:", err);
    }
  });

  return server;
};

/**
 * Main worker startup sequence.
 */
export const startWorker = async (): Promise<void> => {
  try {
    // 1. Verify PostgreSQL Database connectivity
    console.log("[Worker Server]: Connecting to PostgreSQL database...");
    await prisma.$connect();
    console.log("[Worker Server]: Database connection established successfully.");

    // 2. Start Primary 7-Phase Single-GPU Video Generation Pipeline Worker
    console.log("[Worker Server]: Starting WorkerDaemon (Single-GPU Coordinator & Pipeline Loop)...");
    workerDaemon.start();

    // 3. Start Dedicated 9:16 Shorts Carving & Subtitle Burning Worker
    console.log("[Worker Server]: Starting ShortsClipWorker (9:16 Vertical Video Carving Loop)...");
    shortsClipWorker.start();

    // 4. Start 5-Minute Social Media Automation Worker Daemon
    console.log("[Worker Server]: Starting AutomationWorker (5-Minute Social Media Publishing Loop)...");
    automationWorker.start();

    // 5. Start Health Telemetry Server
    healthServer = startWorkerHealthServer();

    console.log("==================================================================");
    console.log("✅ [Worker Server]: All background workers active and polling for jobs.");
    console.log("==================================================================");
  } catch (error) {
    console.error("[Worker Server]: Fatal error during worker startup:", error);
    process.exit(1);
  }
};

/**
 * Graceful shutdown sequence for worker process.
 */
export const gracefulWorkerShutdown = async (): Promise<void> => {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log("\n[Worker Server]: Graceful shutdown initiated...");

  // 1. Stop background polling daemons
  console.log("[Worker Server]: Stopping WorkerDaemon polling loop...");
  workerDaemon.stop();

  console.log("[Worker Server]: Stopping ShortsClipWorker polling loop...");
  shortsClipWorker.stop();

  console.log("[Worker Server]: Stopping AutomationWorker polling loop...");
  automationWorker.stop();

  // 2. Close health check HTTP server if active
  if (healthServer) {
    await new Promise<void>((resolve) => {
      healthServer?.close(() => {
        console.log("[Worker Server]: Worker health server closed.");
        resolve();
      });
    });
  }

  // 3. Disconnect PostgreSQL database
  try {
    await disconnectDb();
    console.log("[Worker Server]: Database connections disconnected.");
  } catch (error) {
    console.error("[Worker Server]: Error disconnecting database:", error);
  }

  console.log("[Worker Server]: Shutdown complete. Exiting process.");
  process.exit(0);
};

// Listen for process termination signals
process.on("SIGINT", gracefulWorkerShutdown);
process.on("SIGTERM", gracefulWorkerShutdown);

// Self-start if invoked as main module
if (require.main === module || !process.env.JEST_WORKER_ID) {
  startWorker().catch((err) => {
    console.error("[Worker Server]: Uncaught startup failure:", err);
    process.exit(1);
  });
}
