import { shortsClipWorker } from "./shortsClipWorker";
import { prisma } from "../config/db";
import { shortsService } from "../services/shorts.service";
import { ShortsClipStatus } from "@prisma/client";

jest.mock("../config/db", () => ({
  prisma: {
    shortsClip: {
      findFirst: jest.fn(),
      update: jest.fn(),
    },
  },
}));

jest.mock("../services/shorts.service", () => ({
  shortsService: {
    carveAndStitchClip: jest.fn(),
  },
}));

describe("ShortsClipWorker", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should return false if no pending clips are found", async () => {
    (prisma.shortsClip.findFirst as jest.Mock)
      .mockResolvedValueOnce(null) // no stuck clip
      .mockResolvedValueOnce(null); // no pending clip

    const result = await shortsClipWorker.processTick();
    expect(result).toBe(false);
    expect(shortsService.carveAndStitchClip).not.toHaveBeenCalled();
  });

  it("should process a pending clip and call shortsService.carveAndStitchClip", async () => {
    const mockClip = {
      id: 15,
      shortsProjectId: 3,
      title: "Test Clip",
      status: ShortsClipStatus.PENDING,
    };

    (prisma.shortsClip.findFirst as jest.Mock)
      .mockResolvedValueOnce(null) // no stuck clip
      .mockResolvedValueOnce(mockClip); // pending clip

    (shortsService.carveAndStitchClip as jest.Mock).mockResolvedValue({
      ...mockClip,
      status: ShortsClipStatus.COMPLETED,
    });

    const result = await shortsClipWorker.processTick();
    expect(result).toBe(true);
    expect(shortsService.carveAndStitchClip).toHaveBeenCalledWith(15);
  });

  it("should recover stuck clips and reset them to PENDING", async () => {
    const stuckClip = {
      id: 20,
      shortsProjectId: 4,
      status: ShortsClipStatus.CARVING_IN_PROGRESS,
      retryCount: 0,
    };

    (prisma.shortsClip.findFirst as jest.Mock)
      .mockResolvedValueOnce(stuckClip) // stuck clip
      .mockResolvedValueOnce(null); // no pending clip

    await shortsClipWorker.processTick();

    expect(prisma.shortsClip.update).toHaveBeenCalledWith({
      where: { id: 20 },
      data: {
        status: ShortsClipStatus.PENDING,
        retryCount: 1,
      },
    });
  });
});
