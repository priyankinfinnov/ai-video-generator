import { Request, Response, NextFunction } from "express";
import { sendApiError } from "../utils/errors";

export type RateLimitStrategy = "ip" | "user" | "userOrIp";

export interface RateLimitRecord {
  hits: number;
  resetTime: number; // Millisecond timestamp when the current window expires
}

/**
 * In-memory storage for tracking rate limit hits per key with automatic garbage collection.
 */
export class MemoryRateLimitStore {
  private store: Map<string, RateLimitRecord> = new Map();
  private cleanupInterval: NodeJS.Timeout | null = null;

  constructor(cleanupIntervalMs: number = 60 * 1000) {
    this.cleanupInterval = setInterval(() => {
      this.cleanup();
    }, cleanupIntervalMs);

    // Unref timer so it doesn't prevent Node.js from exiting cleanly (e.g. in test suites)
    if (this.cleanupInterval.unref) {
      this.cleanupInterval.unref();
    }
  }

  /**
   * Increments the hit counter for the given key.
   * If the window has expired or key is new, starts a new window.
   */
  public increment(key: string, windowMs: number): RateLimitRecord {
    const now = Date.now();
    const existing = this.store.get(key);

    if (!existing || existing.resetTime <= now) {
      const resetTime = now + windowMs;
      const record: RateLimitRecord = { hits: 1, resetTime };
      this.store.set(key, record);
      return record;
    }

    existing.hits += 1;
    return existing;
  }

  /**
   * Retrieves the current record for a key, returning undefined if expired.
   */
  public get(key: string): RateLimitRecord | undefined {
    const record = this.store.get(key);
    if (!record) return undefined;
    if (record.resetTime <= Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    return record;
  }

  /**
   * Resets rate limit counter for a specific key.
   */
  public resetKey(key: string): void {
    this.store.delete(key);
  }

  /**
   * Clears all tracked rate limit records.
   */
  public resetAll(): void {
    this.store.clear();
  }

  /**
   * Removes all expired records from memory.
   */
  public cleanup(): void {
    const now = Date.now();
    for (const [key, record] of this.store.entries()) {
      if (record.resetTime <= now) {
        this.store.delete(key);
      }
    }
  }

  /**
   * Destroys the cleanup timer and clears the store.
   */
  public destroy(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    this.store.clear();
  }

  /**
   * Returns current count of entries in the store.
   */
  public size(): number {
    return this.store.size;
  }
}

/**
 * Extracts client IP address safely, checking X-Forwarded-For if available.
 */
export function getClientIp(req: Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (forwarded) {
    const firstIp = typeof forwarded === "string" ? forwarded.split(",")[0].trim() : forwarded[0]?.trim();
    if (firstIp) return firstIp;
  }
  return req.ip || req.socket?.remoteAddress || "127.0.0.1";
}

/**
 * Generates a rate limit key based on the configured strategy.
 */
export function generateRateLimitKey(
  req: Request,
  strategy: RateLimitStrategy = "ip",
  prefix: string = ""
): string {
  if (strategy === "user") {
    const userId = req.user?.id;
    return `${prefix}user:${userId ?? "anonymous"}`;
  }

  if (strategy === "userOrIp") {
    const userId = req.user?.id;
    if (userId) {
      return `${prefix}user:${userId}`;
    }
    return `${prefix}ip:${getClientIp(req)}`;
  }

  // Default "ip"
  return `${prefix}ip:${getClientIp(req)}`;
}

export interface RateLimitOptions {
  /** Time window in milliseconds (e.g. 15 * 60 * 1000 for 15 minutes) */
  windowMs: number;
  /** Maximum number of allowed requests per window */
  max: number;
  /** Key identification strategy: "ip" | "user" | "userOrIp" (default: "ip") */
  strategy?: RateLimitStrategy;
  /** Custom key generation function (overrides strategy if provided) */
  keyGenerator?: (req: Request) => string;
  /** Custom error message when rate limit is exceeded */
  message?: string;
  /** HTTP status code when rate limit is exceeded (default: 429) */
  statusCode?: number;
  /** Whether to send standard RateLimit-* headers (default: true) */
  standardHeaders?: boolean;
  /** Optional function to determine if rate limiting should be skipped for this request */
  skip?: (req: Request) => boolean;
  /** Namespace prefix for store keys (e.g. "rl:login:") */
  prefix?: string;
  /** Custom MemoryRateLimitStore instance (optional) */
  store?: MemoryRateLimitStore;
}

export interface RateLimiterMiddleware {
  (req: Request, res: Response, next: NextFunction): void;
  store: MemoryRateLimitStore;
  resetAll: () => void;
}

// Global default in-memory store shared across rate limiters unless custom store is supplied
export const defaultRateLimitStore = new MemoryRateLimitStore();

/**
 * Creates an Express rate limiting middleware configurable per endpoint.
 *
 * @param options Rate limit configuration options
 * @param customStore Optional custom memory store instance
 */
export function createRateLimiter(
  options: RateLimitOptions,
  customStore?: MemoryRateLimitStore
): RateLimiterMiddleware {
  const store = customStore || options.store || defaultRateLimitStore;
  const {
    windowMs,
    max,
    strategy = "ip",
    keyGenerator,
    message = "Too many requests, please try again later.",
    statusCode = 429,
    standardHeaders = true,
    skip,
    prefix = "",
  } = options;

  const middleware = (req: Request, res: Response, next: NextFunction): void => {
    if (skip && skip(req)) {
      next();
      return;
    }

    const key = keyGenerator ? keyGenerator(req) : generateRateLimitKey(req, strategy, prefix);
    const { hits, resetTime } = store.increment(key, windowMs);
    const now = Date.now();
    const remaining = Math.max(0, max - hits);
    const resetSeconds = Math.ceil(resetTime / 1000);
    const retryAfterSeconds = Math.max(1, Math.ceil((resetTime - now) / 1000));

    if (standardHeaders) {
      res.setHeader("X-RateLimit-Limit", max.toString());
      res.setHeader("X-RateLimit-Remaining", remaining.toString());
      res.setHeader("X-RateLimit-Reset", resetSeconds.toString());
    }

    if (hits > max) {
      res.setHeader("Retry-After", retryAfterSeconds.toString());
      sendApiError(res, statusCode, message, {
        error: "Too Many Requests",
        details: {
          limit: max,
          current: hits,
          retryAfterSeconds,
          resetTime: new Date(resetTime).toISOString(),
        },
      });
      return;
    }

    next();
  };

  middleware.store = store;
  middleware.resetAll = () => store.resetAll();

  return middleware;
}

// Pre-configured standard rate limiters for authentication endpoints

/**
 * Rate limiter for POST /api/auth/signup:
 * Allows 10 signup attempts per 15-minute window per IP.
 */
export const authSignupLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  strategy: "ip",
  prefix: "rl:auth:signup:",
  message: "Too many accounts created from this IP. Please try again after 15 minutes.",
});

/**
 * Rate limiter for POST /api/auth/login:
 * Allows 10 login attempts per 15-minute window per IP.
 */
export const authLoginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  strategy: "ip",
  prefix: "rl:auth:login:",
  message: "Too many login attempts from this IP. Please try again after 15 minutes.",
});

/**
 * Rate limiter for GET & POST /api/auth/verify:
 * Allows 20 verification requests per 15-minute window per IP.
 */
export const authVerifyLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  strategy: "ip",
  prefix: "rl:auth:verify:",
  message: "Too many email verification attempts from this IP. Please try again after 15 minutes.",
});
