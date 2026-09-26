import path from "path";
import http from "http";
import express from "express";
import cors from "cors";
import { config } from "./config/env";
import { disconnectDb } from "./config/db";
import apiRoutes from "./routes/api.routes";
import { initTimestampLogger } from "./utils/logger";

import { globalErrorHandler, notFoundHandler } from "./middlewares/errorHandler.middleware";

// Enable automatic console timestamping for API logging and correlation
initTimestampLogger();

const app = express();

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve storage directory statically for media assets
app.use("/storage", express.static(path.resolve("storage")));

// Mounting API Routes under /api
app.use("/api", apiRoutes);

// Swagger Documentation Redirect
app.get("/docs", (_req, res) => {
  res.redirect("/api/docs");
});

// Health Check Route
app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "api",
    timestamp: new Date().toISOString(),
    env: config.NODE_ENV,
  });
});

// 404 Not Found Handler
app.use(notFoundHandler);

// Global Error Handler
app.use(globalErrorHandler);

let server: http.Server | null = null;

/**
 * Starts the REST API HTTP server on the configured port.
 */
export const startServer = (port: number = config.PORT): http.Server => {
  if (server && server.listening) {
    return server;
  }
  server = app.listen(port, () => {
    console.log(`[api-server]: REST API service running at http://localhost:${port}`);
    console.log(`[api-server]: Health check available at http://localhost:${port}/health`);
  });
  return server;
};

/**
 * Returns the active HTTP server instance, if running.
 */
export const getServer = (): http.Server | null => server;

// Graceful Shutdown Handler
export const gracefulShutdown = async (): Promise<void> => {
  console.log("\n[api-server]: Shutting down gracefully...");

  if (server && server.listening) {
    await new Promise<void>((resolve) => {
      server?.close(() => {
        console.log("[api-server]: HTTP server closed.");
        resolve();
      });
    });
  }

  // Disconnect from PostgreSQL
  try {
    await disconnectDb();
    console.log("[api-server]: Database connections disconnected.");
  } catch (error) {
    console.error("[api-server]: Error disconnecting database:", error);
  }

  process.exit(0);
};

// Listen for termination signals
process.on("SIGINT", gracefulShutdown);
process.on("SIGTERM", gracefulShutdown);

// Start automatically when run directly in dev/production (not in unit tests)
if (process.env.NODE_ENV !== "test" && !process.env.JEST_WORKER_ID) {
  startServer(config.PORT);
}

export { app, server };
export default app;
