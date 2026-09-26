import { workerDaemon } from "./worker";
import { prisma } from "../config/db";
import { ttsClient } from "../services/ai/tts.client";
import { imageGenClient } from "../services/ai/imagegen.client";
import { llmClient } from "../services/ai/llm.client";
import { PartAssetStatus, VideoProjectStatus, AssetType, ProjectType } from "@prisma/client";
import { pipelineService } from "../services/pipeline.service";
import { shortsService } from "../services/shorts.service";
import { extractWordTimestamps } from "../utils/whisperTranscriber";
import { burnSubtitlesToVideo } from "../utils/subtitleBurner";
import path from "path";

// Mock services
jest.mock("../config/db", () => ({
  prisma: {
    videoPart: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
      aggregate: jest.fn().mockResolvedValue({ _sum: { audioGenSec: 10.5 } }),
    },
    videoPartAsset: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
      aggregate: jest.fn().mockResolvedValue({ _sum: { genSec: 25.0 } }),
    },
    videoProject: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
      update: jest.fn(),
    },
    shortsProject: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    shortsClip: {
      findFirst: jest.fn(),
      update: jest.fn(),
    },
  },
}));

jest.mock("../services/shorts.service", () => ({
  shortsService: {
    processPendingShortsProject: jest.fn(),
    carveAndStitchClip: jest.fn(),
  },
}));

jest.mock("../config/env", () => {
  const actual = jest.requireActual("../config/env");
  return {
    config: {
      DATABASE_URL: "postgresql://localhost:5432",
      LEMONADE_API_URL: "http://localhost:13305",
      LEMONADE_API_KEY: "mock-key",
      LLM_MODEL: process.env.LLM_MODEL || actual.config.LLM_MODEL,
      TTS_MODEL: "s2-pro",
      TTS_API_URL: "http://127.0.0.1:40001",
      IMAGEGEN_MODEL: "Flux-2-Klein-9B-GGUF",
      ASSET_STORE_DIR: "./storage/assets",
      CRON_INTERVAL: "* * * * *",
      NODE_ENV: "test",
      PORT: 6001,
      WORKER_PORT: 6002,
      get PAUSE_LLM_GENERATION() {
        return process.env.PAUSE_LLM_GENERATION === "true";
      },
      get PAUSE_AUDIO_GENERATION() {
        return process.env.PAUSE_AUDIO_GENERATION === "true";
      },
      get PAUSE_VIDEO_GENERATION() {
        return process.env.PAUSE_VIDEO_GENERATION === "true";
      },
    }
  };
});

