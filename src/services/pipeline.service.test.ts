import { pipelineService } from "./pipeline.service";
import { prisma } from "../config/db";
import { llmClient, VideoChapter } from "./ai/llm.client";
import { VideoProjectStatus, PartAssetStatus, AssetType } from "@prisma/client";
import fs from "fs";

// Mock the DB and LLM client
jest.mock("../config/db", () => ({
  prisma: {
    $transaction: jest.fn((promisesOrFn) =>
      Array.isArray(promisesOrFn) ? Promise.all(promisesOrFn) : promisesOrFn(prisma)
    ),
    persona: {
      findUnique: jest.fn(),
    },
    videoProject: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    videoPart: {
      create: jest.fn(),
      createMany: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    videoPartAsset: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    },
  },
}));



jest.mock("../config/env", () => ({
  config: {
    DATABASE_URL: "postgresql://localhost:5432",
    LEMONADE_API_URL: "http://localhost:13305",
    LEMONADE_API_KEY: "mock-key",
    LLM_MODEL: "Qwen3.6-27B-GGUF",
    TTS_MODEL: "s2-pro",
    TTS_API_URL: "http://127.0.0.1:40001",
    IMAGEGEN_MODEL: "Flux-2-Klein-9B-GGUF",
    ASSET_STORE_DIR: "./storage/assets",
    EXPORT_BASE_DIR: "./storage/exports",
    CRON_INTERVAL: "* * * * *",
    NODE_ENV: "test",
    PORT: 3000
  }
}));

jest.mock("./ai/llm.client", () => ({
  llmClient: {
    generateScript: jest.fn(),
    refineScript: jest.fn(),
    rewriteTextForTts: jest.fn().mockImplementation((text: string) => Promise.resolve(`${text} [S2 Pro Formatted]`)),
    alignTtsToChapters: jest.fn().mockImplementation((chapters: VideoChapter[]) =>
      chapters.map((c, i) => ({
        ...c,
        tts_script_lines: i === chapters.length - 1 ? `${c.script_lines_covered} [S2 Pro Formatted]` : c.script_lines_covered,
      }))
    ),
    generateVideoChapters: jest.fn(),
  },
}));

