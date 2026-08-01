import { workerDaemon } from "./worker";
import { prisma } from "../config/db";
import { ttsClient } from "../services/ai/tts.client";
import { imageGenClient } from "../services/ai/imagegen.client";
import { llmClient } from "../services/ai/llm.client";
import { PartAssetStatus, VideoProjectStatus } from "@prisma/client";
import { pipelineService } from "../services/pipeline.service";

// Mock services
jest.mock("../config/db", () => ({
  prisma: {
    videoPart: {
      findMany: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    },
    videoProject: {
      findMany: jest.fn(),
      updateMany: jest.fn(),
      update: jest.fn(),
    },
  },
}));

jest.mock("../config/env", () => ({
  config: {
    DATABASE_URL: "postgresql://localhost:5432",
    LEMONADE_API_URL: "http://localhost:13305/v1",
    LEMONADE_API_KEY: "mock-key",
    ASSET_STORE_DIR: "./storage/assets",
    EXPORT_BASE_DIR: "./storage/exports",
    CRON_INTERVAL: "* * * * *",
    NODE_ENV: "test",
    PORT: 3000
  }
}));

jest.mock("../services/ai/llm.client", () => ({
  llmClient: {
    rewriteTextForTts: jest.fn().mockImplementation((text: string) => Promise.resolve(`${text} [S2 Pro Formatted]`)),
    generateImagePrompt: jest.fn().mockImplementation((text: string) => Promise.resolve(`${text} [Image Prompt]`)),
  },
}));

jest.mock("../services/ai/tts.client", () => ({
  ttsClient: {
    generateAudio: jest.fn(),
  },
}));

jest.mock("../services/ai/imagegen.client", () => ({
  imageGenClient: {
    generateImage: jest.fn(),
  },
}));

jest.mock("../services/pipeline.service", () => ({
  pipelineService: {
    processPendingProject: jest.fn(),
  },
}));