jest.mock("./gpuCoordinator", () => ({
  gpuCoordinator: {
    ensurePhaseEnvironment: jest.fn().mockResolvedValue(undefined),
    getCurrentPhase: jest.fn().mockReturnValue("LLM"),
  },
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

jest.mock("../services/ai/videogen.client", () => ({
  videoGenClient: {
    generateVideo: jest.fn(),
  },
}));

jest.mock("../services/ai/flashhead.client", () => ({
  flashHeadClient: {
    generateVideo: jest.fn(),
  },
}));

jest.mock("../services/pipeline.service", () => ({
  pipelineService: {
    processPendingProject: jest.fn(),
    planVideoAssetsForProject: jest.fn().mockResolvedValue(1),
    createTalkingHeadAssetsForProject: jest.fn().mockResolvedValue(1),
    retryFailedVideoPromptsForProject: jest.fn().mockResolvedValue(1),
  },
}));

jest.mock("../utils/ffmpegStitcher", () => ({
  stitchProjectVideo: jest.fn().mockImplementation((_projectId: number, projectAssetDir: string) =>
    Promise.resolve(path.join(projectAssetDir, "stitched_video.mp4"))
  ),
  stitchProjectAudio: jest.fn().mockImplementation((_projectId: number, projectAssetDir: string) =>
    Promise.resolve(path.join(projectAssetDir, "stitched_audio.mp3"))
  ),
  upscaleProjectVideo: jest.fn().mockImplementation((_projectId: number, projectAssetDir: string) =>
    Promise.resolve(path.join(projectAssetDir, "stitched_video.mp4"))
  ),
}));

jest.mock("../utils/whisperTranscriber", () => ({
  extractWordTimestamps: jest.fn().mockResolvedValue({
    text: "Testing worker TTS phase.",
    words: [{ word: "Testing", start: 0, end: 0.5 }],
  }),
  formatWordTimestamps: jest.fn().mockReturnValue("0.00s - 0.50s: Testing"),
}));

jest.mock("../utils/subtitleBurner", () => ({
  burnSubtitlesToVideo: jest.fn().mockImplementation((options: { videoPath: string }) =>
    Promise.resolve({
      inputVideoPath: options.videoPath,
      outputVideoPath: path.join(path.dirname(options.videoPath), "stitched_video_1440p_subtitled.mp4"),
      subtitlesPath: path.join(path.dirname(options.videoPath), "stitched_video_1440p_subtitles.srt"),
      wasAutoTranscribed: true,
      durationSec: 2.5,
    })
  ),
}));

describe("WorkerDaemon Phased Execution", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.videoProject.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.videoProject.findUnique as jest.Mock).mockResolvedValue({ type: ProjectType.FULL_AI_GENERATED_VIDEO });
    (prisma.videoPart.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.videoPartAsset.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.videoPart.aggregate as jest.Mock).mockResolvedValue({ _sum: { audioGenSec: 10.5 } });
    (prisma.videoPartAsset.aggregate as jest.Mock).mockResolvedValue({ _sum: { genSec: 25.0 } });
    (burnSubtitlesToVideo as jest.Mock).mockImplementation((options: { videoPath: string }) =>
      Promise.resolve({
        inputVideoPath: options?.videoPath || "mock_video.mp4",
        outputVideoPath: path.join(path.dirname(options?.videoPath || "mock_video.mp4"), "stitched_video_1440p_subtitled.mp4"),
        subtitlesPath: path.join(path.dirname(options?.videoPath || "mock_video.mp4"), "stitched_video_1440p_subtitles.srt"),
        wasAutoTranscribed: true,
        durationSec: 2.5,
      })
    );
    process.env.MOCK_AI = "true";
  });

  it("should process PENDING projects via pipelineService.processPendingProject in LLM phase", async () => {
    const mockPendingProject = {
      id: 99,
      personaId: 1,
      rawInputText: "Pending test topic",
      status: VideoProjectStatus.PENDING,
    };

    (prisma.videoProject.findFirst as jest.Mock).mockResolvedValueOnce(mockPendingProject);

    const didWork = await workerDaemon.processTick();

    expect(didWork).toBe(true);
    expect(prisma.videoProject.findFirst).toHaveBeenCalledWith({
      where: { status: VideoProjectStatus.PENDING },
      orderBy: { createdAt: "asc" }
    });
    expect(pipelineService.processPendingProject).toHaveBeenCalledWith(99);
  });

  it("should process VIDEO_PLANNING_PENDING projects via pipelineService.planVideoAssetsForProject in LLM phase", async () => {
    const mockPlanningProject = {
      id: 100,
      personaId: 1,
      rawInputText: "Planning test topic",
      status: VideoProjectStatus.VIDEO_PLANNING_PENDING,
    };

    (prisma.videoProject.findFirst as jest.Mock)
      .mockResolvedValueOnce(null)                 // for VideoProjectStatus.PENDING check
      .mockResolvedValueOnce(mockPlanningProject); // for VideoProjectStatus.VIDEO_PLANNING_PENDING check

    (prisma.videoProject.update as jest.Mock).mockResolvedValue(mockPlanningProject);

    const didWork = await workerDaemon.processTick();

    expect(didWork).toBe(true);
    expect(pipelineService.planVideoAssetsForProject).toHaveBeenCalledWith(100);
    expect(prisma.videoProject.update).toHaveBeenCalledWith({
      where: { id: 100 },
      data: { status: VideoProjectStatus.ASSET_GENERATION_IN_PROGRESS }
    });
  });

  it("should process PENDING ShortsProject via shortsService.processPendingShortsProject in LLM phase", async () => {
    const mockShortsProject = {
      id: 77,
      videoProjectId: 10,
      status: "PENDING",
    };

    (prisma.videoProject.findFirst as jest.Mock)
      .mockResolvedValueOnce(null) // PENDING VideoProject
      .mockResolvedValueOnce(null); // VIDEO_PLANNING_PENDING VideoProject

    (prisma.shortsProject.findFirst as jest.Mock).mockResolvedValueOnce(mockShortsProject);

    const didWork = await workerDaemon.processTick();

    expect(didWork).toBe(true);
    expect(shortsService.processPendingShortsProject).toHaveBeenCalledWith(77);
  });

  it("should generate missing image prompt and save promptGenSec in LLM phase", async () => {
    const mockAssetNeedingPrompt = {
      id: 301,
      videoPartId: 10,
      assetType: AssetType.IMAGE,
      prompt: null,
      status: PartAssetStatus.PENDING,
      retryCount: 0,
      videoPart: {
        id: 10,
        sequenceNumber: 1,
        partText: "Part text requiring image prompt",
      },
    };

    (prisma.videoProject.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.videoPartAsset.findFirst as jest.Mock)
      .mockResolvedValueOnce(null)                    // for video prompt check in processNextLlmTask (1c)
      .mockResolvedValueOnce(mockAssetNeedingPrompt); // for image prompt check in processNextLlmTask (1d)
    (prisma.videoPartAsset.update as jest.Mock).mockResolvedValue(mockAssetNeedingPrompt);
    (llmClient.generateImagePrompt as jest.Mock).mockResolvedValue("Part text requiring image prompt [Image Prompt]");

    const didWork = await workerDaemon.processTick();

    expect(didWork).toBe(true);
    expect(prisma.videoPartAsset.update).toHaveBeenCalledWith({
      where: { id: 301 },
      data: {
        prompt: "Part text requiring image prompt [Image Prompt]",
        promptGenSec: expect.any(Number),
      },
    });
  });

  it("should trigger retryFailedVideoPromptsForProject when a failed VIDEO asset missing a prompt is found in LLM phase", async () => {
    const mockFailedVideoAsset = {
      id: 601,
      projectId: 97,
      videoPartId: 61,
      assetType: AssetType.VIDEO,
      prompt: null,
      status: PartAssetStatus.FAILED,
      retryCount: 0,
      videoPart: {
        id: 61,
        sequenceNumber: 61,
        partText: "Chapter 61 text",
      },
    };

    (prisma.videoProject.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.videoPartAsset.findFirst as jest.Mock).mockResolvedValueOnce(mockFailedVideoAsset);

    const didWork = await workerDaemon.processTick();

    expect(didWork).toBe(true);
    expect(pipelineService.retryFailedVideoPromptsForProject).toHaveBeenCalledWith(97);
  });

  it("should update project status to VIDEO_PLANNING_PENDING in TTS phase when all audio parts finish", async () => {
    const mockTtsPart = {
      id: 201,
      projectId: 5,
      personaId: 1,
      persona: {
        id: 1,
        name: "Test Creator",
        topics: ["tech"],
        characterSheetPath: null,
        headPicturePath: null,
        referenceAudioPath: "custom-audio.mp3",
      },
      sequenceNumber: 1,
      partText: "Testing worker TTS phase.",
      ttsText: "Testing worker TTS phase.",
      audioStatus: PartAssetStatus.PENDING,
      audioPath: null,
      audioGenSec: null,
      retryCount: 0,
      updatedAt: new Date(),
    };

    // First LLM check returns null project & null missing-imagePrompt asset
    (prisma.videoProject.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.videoPartAsset.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.videoPart.findFirst as jest.Mock).mockResolvedValueOnce(mockTtsPart); // for processNextTtsTask

    (prisma.videoPart.update as jest.Mock).mockResolvedValue(mockTtsPart);
    (prisma.videoPart.count as jest.Mock)
      .mockResolvedValueOnce(2)  // total parts
      .mockResolvedValueOnce(2); // completed audio parts (2 out of 2)
    (prisma.videoPartAsset.count as jest.Mock)
      .mockResolvedValueOnce(2)  // total assets
      .mockResolvedValueOnce(1); // completed assets

    (ttsClient.generateAudio as jest.Mock).mockResolvedValue(undefined);

    const didWork = await workerDaemon.processTick();

    expect(didWork).toBe(true);
    expect(ttsClient.generateAudio).toHaveBeenCalledWith("Testing worker TTS phase.", expect.stringContaining("aud_001.mp3"), "custom-audio.mp3");
    expect(prisma.videoProject.update).toHaveBeenCalledWith({
      where: { id: 5 },
      data: { status: VideoProjectStatus.VIDEO_PLANNING_PENDING }
    });
  });

  it("should detect audio repetition and retry TTS generation with clean plain text", async () => {
    process.env.MOCK_AI = "true";

    const mockTtsPart = {
      id: 301,
      projectId: 55,
      personaId: 1,
      persona: {
        id: 1,
        name: "Test Creator",
        topics: ["tech"],
        characterSheetPath: null,
        headPicturePath: null,
        referenceAudioPath: "custom-audio.mp3",
      },
      sequenceNumber: 1,
      partText: "We tell ourselves they were born with a cooler nervous system.",
      ttsText: "We tell ourselves they were born with a cooler nervous system.[short pause]",
      audioStatus: PartAssetStatus.PENDING,
      audioPath: null,
      audioGenSec: null,
      retryCount: 0,
      updatedAt: new Date(),
    };

    (prisma.videoProject.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.videoPartAsset.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.videoPart.findFirst as jest.Mock).mockResolvedValueOnce(mockTtsPart);
    (prisma.videoPart.update as jest.Mock).mockResolvedValue(mockTtsPart);
    (prisma.videoPart.count as jest.Mock).mockResolvedValue(1);

    // Mock extractWordTimestamps: 1st returns repeating text, 2nd returns clean text
    (extractWordTimestamps as jest.Mock)
      .mockResolvedValueOnce({
        text: "We tell ourselves they were born with a cooler nervous system. We tell ourselves they were born with a cooler nervous system.",
        words: [],
      })
      .mockResolvedValueOnce({
        text: "We tell ourselves they were born with a cooler nervous system.",
        words: [],
      });

    (ttsClient.generateAudio as jest.Mock).mockResolvedValue(undefined);

    const didWork = await workerDaemon.processTick();

    expect(didWork).toBe(true);
    // Should call generateAudio twice: 1st with sanitized ttsText, 2nd retry with clean plain text
    expect(ttsClient.generateAudio).toHaveBeenCalledTimes(2);
    expect(ttsClient.generateAudio).toHaveBeenNthCalledWith(
      1,
      "We tell ourselves they were born with a cooler nervous system.",
      expect.stringContaining("aud_001.mp3"),
      "custom-audio.mp3"
    );
    expect(ttsClient.generateAudio).toHaveBeenNthCalledWith(
      2,
      "We tell ourselves they were born with a cooler nervous system.",
      expect.stringContaining("aud_001.mp3"),
      "custom-audio.mp3"
    );
  });

  it("should skip video planning and complete project when all audio parts finish for an AUDIOBOOK project", async () => {
    process.env.MOCK_AI = "true";

    const mockTtsPart = {
      id: 210,
      projectId: 15,
      personaId: 1,
      persona: {
        id: 1,
        name: "Test Creator",
        topics: ["tech"],
        characterSheetPath: null,
        headPicturePath: null,
        referenceAudioPath: "custom-audio.mp3",
      },
      sequenceNumber: 1,
      partText: "Testing audiobook TTS phase.",
      ttsText: "Testing audiobook TTS phase.",
      audioStatus: PartAssetStatus.PENDING,
      audioPath: null,
      audioGenSec: null,
      retryCount: 0,
      updatedAt: new Date(),
    };

    (prisma.videoProject.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.videoPartAsset.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.videoPart.findFirst as jest.Mock).mockResolvedValueOnce(mockTtsPart);
    (prisma.videoProject.findUnique as jest.Mock).mockResolvedValue({ type: ProjectType.AUDIOBOOK });

    (prisma.videoPart.update as jest.Mock).mockResolvedValue(mockTtsPart);
    (prisma.videoPart.count as jest.Mock)
      .mockResolvedValueOnce(1)  // total parts for TTS phase check
      .mockResolvedValueOnce(1)  // completed audio parts for TTS phase check
      .mockResolvedValueOnce(1)  // total parts for checkProjectCompletion
      .mockResolvedValueOnce(1); // completed audio parts for checkProjectCompletion

    (ttsClient.generateAudio as jest.Mock).mockResolvedValue(undefined);

    const didWork = await workerDaemon.processTick();

    expect(didWork).toBe(true);
    expect(prisma.videoProject.update).not.toHaveBeenCalledWith({
      where: { id: 15 },
      data: { status: VideoProjectStatus.VIDEO_PLANNING_PENDING }
    });
    expect(prisma.videoProject.update).toHaveBeenCalledWith({
      where: { id: 15 },
      data: {
        status: VideoProjectStatus.COMPLETED,
        exportDirectory: expect.stringContaining("project_15"),
        totalAudioGenSec: expect.any(Number),
        totalVideoGenSec: 0
      }
    });
  });

  it("should process ImageGen task in ImageGen phase when no LLM or TTS tasks are remaining", async () => {
    const mockImageAsset = {
      id: 501,
      projectId: 6,
      videoPartId: 202,
      assetType: AssetType.IMAGE,
      prompt: "A scenic sunset over mountains",
      status: PartAssetStatus.PENDING,
      path: null,
      genSec: null,
      retryCount: 0,
      updatedAt: new Date(),
      videoPart: {
        id: 202,
        projectId: 6,
        sequenceNumber: 1,
        partText: "Testing worker ImageGen phase.",
        project: {
          id: 6,
          persona: {
            characterSheetPath: "ref.png",
          },
        },
      },
    };

    // First LLM check returns null project & null missing-imagePrompt asset, TTS check returns null
    (prisma.videoProject.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.videoPartAsset.findFirst as jest.Mock)
      .mockResolvedValueOnce(null)         // videoPrompt check in processNextLlmTask
      .mockResolvedValueOnce(null)         // imagePrompt check in processNextLlmTask
      .mockResolvedValueOnce(mockImageAsset); // for processNextImageGenTask

    (prisma.videoPart.findFirst as jest.Mock).mockResolvedValueOnce(null); // for processNextTtsTask

    (prisma.videoPartAsset.update as jest.Mock).mockResolvedValue(mockImageAsset);
    (prisma.videoPart.count as jest.Mock)
      .mockResolvedValueOnce(1)  // total audio parts = 1
      .mockResolvedValueOnce(1); // completed audio parts = 1
    (prisma.videoPartAsset.count as jest.Mock)
      .mockResolvedValueOnce(1)  // total assets = 1
      .mockResolvedValueOnce(1); // completed assets = 1

    (imageGenClient.generateImage as jest.Mock).mockResolvedValue(undefined);
    (prisma.videoProject.update as jest.Mock).mockResolvedValue({ id: 6, status: VideoProjectStatus.COMPLETED });

    const didWork = await workerDaemon.processTick();

    expect(didWork).toBe(true);
    expect(imageGenClient.generateImage).toHaveBeenCalledWith("A scenic sunset over mountains", "ref.png", expect.stringContaining("img_001.png"));
    expect(prisma.videoProject.update).toHaveBeenCalledWith({
      where: { id: 6 },
      data: {
        status: VideoProjectStatus.UPSCALING_PENDING,
        exportDirectory: expect.stringContaining("project_6"),
        totalAudioGenSec: 10.5,
        totalVideoGenSec: 25.0,
      },
    });
  });

  it("should stick to active IMAGEGEN phase when active phase is IMAGEGEN and pending image tasks exist", async () => {
    const { gpuCoordinator } = jest.requireMock("./gpuCoordinator");
    (gpuCoordinator.getCurrentPhase as jest.Mock).mockReturnValue("IMAGEGEN");

    const mockImageAsset = {
      id: 502,
      videoPartId: 301,
      assetType: AssetType.IMAGE,
      prompt: "Active phase image prompt",
      status: PartAssetStatus.PENDING,
      path: null,
      genSec: null,
      retryCount: 0,
      updatedAt: new Date(),
      videoPart: {
        id: 301,
        projectId: 7,
        sequenceNumber: 1,
        partText: "Testing active IMAGEGEN phase stickiness.",
        project: {
          id: 7,
          persona: {
            characterSheetPath: "ref.png",
          },
        },
      },
    };

    (prisma.videoPartAsset.findFirst as jest.Mock).mockResolvedValueOnce(mockImageAsset);
    (prisma.videoPartAsset.update as jest.Mock).mockResolvedValue(mockImageAsset);
    (prisma.videoPart.count as jest.Mock)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(1);
    (prisma.videoPartAsset.count as jest.Mock)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(1);

    (imageGenClient.generateImage as jest.Mock).mockResolvedValue(undefined);
    (prisma.videoProject.update as jest.Mock).mockResolvedValue({ id: 7, status: VideoProjectStatus.COMPLETED });

    const didWork = await workerDaemon.processTick();

    expect(didWork).toBe(true);
    expect(imageGenClient.generateImage).toHaveBeenCalledWith("Active phase image prompt", "ref.png", expect.stringContaining("img_001.png"));
  });

  it("should process VideoGen task in VIDEOGEN phase when no LLM, TTS, or ImageGen tasks are remaining", async () => {
    const { videoGenClient } = jest.requireMock("../services/ai/videogen.client");

    const mockVideoAsset = {
      id: 601,
      projectId: 8,
      videoPartId: 401,
      assetType: AssetType.VIDEO,
      prompt: "Cinematic camera pan across landscape",
      status: PartAssetStatus.PENDING,
      path: null,
      genSec: null,
      retryCount: 0,
      updatedAt: new Date(),
      videoPart: {
        id: 401,
        projectId: 8,
        sequenceNumber: 1,
        partText: "Testing worker VideoGen phase.",
        assets: [],
        project: {
          id: 8,
          persona: {
            characterSheetPath: "ref_video.png",
          },
        },
      },
    };

    // First LLM check returns null, TTS check returns null, ImageGen check returns null
    (prisma.videoProject.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.videoPartAsset.findFirst as jest.Mock)
      .mockResolvedValueOnce(null)         // videoPrompt check in processNextLlmTask
      .mockResolvedValueOnce(null)         // imagePrompt check in processNextLlmTask
      .mockResolvedValueOnce(null)         // processNextImageGenTask
      .mockResolvedValueOnce(mockVideoAsset); // processNextVideoGenTask

    (prisma.videoPart.findFirst as jest.Mock).mockResolvedValueOnce(null); // processNextTtsTask

    (prisma.videoPartAsset.update as jest.Mock).mockResolvedValue(mockVideoAsset);
    (prisma.videoPart.count as jest.Mock)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(1);
    (prisma.videoPartAsset.count as jest.Mock)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(1);

    (videoGenClient.generateVideo as jest.Mock).mockResolvedValue(undefined);
    (prisma.videoProject.update as jest.Mock).mockResolvedValue({ id: 8, status: VideoProjectStatus.COMPLETED });

    const didWork = await workerDaemon.processTick();

    expect(didWork).toBe(true);
    expect(videoGenClient.generateVideo).toHaveBeenCalledWith(
      "Cinematic camera pan across landscape",
      "ref_video.png",
      expect.stringContaining("vid_001_601.mp4"),
      undefined,
      undefined,
      undefined
    );
  });

  it("should strip unwanted JSON properties and convert remaining fields to multi-line text prompt for VideoGen task", async () => {
    const { videoGenClient } = jest.requireMock("../services/ai/videogen.client");

    const jsonPrompt = JSON.stringify({
      chapter: 1,
      target_duration: "~14s",
      script_lines_covered: "Remove this line",
      character_lock: "Character DNA description",
      style_anchor: "Cartoon 16:9",
      handoff: { match_frame: "test" },
      tts_script_lines: "[pause] line",
      negative_prompt: "photorealistic"
    });

    const mockVideoAsset = {
      id: 602,
      projectId: 9,
      videoPartId: 402,
      assetType: AssetType.VIDEO,
      prompt: jsonPrompt,
      status: PartAssetStatus.PENDING,
      path: null,
      genSec: null,
      retryCount: 0,
      updatedAt: new Date(),
      videoPart: {
        id: 402,
        projectId: 9,
        sequenceNumber: 1,
        partText: "Testing worker JSON video prompt.",
        assets: [],
        project: {
          id: 9,
          persona: {
            characterSheetPath: "ref_video.png",
          },
        },
      },
    };

    (prisma.videoProject.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.videoPartAsset.findFirst as jest.Mock)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(mockVideoAsset);

    (prisma.videoPart.findFirst as jest.Mock).mockResolvedValueOnce(null);
    (prisma.videoPartAsset.update as jest.Mock).mockResolvedValue(mockVideoAsset);
    (prisma.videoPart.count as jest.Mock).mockResolvedValue(1);
    (prisma.videoPartAsset.count as jest.Mock).mockResolvedValue(1);

    (videoGenClient.generateVideo as jest.Mock).mockResolvedValue(undefined);
    (prisma.videoProject.update as jest.Mock).mockResolvedValue({ id: 9, status: VideoProjectStatus.COMPLETED });

    const didWork = await workerDaemon.processTick();

    expect(didWork).toBe(true);
    expect(prisma.videoPartAsset.update).toHaveBeenCalledWith({
      where: { id: 602 },
      data: {
        status: PartAssetStatus.GENERATING,
        generationPromptText: "CHARACTER LOCK:\nCharacter DNA description\n\nSTYLE ANCHOR:\nCartoon 16:9\n\nNEGATIVE PROMPT:\nphotorealistic"
      }
    });
    expect(videoGenClient.generateVideo).toHaveBeenCalledWith(
      "CHARACTER LOCK:\nCharacter DNA description\n\nSTYLE ANCHOR:\nCartoon 16:9\n\nNEGATIVE PROMPT:\nphotorealistic",
      "ref_video.png",
      expect.stringContaining("vid_001_602.mp4"),
      undefined,
      14,
      undefined
    );
  });

  it("should format MiniMax H3 6-section JSON prompt into exact section header format for generationPromptText", async () => {
    const { videoGenClient } = jest.requireMock("../services/ai/videogen.client");

    const minimaxJsonPrompt = JSON.stringify({
      chapter: 1,
      target_duration: "12.5s",
      script_lines_covered: "Ignored text",
      subject_definitions: "<Subject 1> is the locked vector character.",
      summary: "[reference generation + audio reference] Presenter scene",
      retention_analysis: "<Subject 1> (appears in [Shot 1]): fully_preserved",
      detailed_description: "The target video is in 2D flat vector style.\n[Shot 1] Medium shot establishes <Subject 1> (S1)...",
      overall_soundscape: "Subtle room tone.",
      non_diegetic_music: "Minimal synth score.",
      negative_prompt: "photorealistic, 3D render"
    });

    const mockVideoAsset = {
      id: 603,
      projectId: 10,
      videoPartId: 403,
      assetType: AssetType.VIDEO,
      prompt: minimaxJsonPrompt,
      status: PartAssetStatus.PENDING,
      path: null,
      genSec: null,
      retryCount: 0,
      updatedAt: new Date(),
      videoPart: {
        id: 403,
        projectId: 10,
        sequenceNumber: 1,
        partText: "Testing MiniMax H3 prompt formatting.",
        assets: [],
        project: {
          id: 10,
          persona: {
            characterSheetPath: "ref_video.png",
          },
        },
      },
    };

    (prisma.videoProject.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.videoPartAsset.findFirst as jest.Mock)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(mockVideoAsset);

    (prisma.videoPart.findFirst as jest.Mock).mockResolvedValueOnce(null);
    (prisma.videoPartAsset.update as jest.Mock).mockResolvedValue(mockVideoAsset);
    (prisma.videoPart.count as jest.Mock).mockResolvedValue(1);
    (prisma.videoPartAsset.count as jest.Mock).mockResolvedValue(1);

    (videoGenClient.generateVideo as jest.Mock).mockResolvedValue(undefined);
    (prisma.videoProject.update as jest.Mock).mockResolvedValue({ id: 10, status: VideoProjectStatus.COMPLETED });

    const didWork = await workerDaemon.processTick();

    const expectedMiniMaxPrompt = [
      "subject_definitions:\n<Subject 1> is the locked vector character.",
      "summary:\n[reference generation + audio reference] Presenter scene",
      "retention_analysis:\n<Subject 1> (appears in [Shot 1]): fully_preserved",
      "detailed_description:\nThe target video is in 2D flat vector style.\n[Shot 1] Medium shot establishes <Subject 1> (S1)...",
      "overall_soundscape:\nSubtle room tone.",
      "non_diegetic_music:\nMinimal synth score.",
      "negative_prompt:\nphotorealistic, 3D render"
    ].join("\n\n");

    expect(didWork).toBe(true);
    expect(prisma.videoPartAsset.update).toHaveBeenCalledWith({
      where: { id: 603 },
      data: {
        status: PartAssetStatus.GENERATING,
        generationPromptText: expectedMiniMaxPrompt
      }
    });
    expect(videoGenClient.generateVideo).toHaveBeenCalledWith(
      expectedMiniMaxPrompt,
      "ref_video.png",
      expect.stringContaining("vid_001_603.mp4"),
      undefined,
      12.5,
      undefined
    );
  });

  it("should not pick or process LLM, TTS, ImageGen, or VideoGen tasks when PAUSE flags are set to true", async () => {
    process.env.PAUSE_LLM_GENERATION = "true";
    process.env.PAUSE_AUDIO_GENERATION = "true";
    process.env.PAUSE_VIDEO_GENERATION = "true";

    const mockPendingProject = {
      id: 999,
      personaId: 1,
      rawInputText: "Paused topic",
      status: VideoProjectStatus.PENDING,
    };
    (prisma.videoProject.findFirst as jest.Mock).mockResolvedValue(mockPendingProject);

    const didWork = await workerDaemon.processTick();

    expect(didWork).toBe(false);
    expect(pipelineService.processPendingProject).not.toHaveBeenCalled();

    delete process.env.PAUSE_LLM_GENERATION;
    delete process.env.PAUSE_AUDIO_GENERATION;
    delete process.env.PAUSE_VIDEO_GENERATION;
  });

  it("should create talking head assets directly and set status to ASSET_GENERATION_IN_PROGRESS when all audio parts finish for TALKING_HEAD_VIDEO project", async () => {
    const mockTtsPart = {
      id: 220,
      projectId: 25,
      personaId: 1,
      persona: {
        id: 1,
        name: "Test Creator",
        topics: ["tech"],
        characterSheetPath: "ref.png",
      },
      sequenceNumber: 1,
      partText: "Testing talking head TTS phase.",
      ttsText: "Testing talking head TTS phase.",
      audioStatus: PartAssetStatus.PENDING,
      audioPath: null,
      audioGenSec: null,
      retryCount: 0,
      updatedAt: new Date(),
    };

    (prisma.videoProject.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.videoPartAsset.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.videoPart.findFirst as jest.Mock).mockResolvedValueOnce(mockTtsPart);
    (prisma.videoProject.findUnique as jest.Mock).mockResolvedValue({ type: ProjectType.TALKING_HEAD_VIDEO });

    (prisma.videoPart.update as jest.Mock).mockResolvedValue(mockTtsPart);
    (prisma.videoPart.count as jest.Mock)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(1);

    (ttsClient.generateAudio as jest.Mock).mockResolvedValue(undefined);

    const didWork = await workerDaemon.processTick();

    expect(didWork).toBe(true);
    expect(pipelineService.createTalkingHeadAssetsForProject).toHaveBeenCalledWith(25);
    expect(prisma.videoProject.update).toHaveBeenCalledWith({
      where: { id: 25 },
      data: { status: VideoProjectStatus.ASSET_GENERATION_IN_PROGRESS }
    });
  });

  it("should process FlashHead task in FLASHHEAD phase for TALKING_HEAD asset", async () => {
    const { flashHeadClient } = jest.requireMock("../services/ai/flashhead.client");

    const mockTalkingHeadAsset = {
      id: 701,
      projectId: 30,
      videoPartId: 501,
      assetType: AssetType.TALKING_HEAD,
      prompt: "Talking head text",
      status: PartAssetStatus.PENDING,
      path: null,
      genSec: null,
      retryCount: 0,
      updatedAt: new Date(),
      videoPart: {
        id: 501,
        projectId: 30,
        sequenceNumber: 1,
        partText: "Testing FlashHead worker phase.",
        audioPath: "storage/assets/project_30/aud_001.mp3",
        assets: [],
        project: {
          id: 30,
          persona: {
            characterSheetPath: "ref_portrait.png",
            headPicturePath: null,
          },
        },
      },
    };

    (prisma.videoProject.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.videoPartAsset.findFirst as jest.Mock)
      .mockResolvedValueOnce(null)             // videoPrompt check in processNextLlmTask
      .mockResolvedValueOnce(null)             // imagePrompt check in processNextLlmTask
      .mockResolvedValueOnce(null)             // processNextImageGenTask
      .mockResolvedValueOnce(null)             // processNextVideoGenTask
      .mockResolvedValueOnce(mockTalkingHeadAsset); // processNextFlashHeadTask

    (prisma.videoPart.findFirst as jest.Mock).mockResolvedValueOnce(null); // processNextTtsTask

    (prisma.videoPartAsset.update as jest.Mock).mockResolvedValue(mockTalkingHeadAsset);
    (prisma.videoPart.count as jest.Mock).mockResolvedValue(1);
    (prisma.videoPartAsset.count as jest.Mock).mockResolvedValue(1);

    (flashHeadClient.generateVideo as jest.Mock).mockResolvedValue(undefined);
    (prisma.videoProject.update as jest.Mock).mockResolvedValue({ id: 30, status: VideoProjectStatus.COMPLETED });

    const didWork = await workerDaemon.processTick();

    expect(didWork).toBe(true);
    expect(flashHeadClient.generateVideo).toHaveBeenCalledWith(
      "ref_portrait.png",
      "storage/assets/project_30/aud_001.mp3",
      expect.stringContaining("vid_001_701.mp4")
    );
  });

  it("should prefer headPicturePath over characterSheetPath for FlashHead task when headPicturePath is present", async () => {
    const { flashHeadClient } = jest.requireMock("../services/ai/flashhead.client");

    const mockTalkingHeadAsset = {
      id: 702,
      projectId: 31,
      videoPartId: 502,
      assetType: AssetType.TALKING_HEAD,
      prompt: "Talking head text 2",
      status: PartAssetStatus.PENDING,
      path: null,
      genSec: null,
      retryCount: 0,
      updatedAt: new Date(),
      videoPart: {
        id: 502,
        projectId: 31,
        sequenceNumber: 1,
        partText: "Testing FlashHead with explicit head picture.",
        audioPath: "storage/assets/project_31/aud_001.mp3",
        assets: [],
        project: {
          id: 31,
          persona: {
            characterSheetPath: "character_sheet.png",
            headPicturePath: "specific_head.png",
          },
        },
      },
    };

    (prisma.videoProject.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.videoPartAsset.findFirst as jest.Mock)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(mockTalkingHeadAsset);

    (prisma.videoPart.findFirst as jest.Mock).mockResolvedValueOnce(null);

    (prisma.videoPartAsset.update as jest.Mock).mockResolvedValue(mockTalkingHeadAsset);
    (prisma.videoPart.count as jest.Mock).mockResolvedValue(1);
    (prisma.videoPartAsset.count as jest.Mock).mockResolvedValue(1);

    (flashHeadClient.generateVideo as jest.Mock).mockResolvedValue(undefined);
    (prisma.videoProject.update as jest.Mock).mockResolvedValue({ id: 31, status: VideoProjectStatus.COMPLETED });

    const didWork = await workerDaemon.processTick();

    expect(didWork).toBe(true);
    expect(flashHeadClient.generateVideo).toHaveBeenCalledWith(
      "specific_head.png",
      "storage/assets/project_31/aud_001.mp3",
      expect.stringContaining("vid_001_702.mp4")
    );
  });

  it("should process UPSCALING_PENDING project in UPSCALING phase and update status to BURNING_SUBTITLES_PENDING", async () => {
    const mockUpscalingProject = {
      id: 40,
      personaId: 1,
      status: VideoProjectStatus.UPSCALING_PENDING,
      exportDirectory: "storage/assets/project_40",
    };

    (prisma.videoProject.findFirst as jest.Mock).mockImplementation((args) => {
      if (args?.where?.status === VideoProjectStatus.UPSCALING_PENDING) {
        return Promise.resolve(mockUpscalingProject);
      }
      return Promise.resolve(null);
    });
    (prisma.videoProject.update as jest.Mock).mockResolvedValue({ id: 40, status: VideoProjectStatus.BURNING_SUBTITLES_PENDING });

    const didWork = await workerDaemon.processTick();

    expect(didWork).toBe(true);
    expect(prisma.videoProject.update).toHaveBeenCalledWith({
      where: { id: 40 },
      data: { status: VideoProjectStatus.UPSCALING_IN_PROGRESS },
    });
    expect(prisma.videoProject.update).toHaveBeenCalledWith({
      where: { id: 40 },
      data: {
        status: VideoProjectStatus.BURNING_SUBTITLES_PENDING,
        upscaleGenSec: expect.any(Number),
      },
    });
  });

  it("should process BURNING_SUBTITLES_PENDING project in BURNING_SUBTITLES phase and update status to COMPLETED", async () => {
    const mockSubtitlesProject = {
      id: 40,
      personaId: 1,
      status: VideoProjectStatus.BURNING_SUBTITLES_PENDING,
      exportDirectory: "storage/assets/project_40",
    };

    (prisma.videoProject.findFirst as jest.Mock).mockImplementation((args) => {
      if (args?.where?.status === VideoProjectStatus.BURNING_SUBTITLES_PENDING) {
        return Promise.resolve(mockSubtitlesProject);
      }
      return Promise.resolve(null);
    });
    (prisma.videoProject.update as jest.Mock).mockResolvedValue({ id: 40, status: VideoProjectStatus.COMPLETED });

    const didWork = await workerDaemon.processTick();

    expect(didWork).toBe(true);
    expect(prisma.videoProject.update).toHaveBeenCalledWith({
      where: { id: 40 },
      data: { status: VideoProjectStatus.BURNING_SUBTITLES_IN_PROGRESS },
    });
    expect(prisma.videoProject.update).toHaveBeenCalledWith({
      where: { id: 40 },
      data: {
        status: VideoProjectStatus.COMPLETED,
        subtitlesGenSec: expect.any(Number),
      },
    });
  });
});