describe("PipelineService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (llmClient.rewriteTextForTts as jest.Mock).mockImplementation((text: string) => Promise.resolve(`${text} [S2 Pro Formatted]`));
    (llmClient.alignTtsToChapters as jest.Mock).mockImplementation((chapters: VideoChapter[]) =>
      chapters.map((c, i) => ({
        ...c,
        tts_script_lines: i === chapters.length - 1 ? `${c.script_lines_covered} [S2 Pro Formatted]` : c.script_lines_covered,
      }))
    );
    (llmClient.generateVideoChapters as jest.Mock).mockImplementation((script: string) => Promise.resolve([
      {
        chapter: 1,
        target_duration: "~14s",
        script_lines_covered: script,
        character_lock: "Mock character lock",
        style_anchor: "Mock style anchor",
        environment_lock: "Mock environment lock",
        beats: [],
        negative_prompt: "Mock negative prompt",
        handoff: { pattern_name: "Mock pattern" }
      }
    ]));
    process.env.MOCK_AI = "true";
  });

  describe("splitIntoSentences", () => {
    it("should group sentences into chunks of 2-3 sentences per part by default", () => {
      const text = "Hello world! This is a test. Is this the third sentence? Yes it is.";
      const result = pipelineService.splitIntoSentences(text);
      expect(result).toEqual([
        "Hello world! This is a test.",
        "Is this the third sentence? Yes it is.",
      ]);
    });

    it("should group 5 sentences into a part of 3 sentences and a part of 2 sentences", () => {
      const text = "One. Two. Three. Four. Five.";
      const result = pipelineService.splitIntoSentences(text);
      expect(result).toEqual([
        "One. Two. Three.",
        "Four. Five.",
      ]);
    });

    it("should handle single sentence or short text", () => {
      const text = "Only one sentence here.";
      const result = pipelineService.splitIntoSentences(text);
      expect(result).toEqual(["Only one sentence here."]);
    });

    it("should handle empty or whitespace text gracefully", () => {
      expect(pipelineService.splitIntoSentences("")).toEqual([]);
      expect(pipelineService.splitIntoSentences("    ")).toEqual([]);
    });

    it("should clean leading and trailing whitespaces of each sentence", () => {
      const text = "  First sentence.    Second sentence!  ";
      const result = pipelineService.splitIntoSentences(text);
      expect(result).toEqual(["First sentence. Second sentence!"]);
    });
  });

  describe("initiateProject", () => {
    it("should fail if the persona is not found", async () => {
      (prisma.persona.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(
        pipelineService.initiateProject(999, "Topic text")
      ).rejects.toThrow("Persona with ID 999 not found");
    });

    it("should execute the script pipeline and write parts to the database", async () => {
      jest.spyOn(fs, "existsSync").mockReturnValue(true);
      jest.spyOn(fs, "readFileSync").mockReturnValue("Video prompt guidelines content");

      const mockPersona = {
        id: 1,
        name: "Tech Guru",
        topics: ["AI", "Tech"],
        referenceImages: ["ref1.png"],
        videoPromptPath: "storage/personas/1/video_prompt.md",
      };

      const mockProject = {
        id: 42,
        personaId: 1,
        rawInputText: "Why AI is the future",
        status: VideoProjectStatus.PENDING,
      };

      const mockProjectWithPersona = {
        ...mockProject,
        persona: mockPersona,
      };

      const chapter1 = {
        chapter: 1,
        script_lines_covered: "Sentence one. Sentence two.",
        character_lock: "Char lock 1",
      };
      const chapter2 = {
        chapter: 2,
        script_lines_covered: "Sentence three. Sentence four.",
        character_lock: "Char lock 2",
      };

      (prisma.persona.findUnique as jest.Mock).mockResolvedValue(mockPersona);
      (prisma.videoProject.create as jest.Mock).mockResolvedValue(mockProject);
      (prisma.videoProject.findUnique as jest.Mock).mockResolvedValue(mockProjectWithPersona);
      (prisma.videoProject.update as jest.Mock).mockImplementation(({ data }) => {
        return Promise.resolve({
          ...mockProjectWithPersona,
          ...data,
        });
      });
      (llmClient.generateScript as jest.Mock).mockResolvedValue("Sentence one. Sentence two. Sentence three. Sentence four.");
      (llmClient.generateVideoChapters as jest.Mock).mockResolvedValue([chapter1, chapter2]);

      const result = await pipelineService.initiateProject(1, "Why AI is the future");

      expect(prisma.persona.findUnique).toHaveBeenCalledWith({ where: { id: 1 } });
      expect(prisma.videoProject.create).toHaveBeenCalledWith({
        data: {
          personaId: 1,
          rawInputText: "Why AI is the future",
          roughLengthInMins: null,
          status: VideoProjectStatus.PENDING,
        },
      });

      // Verify sequence of status updates
      expect(prisma.videoProject.update).toHaveBeenCalledWith({
        where: { id: 42 },
        data: { status: VideoProjectStatus.SCRIPT_GENERATION_IN_PROGRESS },
      });

      expect(llmClient.generateScript).toHaveBeenCalledWith(
        "Write a video script about: Why AI is the future.",
        ["AI", "Tech"],
        undefined
      );

      expect(prisma.videoProject.update).toHaveBeenCalledWith({
        where: { id: 42 },
        data: {
          generatedScript: "Sentence one. Sentence two. Sentence three. Sentence four.",
          scriptGenSec: expect.any(Number),
          status: VideoProjectStatus.SCRIPT_GENERATION_COMPLETED,
        },
      });

      expect(prisma.videoProject.update).toHaveBeenCalledWith({
        where: { id: 42 },
        data: { status: VideoProjectStatus.PARTS_SPLITTING_IN_PROGRESS },
      });

      expect(llmClient.generateVideoChapters).toHaveBeenCalledWith(
        "Sentence one. Sentence two. Sentence three. Sentence four.",
        "Video prompt guidelines content"
      );

      expect(prisma.videoProject.update).toHaveBeenCalledWith({
        where: { id: 42 },
        data: {
          partsSplittingSec: expect.any(Number),
          status: VideoProjectStatus.PARTS_SPLITTING_COMPLETED,
        },
      });

      expect(prisma.videoProject.update).toHaveBeenCalledWith({
        where: { id: 42 },
        data: { status: VideoProjectStatus.TTS_SCRIPT_REWRITING_IN_PROGRESS },
      });

      const chapter1WithTts = {
        ...chapter1,
        tts_script_lines: "Sentence one. Sentence two.",
      };
      const chapter2WithTts = {
        ...chapter2,
        tts_script_lines: "Sentence three. Sentence four. [S2 Pro Formatted]",
      };

      expect(llmClient.rewriteTextForTts).toHaveBeenCalledWith(
        "Sentence one. Sentence two. Sentence three. Sentence four."
      );
      expect(llmClient.alignTtsToChapters).toHaveBeenCalledWith(
        [chapter1, chapter2],
        "Sentence one. Sentence two. Sentence three. Sentence four. [S2 Pro Formatted]"
      );

      expect(prisma.videoProject.update).toHaveBeenCalledWith({
        where: { id: 42 },
        data: {
          ttsRewriteSec: expect.any(Number),
          status: VideoProjectStatus.TTS_SCRIPT_REWRITING_COMPLETED,
        },
      });

      expect(prisma.videoProject.update).toHaveBeenCalledWith({
        where: { id: 42 },
        data: { status: VideoProjectStatus.PARTS_CREATION_IN_PROGRESS },
      });

      // Check parts creation with cached chapterPrompt
      expect(prisma.videoPart.create).toHaveBeenNthCalledWith(1, {
        data: {
          projectId: 42,
          personaId: 1,
          sequenceNumber: 1,
          partText: "Sentence one. Sentence two.",
          ttsText: "Sentence one. Sentence two.",
          chapterPrompt: JSON.stringify(chapter1WithTts),
          audioStatus: PartAssetStatus.PENDING,
        },
      });

      expect(prisma.videoPart.create).toHaveBeenNthCalledWith(2, {
        data: {
          projectId: 42,
          personaId: 1,
          sequenceNumber: 2,
          partText: "Sentence three. Sentence four.",
          ttsText: "Sentence three. Sentence four. [S2 Pro Formatted]",
          chapterPrompt: JSON.stringify(chapter2WithTts),
          audioStatus: PartAssetStatus.PENDING,
        },
      });

      // Check completion status
      expect(prisma.videoProject.update).toHaveBeenCalledWith({
        where: { id: 42 },
        data: {
          partsCreationSec: expect.any(Number),
          status: VideoProjectStatus.PARTS_CREATION_COMPLETED,
        },
      });

      expect(result.partsCount).toBe(2);
      expect(result.project.status).toBe(VideoProjectStatus.PARTS_CREATION_COMPLETED);

      jest.restoreAllMocks();
    });

    it("should pass roughLengthInMins to database creation and llmClient.generateScript", async () => {
      jest.spyOn(fs, "existsSync").mockReturnValue(true);
      jest.spyOn(fs, "readFileSync").mockReturnValue("Video prompt guidelines content");

      const mockPersona = {
        id: 1,
        name: "Tech Guru",
        topics: ["AI"],
        referenceImages: ["ref1.png"],
        videoPromptPath: "storage/personas/1/video_prompt.md",
      };

      const mockProject = {
        id: 43,
        personaId: 1,
        rawInputText: "Quantum computing intro",
        roughLengthInMins: 2.5,
        status: VideoProjectStatus.PENDING,
      };

      const mockProjectWithPersona = {
        ...mockProject,
        persona: mockPersona,
      };

      (prisma.persona.findUnique as jest.Mock).mockResolvedValue(mockPersona);
      (prisma.videoProject.create as jest.Mock).mockResolvedValue(mockProject);
      (prisma.videoProject.findUnique as jest.Mock).mockResolvedValue(mockProjectWithPersona);
      (prisma.videoProject.update as jest.Mock).mockImplementation(({ data }) => {
        return Promise.resolve({
          ...mockProjectWithPersona,
          ...data,
        });
      });
      (llmClient.generateScript as jest.Mock).mockResolvedValue("Quantum sentence.");

      await pipelineService.initiateProject(1, "Quantum computing intro", 2.5);

      expect(prisma.videoProject.create).toHaveBeenCalledWith({
        data: {
          personaId: 1,
          rawInputText: "Quantum computing intro",
          roughLengthInMins: 2.5,
          status: VideoProjectStatus.PENDING,
        },
      });

      expect(llmClient.generateScript).toHaveBeenCalledWith(
        "Write a video script about: Quantum computing intro. Target length: approximately 2.5 minute(s).",
        ["AI"],
        2.5
      );

      jest.restoreAllMocks();
    });

    it("should load writing DNA, script prompt, visual DNA, and video prompt files when paths exist in persona", async () => {
      jest.spyOn(fs, "existsSync").mockReturnValue(true);
      jest.spyOn(fs, "readFileSync").mockImplementation((path: unknown) => {
        if (path === "storage/personas/1/writing_dna.md") return "Writing DNA text content.";
        if (path === "storage/personas/1/script_prompt.md") return "Script prompt text content.";
        if (path === "storage/personas/1/visual_dna.md") return "Visual DNA text content.";
        if (path === "storage/personas/1/video_prompt.md") return "Video prompt text content.";
        return "";
      });

      const mockPersona = {
        id: 1,
        name: "Tech Guru",
        topics: ["AI"],
        referenceImages: ["ref1.png"],
        writingDnaPath: "storage/personas/1/writing_dna.md",
        scriptPromptPath: "storage/personas/1/script_prompt.md",
        visualDnaPath: "storage/personas/1/visual_dna.md",
        videoPromptPath: "storage/personas/1/video_prompt.md",
      };

      const mockProject = {
        id: 44,
        personaId: 1,
        rawInputText: "AI revolution",
        status: VideoProjectStatus.PENDING,
      };

      const mockProjectWithPersona = {
        ...mockProject,
        persona: mockPersona,
      };

      (prisma.persona.findUnique as jest.Mock).mockResolvedValue(mockPersona);
      (prisma.videoProject.create as jest.Mock).mockResolvedValue(mockProject);
      (prisma.videoProject.findUnique as jest.Mock).mockResolvedValue(mockProjectWithPersona);
      (prisma.videoProject.update as jest.Mock).mockImplementation(({ data }) => {
        return Promise.resolve({
          ...mockProjectWithPersona,
          ...data,
        });
      });
      (llmClient.generateScript as jest.Mock).mockResolvedValue("AI script sentence one. AI script sentence two.");

      await pipelineService.initiateProject(1, "AI revolution");

      const expectedPrompt =
        "Write a video script about: AI revolution.\n\n" +
        "Writing DNA Guidelines:\nWriting DNA text content.\n\n" +
        "Script Prompt Guidelines:\nScript prompt text content.";

      expect(llmClient.generateScript).toHaveBeenCalledWith(
        expectedPrompt,
        ["AI"],
        undefined
      );

      const expectedVideoPromptGuidelines =
        "Visual DNA Guidelines:\nVisual DNA text content.\n\n" +
        "Video Prompt Guidelines:\nVideo prompt text content.";

      expect(llmClient.generateVideoChapters).toHaveBeenCalledWith(
        "AI script sentence one. AI script sentence two.",
        expectedVideoPromptGuidelines
      );

      jest.restoreAllMocks();
    });

    it("should throw an error if persona has no videoPromptPath or file missing", async () => {
      jest.spyOn(fs, "existsSync").mockReturnValue(false);

      const mockPersona = {
        id: 1,
        name: "Tech Guru",
        topics: ["AI"],
        referenceImages: ["ref1.png"],
        videoPromptPath: "storage/personas/1/missing_video_prompt.md",
      };

      const mockProject = {
        id: 45,
        personaId: 1,
        rawInputText: "Missing prompt test",
        status: VideoProjectStatus.PENDING,
      };

      const mockProjectWithPersona = {
        ...mockProject,
        persona: mockPersona,
      };

      (prisma.persona.findUnique as jest.Mock).mockResolvedValue(mockPersona);
      (prisma.videoProject.create as jest.Mock).mockResolvedValue(mockProject);
      (prisma.videoProject.findUnique as jest.Mock).mockResolvedValue(mockProjectWithPersona);
      (prisma.videoProject.update as jest.Mock).mockImplementation(({ data }) => {
        return Promise.resolve({
          ...mockProjectWithPersona,
          ...data,
        });
      });
      (llmClient.generateScript as jest.Mock).mockResolvedValue("Draft script text.");

      await expect(pipelineService.initiateProject(1, "Missing prompt test")).rejects.toThrow(
        'Persona video prompt path "storage/personas/1/missing_video_prompt.md" does not exist or is missing'
      );

      jest.restoreAllMocks();
    });
  });

  describe("planVideoAssetsForProject", () => {
    it("should plan and create video assets for all parts of a project using chapterPrompt and audioDuration", async () => {
      const mockParts = [
        {
          id: 101,
          projectId: 50,
          sequenceNumber: 1,
          partText: "Part 1 text",
          chapterPrompt: JSON.stringify({ prompt: "Scene 1 visual" }),
          audioDuration: 6.5,
          assets: [],
        },
      ];

      (prisma.videoPart.findMany as jest.Mock).mockResolvedValue(mockParts);
      (prisma.videoPartAsset.create as jest.Mock).mockResolvedValue({
        id: 901,
        projectId: 50,
        videoPartId: 101,
        assetType: AssetType.VIDEO,
        desiredDuration: 6.5,
      });

      const count = await pipelineService.planVideoAssetsForProject(50);

      expect(count).toBe(1);
      expect(prisma.videoPartAsset.create).toHaveBeenCalledWith({
        data: {
          projectId: 50,
          videoPartId: 101,
          assetType: AssetType.VIDEO,
          prompt: JSON.stringify({ prompt: "Scene 1 visual" }),
          desiredDuration: 6.5,
          status: PartAssetStatus.PENDING,
        },
      });
    });
  });
});
