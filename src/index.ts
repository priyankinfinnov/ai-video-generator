import express from "express";
import cors from "cors";
import { config } from "./config/env";
import { disconnectDb } from "./config/db";
import apiRoutes from "./routes/api.routes";
import { workerDaemon } from "./cron/worker";
import { shortsClipWorker } from "./cron/shortsClipWorker";
import { initTimestampLogger } from "./utils/logger";

// Enable automatic console timestamping for performance telemetry correlation
initTimestampLogger();

const app = express();
const port = config.PORT;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Mounting API Routes under /api
app.use("/api", apiRoutes);

// Health Check Route
app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    env: config.NODE_ENV,
  });
});

// Global Error Handler
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("[Global Error]:", err);
  res.status(500).json({ error: "Internal Server Error", message: err.message });
});

// Start Background Worker Daemons
workerDaemon.start();
shortsClipWorker.start();

// Start Server
const server = app.listen(port, () => {
  console.log(`[server]: Service running at http://localhost:${port}`);
  console.log(`[server]: Health check available at http://localhost:${port}/health`);
});

// Graceful Shutdown Handler
const gracefulShutdown = async () => {
  console.log("\n[server]: Shutting down gracefully...");
  
  // Stop background workers
  workerDaemon.stop();
  shortsClipWorker.stop();
  
  // Close express server connections
  server.close(() => {
    console.log("[server]: HTTP server closed.");
  });

  // Disconnect from PostgreSQL
  try {
    await disconnectDb();
    console.log("[server]: Database connections disconnected.");
  } catch (error) {
    console.error("[server]: Error disconnecting database:", error);
  }

  process.exit(0);
};

// Listen for termination signals
process.on("SIGINT", gracefulShutdown);
process.on("SIGTERM", gracefulShutdown);

export default app;