describe("WorkerDaemon", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.videoProject.findMany as jest.Mock).mockResolvedValue([]);
    process.env.MOCK_AI = "true";
  });

  it("should process a pending part and transition its status successfully", async () => {
    const mockPart = {
      id: 201,
      projectId: 5,
      personaId: 1,
      sequenceNumber: 1,
      partText: "Testing worker ticks.",
      ttsText: null,
      imagePrompt: null,
      audioStatus: PartAssetStatus.PENDING,
      imageStatus: PartAssetStatus.PENDING,
      audioPath: null,
      imagePath: null,
      audioGenSec: null,
      imageGenSec: null,
      retryCount: 0,
      updatedAt: new Date(),
      project: {
        id: 5,
        persona: {
          referenceImages: ["ref.png"],
        },
      },
    };

    (prisma.videoPart.findMany as jest.Mock).mockResolvedValue([mockPart]);
    (prisma.videoPart.update as jest.Mock).mockResolvedValue(mockPart);
    (prisma.videoPart.count as jest.Mock)
      .mockResolvedValueOnce(2)  // total parts
      .mockResolvedValueOnce(1); // completed parts (not yet fully done)
    (llmClient.rewriteTextForTts as jest.Mock).mockResolvedValue("Testing worker ticks. [S2 Pro Formatted]");
    (llmClient.generateImagePrompt as jest.Mock).mockResolvedValue("Testing worker ticks. [Image Prompt]");
    (ttsClient.generateAudio as jest.Mock).mockResolvedValue(undefined);
    (imageGenClient.generateImage as jest.Mock).mockResolvedValue(undefined);

    await workerDaemon.processTick();

    // 1. Parent project should be set to generation in progress
    expect(prisma.videoProject.updateMany).toHaveBeenCalledWith({
      where: {
        id: 5,
        status: { notIn: [VideoProjectStatus.ASSET_GENERATION_IN_PROGRESS, VideoProjectStatus.COMPLETED, VideoProjectStatus.FAILED] }
      },
      data: { status: VideoProjectStatus.ASSET_GENERATION_IN_PROGRESS }
    });

    // 2. Part status is set to GENERATING
    expect(prisma.videoPart.update).toHaveBeenNthCalledWith(1, {
      where: { id: 201 },
      data: {
        audioStatus: PartAssetStatus.GENERATING,
        imageStatus: PartAssetStatus.GENERATING,
      }
    });

    // 3. Audio & Image generator clients are triggered with part text / image prompt and aud_001.mp3 and img_001.png
    expect(llmClient.rewriteTextForTts).not.toHaveBeenCalled();
    expect(llmClient.generateImagePrompt).toHaveBeenCalledWith("Testing worker ticks.");
    expect(ttsClient.generateAudio).toHaveBeenCalledWith("Testing worker ticks.", expect.stringContaining("aud_001.mp3"));
    expect(imageGenClient.generateImage).toHaveBeenCalledWith("Testing worker ticks. [Image Prompt]", ["ref.png"], expect.stringContaining("img_001.png"));

    // 4. Part status is set to COMPLETED and paths + ttsText + imagePrompt saved
    expect(prisma.videoPart.update).toHaveBeenNthCalledWith(2, {
      where: { id: 201 },
      data: {
        ttsText: "Testing worker ticks.",
        imagePrompt: "Testing worker ticks. [Image Prompt]",
        audioStatus: PartAssetStatus.COMPLETED,
        audioPath: expect.stringContaining("aud_001.mp3"),
        audioGenSec: expect.any(Number),
        imageStatus: PartAssetStatus.COMPLETED,
        imagePath: expect.stringContaining("img_001.png"),
        imageGenSec: expect.any(Number),
        retryCount: 0,
      }
    });

    // 5. Does not update project to COMPLETED because count < total
    expect(prisma.videoProject.update).not.toHaveBeenCalled();
  });

  it("should update project status to COMPLETED when all parts are successfully generated", async () => {
    const mockPart = {
      id: 202,
      projectId: 6,
      personaId: 1,
      sequenceNumber: 1,
      partText: "Completed text.",
      audioStatus: PartAssetStatus.PENDING,
      imageStatus: PartAssetStatus.PENDING,
      audioPath: null,
      imagePath: null,
      audioGenSec: null,
      imageGenSec: null,
      retryCount: 0,
      updatedAt: new Date(),
      project: {
        id: 6,
        persona: {
          referenceImages: ["ref.png"],
        },
      },
    };

    (prisma.videoPart.findMany as jest.Mock).mockResolvedValue([mockPart]);
    (prisma.videoPart.update as jest.Mock).mockResolvedValue(mockPart);
    (prisma.videoPart.count as jest.Mock)
      .mockResolvedValueOnce(1)  // total parts = 1
      .mockResolvedValueOnce(1); // completed parts = 1
    (llmClient.rewriteTextForTts as jest.Mock).mockResolvedValue("Completed text. [S2 Pro Formatted]");
    (ttsClient.generateAudio as jest.Mock).mockResolvedValue(undefined);
    (imageGenClient.generateImage as jest.Mock).mockResolvedValue(undefined);
    (prisma.videoProject.update as jest.Mock).mockResolvedValue({ id: 6, status: VideoProjectStatus.COMPLETED });

    await workerDaemon.processTick();

    // Verify parent project status is updated directly to COMPLETED in database
    expect(prisma.videoProject.update).toHaveBeenCalledWith({
      where: { id: 6 },
      data: {
        status: VideoProjectStatus.COMPLETED,
        exportDirectory: expect.stringContaining("project_6"),
      },
    });
  });

  it("should process PENDING projects via pipelineService.processPendingProject", async () => {
    const mockPendingProject = {
      id: 99,
      personaId: 1,
      rawInputText: "Pending test topic",
      status: VideoProjectStatus.PENDING,
    };

    (prisma.videoProject.findMany as jest.Mock).mockResolvedValueOnce([mockPendingProject]);
    (prisma.videoPart.findMany as jest.Mock).mockResolvedValue([]);

    await workerDaemon.processTick();

    expect(prisma.videoProject.findMany).toHaveBeenCalledWith({
      where: { status: VideoProjectStatus.PENDING },
      take: 5,
    });
    expect(pipelineService.processPendingProject).toHaveBeenCalledWith(99);
  });
});
