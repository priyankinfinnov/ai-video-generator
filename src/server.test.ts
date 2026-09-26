import { app } from "./server";
import { workerDaemon } from "./cron/worker";
import { shortsClipWorker } from "./cron/shortsClipWorker";
import { EventEmitter } from "events";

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

  it("should route /api requests to mounted router", (done) => {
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
      if (chunk) {
        const body = JSON.parse(String(chunk));
        expect(Array.isArray(body)).toBe(true);
      }
      expect(resAny.statusCode).toBe(200);
      done();
    };

    app(req, res);
  });
});
