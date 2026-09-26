import { app } from "./server";
import { workerDaemon } from "./cron/worker";
import { shortsClipWorker } from "./cron/shortsClipWorker";
import { EventEmitter } from "events";
import { personaService } from "./services/persona.service";

jest.mock("./cron/worker", () => ({
  workerDaemon: {
    start: jest.fn(),
    stop: jest.fn(),
    getIsRunning: jest.fn().mockReturnValue(false),
    getIsProcessing: jest.fn().mockReturnValue(false),
  },
}));

jest.mock("./cron/shortsClipWorker", () => ({
  shortsClipWorker: {
    start: jest.fn(),
    stop: jest.fn(),
    getIsRunning: jest.fn().mockReturnValue(false),
    getIsProcessing: jest.fn().mockReturnValue(false),
  },
}));

jest.mock("./services/persona.service", () => ({
  personaService: {
    listPersonas: jest.fn().mockResolvedValue([]),
  },
}));

jest.mock("./middlewares/auth.middleware", () => ({
  authenticateJwt: (
    req: { headers?: Record<string, string>; user?: unknown },
    res: { status: (code: number) => { json: (data: unknown) => void } },
    next: () => void
  ) => {
    const authHeader = req.headers?.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    req.user = {
      id: 1,
      email: "admin@system.local",
      name: "Admin",
      isEnabled: true,
      isVerified: true,
      teamId: 1,
    };
    next();
  },
}));

jest.mock("./middlewares/team.middleware", () => ({
  requireTeamAccess: (
    req: { teamId?: number; query?: Record<string, unknown>; body?: Record<string, unknown> },
    _res: unknown,
    next: () => void
  ) => {
    req.teamId = 1;
    next();
  },
  extractTeamId: () => ({ teamId: 1 }),
  hasTeamAccess: jest.fn().mockResolvedValue(true),
}));

describe("REST API Server (src/server.ts)", () => {
  it("should NOT start background worker daemons when initialized", () => {
    expect(workerDaemon.start).not.toHaveBeenCalled();
    expect(shortsClipWorker.start).not.toHaveBeenCalled();
  });

  it("should handle GET /health with service: api and status: ok", (done) => {
    const req = {
      method: "GET",
      url: "/health",
      headers: {},
    } as unknown as Parameters<typeof app>[0];

    const res = new EventEmitter() as unknown as Parameters<typeof app>[1];
    const resAny = res as unknown as Record<string, unknown>;
    resAny.statusCode = 200;
    resAny.setHeader = jest.fn();
    resAny.getHeader = jest.fn();
    resAny.end = (chunk?: unknown) => {
      if (chunk) {
        const body = JSON.parse(String(chunk));
        expect(body.status).toBe("ok");
        expect(body.service).toBe("api");
        expect(body.timestamp).toBeDefined();
        expect(body.env).toBeDefined();
      }
      done();
    };

    app(req, res);
  });

  it("should serve public Swagger documentation at /api/docs.json", (done) => {
    const req = {
      method: "GET",
      url: "/api/docs.json",
      headers: {},
    } as unknown as Parameters<typeof app>[0];

    const res = new EventEmitter() as unknown as Parameters<typeof app>[1];
    const resAny = res as unknown as Record<string, unknown>;
    resAny.statusCode = 200;
    resAny.setHeader = jest.fn();
    resAny.getHeader = jest.fn();
    resAny.end = (chunk?: unknown) => {
      if (chunk) {
        const body = JSON.parse(String(chunk));
        expect(body.openapi).toBe("3.0.3");
        expect(body.info.title).toContain("AI Video Generator");
      }
      expect(resAny.statusCode).toBe(200);
      done();
    };

    app(req, res);
  });

  it("should return 401 when accessing protected /api routes without token", (done) => {
    const req = {
      method: "GET",
      url: "/api/personas",
      headers: {},
    } as unknown as Parameters<typeof app>[0];

    const res = new EventEmitter() as unknown as Parameters<typeof app>[1];
    const resAny = res as unknown as Record<string, unknown>;
    resAny.statusCode = 200;
    resAny.setHeader = jest.fn();
    resAny.getHeader = jest.fn();
    resAny.end = (chunk?: unknown) => {
      expect(resAny.statusCode).toBe(401);
      if (chunk) {
        const body = JSON.parse(String(chunk));
        expect(body.error).toBe("Unauthorized");
      }
      done();
    };

    app(req, res);
  });

  it("should route authenticated /api requests to mounted router with pagination", (done) => {
    (personaService.listPersonas as jest.Mock).mockResolvedValue([]);

    const req = {
      method: "GET",
      url: "/api/personas?teamId=1",
      headers: {
        authorization: "Bearer mock-test-token",
        "x-team-id": "1",
      },
      query: { teamId: "1" },
    } as unknown as Parameters<typeof app>[0];

    const res = new EventEmitter() as unknown as Parameters<typeof app>[1];
    const resAny = res as unknown as Record<string, unknown>;
    resAny.statusCode = 200;
    resAny.setHeader = jest.fn();
    resAny.getHeader = jest.fn();
    resAny.end = (chunk?: unknown) => {
      if (chunk) {
        const body = JSON.parse(String(chunk));
        expect(body.data).toBeDefined();
        expect(Array.isArray(body.data)).toBe(true);
        expect(body.pagination).toBeDefined();
      }
      expect(resAny.statusCode).toBe(200);
      done();
    };

    app(req, res);
  });
});
