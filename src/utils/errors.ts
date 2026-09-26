import { Response } from "express";

/**
 * Standardized REST API error response body.
 * Every error response across the entire REST API adheres to this uniform structure.
 */
export interface StandardErrorResponse {
  error: string; // Standard error category/title (e.g. "Bad Request", "Unauthorized", "Forbidden", "Not Found", "Conflict", "Too Many Requests", "Internal Server Error", "Validation Error")
  message: string; // Descriptive human-readable explanation
  statusCode: number; // HTTP status code
  details?: unknown; // Optional structured details (e.g. validation issues or rate limit metadata)
}

/**
 * Maps standard HTTP status codes to conventional error titles.
 */
export const HTTP_STATUS_TITLES: Record<number, string> = {
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  409: "Conflict",
  422: "Unprocessable Entity",
  429: "Too Many Requests",
  500: "Internal Server Error",
};

export interface SendApiErrorOptions {
  error?: string;
  details?: unknown;
}

/**
 * Sends a standardized JSON error response.
 *
 * @param res Express Response object
 * @param statusCode HTTP status code (400, 401, 403, 404, 409, 429, 500, etc.)
 * @param message Human-readable descriptive error message
 * @param options Optional overrides for error title and structured details
 */
export function sendApiError(
  res: Response,
  statusCode: number,
  message: string,
  options?: SendApiErrorOptions
): Response {
  const errorTitle = options?.error || HTTP_STATUS_TITLES[statusCode] || "Error";

  const body: StandardErrorResponse = {
    error: errorTitle,
    message,
    statusCode,
  };

  if (options?.details !== undefined) {
    body.details = options.details;
  }

  return res.status(statusCode).json(body);
}

/**
 * Application error class that carries HTTP status code and optional details.
 */
export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly errorTitle: string;
  public readonly details?: unknown;

  constructor(statusCode: number, message: string, options?: SendApiErrorOptions) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.errorTitle = options?.error || HTTP_STATUS_TITLES[statusCode] || "Error";
    this.details = options?.details;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}
