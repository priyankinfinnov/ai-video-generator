import { Request, Response, NextFunction } from "express";
import {
  createRateLimiter,
  MemoryRateLimitStore,
  getClientIp,
  generateRateLimitKey,
  authLoginLimiter,
  authSignupLimiter,
  authVerifyLimiter,
} from "./rateLimiter.middleware";

describe("Rate Limiter Middleware (src/middlewares/rateLimiter.middleware.ts)", () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let responseJson: jest.Mock;
  let responseStatus: jest.Mock;
  let responseSetHeader: jest.Mock;
  let nextFunction: NextFunction;

  beforeEach(() => {
    responseJson = jest.fn();
    responseStatus = jest.fn().mockReturnValue({ json: responseJson });
    responseSetHeader = jest.fn();
    mockRequest = {
      headers: {},
      socket: { remoteAddress: "192.168.1.100" } as unknown as Request["socket"],
    };
    Object.defineProperty(mockRequest, "ip", {
      value: "192.168.1.100",
      writable: true,
      configurable: true,
    });
    mockResponse = {
      status: responseStatus,
      json: responseJson,
      setHeader: responseSetHeader,
    };
    nextFunction = jest.fn();
    jest.clearAllMocks();
  });

  describe("MemoryRateLimitStore", () => {
    let store: MemoryRateLimitStore;

    beforeEach(() => {
      store = new MemoryRateLimitStore(10000);
    });

    afterEach(() => {
      store.destroy();
    });

    it("should start a new window on first hit and increment on subsequent hits", () => {
      const rec1 = store.increment("key1", 5000);
      expect(rec1.hits).toBe(1);
      expect(rec1.resetTime).toBeGreaterThan(Date.now());

      const rec2 = store.increment("key1", 5000);
      expect(rec2.hits).toBe(2);
      expect(rec2.resetTime).toBe(rec1.resetTime);
    });

    it("should reset key counter when window expires", () => {
      // Mock Date.now
      const originalNow = Date.now;
      let currentTime = 1000000;
      jest.spyOn(Date, "now").mockImplementation(() => currentTime);

      try {
        const rec1 = store.increment("key1", 5000);
        expect(rec1.hits).toBe(1);
        expect(rec1.resetTime).toBe(1005000);

        // Advance time past resetTime
        currentTime += 6000;

        const rec2 = store.increment("key1", 5000);
        expect(rec2.hits).toBe(1);
        expect(rec2.resetTime).toBe(1011000);
      } finally {
        Date.now = originalNow;
      }
    });

    it("should remove expired keys during cleanup and retain unexpired ones", () => {
      const originalNow = Date.now;
      let currentTime = 1000000;
      jest.spyOn(Date, "now").mockImplementation(() => currentTime);

      try {
        store.increment("expiredKey", 1000); // resets at 1001000
        store.increment("activeKey", 10000); // resets at 1010000

        expect(store.size()).toBe(2);

        currentTime += 2000; // now 1002000

        store.cleanup();

        expect(store.size()).toBe(1);
        expect(store.get("expiredKey")).toBeUndefined();
        expect(store.get("activeKey")).toBeDefined();
      } finally {
        Date.now = originalNow;
      }
    });

    it("should reset single key and reset all keys", () => {
      store.increment("keyA", 5000);
      store.increment("keyB", 5000);
      expect(store.size()).toBe(2);

      store.resetKey("keyA");
      expect(store.get("keyA")).toBeUndefined();
      expect(store.get("keyB")).toBeDefined();

      store.resetAll();
      expect(store.size()).toBe(0);
    });
  });

  describe("getClientIp", () => {
    it("should extract client IP from X-Forwarded-For if present (single IP)", () => {
      mockRequest.headers = { "x-forwarded-for": "203.0.113.195" };
      expect(getClientIp(mockRequest as Request)).toBe("203.0.113.195");
    });

    it("should extract the first client IP from comma-separated X-Forwarded-For", () => {
      mockRequest.headers = { "x-forwarded-for": "203.0.113.195, 70.41.3.18, 150.172.238.178" };
      expect(getClientIp(mockRequest as Request)).toBe("203.0.113.195");
    });

    it("should fall back to req.ip if X-Forwarded-For is missing", () => {
      mockRequest.headers = {};
      Object.defineProperty(mockRequest, "ip", { value: "192.168.1.50", writable: true, configurable: true });
      expect(getClientIp(mockRequest as Request)).toBe("192.168.1.50");
    });

    it("should fall back to socket address if req.ip is undefined", () => {
      mockRequest.headers = {};
      Object.defineProperty(mockRequest, "ip", { value: undefined, writable: true, configurable: true });
      mockRequest.socket = { remoteAddress: "10.0.0.1" } as unknown as Request["socket"];
      expect(getClientIp(mockRequest as Request)).toBe("10.0.0.1");
    });
  });

  describe("generateRateLimitKey", () => {
    it("should generate key with strategy: ip", () => {
      Object.defineProperty(mockRequest, "ip", { value: "127.0.0.1", writable: true, configurable: true });
      const key = generateRateLimitKey(mockRequest as Request, "ip", "prefix:");
      expect(key).toBe("prefix:ip:127.0.0.1");
    });

    it("should generate key with strategy: user using req.user.id", () => {
      mockRequest.user = { id: 42, email: "test@example.com", name: "Test", teamId: 1, isEnabled: true, isVerified: true, phoneNumber: null };
      const key = generateRateLimitKey(mockRequest as Request, "user", "rl:");
      expect(key).toBe("rl:user:42");
    });

    it("should fall back to user:anonymous with strategy: user when req.user is absent", () => {
      mockRequest.user = undefined;
      const key = generateRateLimitKey(mockRequest as Request, "user", "rl:");
      expect(key).toBe("rl:user:anonymous");
    });

    it("should generate key with strategy: userOrIp using user id when present", () => {
      mockRequest.user = { id: 99, email: "test@example.com", name: "Test", teamId: 1, isEnabled: true, isVerified: true, phoneNumber: null };
      const key = generateRateLimitKey(mockRequest as Request, "userOrIp", "rl:");
      expect(key).toBe("rl:user:99");
    });

    it("should fall back to IP with strategy: userOrIp when user is unauthenticated", () => {
      mockRequest.user = undefined;
      Object.defineProperty(mockRequest, "ip", { value: "10.10.10.10", writable: true, configurable: true });
      const key = generateRateLimitKey(mockRequest as Request, "userOrIp", "rl:");
      expect(key).toBe("rl:ip:10.10.10.10");
    });
  });

  describe("createRateLimiter middleware", () => {
    let testStore: MemoryRateLimitStore;

    beforeEach(() => {
      testStore = new MemoryRateLimitStore(60000);
    });

    afterEach(() => {
      testStore.destroy();
    });

    it("should allow requests under the limit and set RateLimit headers", () => {
      const limiter = createRateLimiter(
        {
          windowMs: 60 * 1000,
          max: 5,
          strategy: "ip",
        },
        testStore
      );

      limiter(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(nextFunction).toHaveBeenCalled();
      expect(responseSetHeader).toHaveBeenCalledWith("X-RateLimit-Limit", "5");
      expect(responseSetHeader).toHaveBeenCalledWith("X-RateLimit-Remaining", "4");
      expect(responseSetHeader).toHaveBeenCalledWith("X-RateLimit-Reset", expect.any(String));
      expect(responseStatus).not.toHaveBeenCalled();
    });

    it("should block requests exceeding the max limit with HTTP 429 and standard error response", () => {
      const limiter = createRateLimiter(
        {
          windowMs: 60 * 1000,
          max: 2,
          strategy: "ip",
          message: "Too many attempts, slow down!",
        },
        testStore
      );

      // 1st request -> OK
      limiter(mockRequest as Request, mockResponse as Response, nextFunction);
      expect(nextFunction).toHaveBeenCalledTimes(1);

      // 2nd request -> OK
      limiter(mockRequest as Request, mockResponse as Response, nextFunction);
      expect(nextFunction).toHaveBeenCalledTimes(2);

      // 3rd request -> Limit Exceeded
      limiter(mockRequest as Request, mockResponse as Response, nextFunction);
      expect(nextFunction).toHaveBeenCalledTimes(2); // Not called again
      expect(responseStatus).toHaveBeenCalledWith(429);
      expect(responseSetHeader).toHaveBeenCalledWith("Retry-After", expect.any(String));
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({
          error: "Too Many Requests",
          message: "Too many attempts, slow down!",
          statusCode: 429,
          details: expect.objectContaining({
            limit: 2,
            current: 3,
            retryAfterSeconds: expect.any(Number),
          }),
        })
      );
    });

    it("should isolate limits per endpoint using prefix or different stores", () => {
      const loginLimiter = createRateLimiter(
        { windowMs: 60000, max: 2, prefix: "login:" },
        testStore
      );
      const signupLimiter = createRateLimiter(
        { windowMs: 60000, max: 2, prefix: "signup:" },
        testStore
      );

      // Make 2 requests to login limiter -> limit reached
      loginLimiter(mockRequest as Request, mockResponse as Response, nextFunction);
      loginLimiter(mockRequest as Request, mockResponse as Response, nextFunction);
      expect(nextFunction).toHaveBeenCalledTimes(2);

      // Signup limiter should still have fresh window
      signupLimiter(mockRequest as Request, mockResponse as Response, nextFunction);
      expect(nextFunction).toHaveBeenCalledTimes(3);
    });

    it("should rate limit by userId when strategy: user is configured", () => {
      const userLimiter = createRateLimiter(
        { windowMs: 60000, max: 2, strategy: "user" },
        testStore
      );

      const user1Req = { ...mockRequest, user: { id: 1 } } as unknown as Request;
      const user2Req = { ...mockRequest, user: { id: 2 } } as unknown as Request;

      // User 1 uses all 2 requests
      userLimiter(user1Req, mockResponse as Response, nextFunction);
      userLimiter(user1Req, mockResponse as Response, nextFunction);
      expect(nextFunction).toHaveBeenCalledTimes(2);

      // User 1 3rd request -> 429
      userLimiter(user1Req, mockResponse as Response, nextFunction);
      expect(responseStatus).toHaveBeenCalledWith(429);

      // User 2 should NOT be blocked
      responseStatus.mockClear();
      userLimiter(user2Req, mockResponse as Response, nextFunction);
      expect(nextFunction).toHaveBeenCalledTimes(3);
      expect(responseStatus).not.toHaveBeenCalledWith(429);
    });

    it("should honor skip function when provided", () => {
      const limiter = createRateLimiter(
        {
          windowMs: 60000,
          max: 1,
          skip: (req) => req.headers["x-internal-service"] === "true",
        },
        testStore
      );

      mockRequest.headers = { "x-internal-service": "true" };

      limiter(mockRequest as Request, mockResponse as Response, nextFunction);
      limiter(mockRequest as Request, mockResponse as Response, nextFunction);
      limiter(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(nextFunction).toHaveBeenCalledTimes(3);
      expect(responseStatus).not.toHaveBeenCalled();
    });

    it("should support custom keyGenerator", () => {
      const limiter = createRateLimiter(
        {
          windowMs: 60000,
          max: 1,
          keyGenerator: (req) => `tenant:${req.headers["x-custom-tenant"]}`,
        },
        testStore
      );

      mockRequest.headers = { "x-custom-tenant": "alpha" };
      limiter(mockRequest as Request, mockResponse as Response, nextFunction);
      expect(nextFunction).toHaveBeenCalledTimes(1);

      limiter(mockRequest as Request, mockResponse as Response, nextFunction);
      expect(responseStatus).toHaveBeenCalledWith(429);
    });
  });

  describe("Pre-configured Limiters", () => {
    it("should export authLoginLimiter, authSignupLimiter, and authVerifyLimiter", () => {
      expect(authLoginLimiter).toBeDefined();
      expect(typeof authLoginLimiter).toBe("function");
      expect(authSignupLimiter).toBeDefined();
      expect(typeof authSignupLimiter).toBe("function");
      expect(authVerifyLimiter).toBeDefined();
      expect(typeof authVerifyLimiter).toBe("function");
    });
  });
});
