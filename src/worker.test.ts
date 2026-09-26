import { startWorker, gracefulWorkerShutdown } from "./worker";
import { workerDaemon } from "./cron/worker";
import { shortsClipWorker } from "./cron/shortsClipWorker";
import { prisma, disconnectDb } from "./config/db";

jest.mock("./cron/worker", () => ({
  workerDaemon: {
    start: jest.fn(),
    stop: jest.fn(),
    getIsRunning: jest.fn().mockReturnValue(true),
    getIsProcessing: jest.fn().mockReturnValue(false),
  },
}));

jest.mock("./cron/shortsClipWorker", () => ({
  shortsClipWorker: {
    start: jest.fn(),
    stop: jest.fn(),
    getIsRunning: jest.fn().mockReturnValue(true),
    getIsProcessing: jest.fn().mockReturnValue(false),
  },
}));

jest.mock("./cron/gpuCoordinator", () => ({
  gpuCoordinator: {
    getCurrentPhase: jest.fn().mockReturnValue("LLM"),
  },
}));

jest.mock("./config/db", () => ({
  prisma: {
    $connect: jest.fn().mockResolvedValue(undefined),
  },
  disconnectDb: jest.fn().mockResolvedValue(undefined),
}));

describe("Worker Server (src/worker.ts)", () => {
  const originalExit = process.exit;

  beforeEach(() => {
    jest.clearAllMocks();
    // Prevent process.exit from terminating the test runner
    process.exit = jest.fn() as unknown as typeof process.exit;
  });

  afterAll(() => {
    process.exit = originalExit;
  });

  it("should connect to database and start worker daemons during startup", async () => {
    await startWorker();

    expect(prisma.$connect).toHaveBeenCalledTimes(1);
    expect(workerDaemon.start).toHaveBeenCalledTimes(1);
    expect(shortsClipWorker.start).toHaveBeenCalledTimes(1);
  });

  it("should stop workers and disconnect database during graceful shutdown", async () => {
    await gracefulWorkerShutdown();

    expect(workerDaemon.stop).toHaveBeenCalledTimes(1);
    expect(shortsClipWorker.stop).toHaveBeenCalledTimes(1);
    expect(disconnectDb).toHaveBeenCalledTimes(1);
    expect(process.exit).toHaveBeenCalledWith(0);
  });
});
