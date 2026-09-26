import { Request, Response, NextFunction } from "express";
import { ApiError, sendApiError } from "../utils/errors";

/**
 * Global Express error handling middleware.
 * Catches any unhandled errors or next(err) and formats them into the standard error response.
 */
export function globalErrorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  console.error("[REST API Global Error]:", err);

  if (err instanceof ApiError) {
    sendApiError(res, err.statusCode, err.message, {
      error: err.errorTitle,
      details: err.details,
    });
    return;
  }

  const message = err instanceof Error ? err.message : "Internal Server Error";
  sendApiError(res, 500, message, { error: "Internal Server Error" });
}

/**
 * 404 handler for unmatched routes.
 */
export function notFoundHandler(req: Request, res: Response): void {
  sendApiError(res, 404, `Cannot ${req.method} ${req.originalUrl || req.url}`, {
    error: "Not Found",
  });
}
