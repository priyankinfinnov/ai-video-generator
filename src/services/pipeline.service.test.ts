import { pipelineService } from "./pipeline.service";
import { prisma } from "../config/db";
import { llmClient } from "./ai/llm.client";
import { VideoProjectStatus, PartAssetStatus, AssetType, ProjectType, ProjectLanguage } from "@prisma/client";
import fs from "fs";

// Mock the DB and LLM client
jest.mock("../config/db", () => ({
  prisma: {
    $transaction: jest.fn((promisesOrFn) =>
      Array.isArray(promisesOrFn) ? Promise.all(promisesOrFn) : promisesOrFn(prisma)
    ),
    persona: {
      findUnique: jest.fn(),
      findFirst: jest.fn((args) => (prisma.persona.findUnique as jest.Mock)(args)),
    },
    videoProject: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn((args) => (prisma.videoProject.findUnique as jest.Mock)(args)),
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
    scriptIterationLog: {
      create: jest.fn(),
      findMany: jest.fn(),
    },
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
      EXPORT_BASE_DIR: "./storage/exports",
      CRON_INTERVAL: "* * * * *",
      NODE_ENV: "test",
      PORT: 6001
    }
  };
});

jest.mock("./ai/llm.client", () => ({
  llmClient: {
    generateScript: jest.fn(),
    refineScript: jest.fn(),
    rewriteChaptersForTts: jest.fn().mockImplementation((chapters: Array<Record<string, unknown>>) =>
      Promise.resolve(
        chapters.map((c, i) => ({
          ...c,
          tts_script_lines: i === chapters.length - 1 ? `${c.text || c.script_lines_covered} [S2 Pro Formatted]` : (c.text || c.script_lines_covered),
        }))
      )
    ),
    splitScriptIntoChapters: jest.fn().mockImplementation((_script: string) => Promise.resolve([
      { chapter: 1, text: "Sentence one. Sentence two." },
      { chapter: 2, text: "Sentence three. Sentence four." }
    ])),
    generateVideoChapters: jest.fn(),
    verifyScriptLanguage: jest.fn().mockResolvedValue(true),
    translateScript: jest.fn().mockImplementation((script: string, targetLang: string) => Promise.resolve(`${script} [Translated to ${targetLang}]`)),
    evaluateScriptWithJudge: jest.fn().mockResolvedValue({ verdict: "PASS", overall_score: 92 }),
    improveScriptWithJudgeFeedback: jest.fn().mockImplementation((params: { script: string }) => Promise.resolve(`${params.script} [Improved]`)),
  },
}));

describe("PipelineService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (llmClient.rewriteChaptersForTts as jest.Mock).mockImplementation((chapters: Array<Record<string, unknown>>) =>
      Promise.resolve(
        chapters.map((c, i) => ({
          ...c,
          tts_script_lines: i === chapters.length - 1 ? `${c.text || c.script_lines_covered} [S2 Pro Formatted]` : (c.text || c.script_lines_covered),
        }))
      )
    );
    (llmClient.splitScriptIntoChapters as jest.Mock).mockImplementation((_script: string) => Promise.resolve([
      { chapter: 1, text: "Sentence one. Sentence two." },
      { chapter: 2, text: "Sentence three. Sentence four." }
    ]));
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
    (llmClient.verifyScriptLanguage as jest.Mock).mockResolvedValue(true);
    (llmClient.translateScript as jest.Mock).mockImplementation((script: string, targetLang: string) =>
      Promise.resolve(`${script} [Translated to ${targetLang}]`)
    );
    (llmClient.evaluateScriptWithJudge as jest.Mock).mockResolvedValue({ verdict: "PASS", overall_score: 92 });
    (llmClient.improveScriptWithJudgeFeedback as jest.Mock).mockImplementation((params: { script: string }) =>
      Promise.resolve(`${params.script} [Improved]`)
    );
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
        characterSheetPath: "ref1.png",
        headPicturePath: null,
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
          generatedScript: null,
          wordCount: null,
          type: ProjectType.FULL_AI_GENERATED_VIDEO,
          language: ProjectLanguage.ENGLISH,
          status: VideoProjectStatus.PENDING,
          isPublished: false,
          publishedLink: null,
          teamId: 1,
        },
      });

      // Verify sequence of status updates
      expect(prisma.videoProject.update).toHaveBeenCalledWith({
        where: { id: 42 },
        data: { status: VideoProjectStatus.SCRIPT_GENERATION_IN_PROGRESS },
      });

      expect(llmClient.generateScript).toHaveBeenCalledWith(
        "Write a video script about: Why AI is the future. Target word count approximately 130 words.",
        ["AI", "Tech"],
        undefined
      );

      expect(prisma.videoProject.update).toHaveBeenCalledWith({
        where: { id: 42 },
        data: {
          generatedScript: "Sentence one. Sentence two. Sentence three. Sentence four.",
          wordCount: 8,
          scriptGenSec: expect.any(Number),
          status: VideoProjectStatus.SCRIPT_GENERATION_COMPLETED,
        },
      });

      expect(prisma.videoProject.update).toHaveBeenCalledWith({
        where: { id: 42 },
        data: { status: VideoProjectStatus.PARTS_SPLITTING_IN_PROGRESS },
      });

      expect(llmClient.splitScriptIntoChapters).toHaveBeenCalledWith(
        "Sentence one. Sentence two. Sentence three. Sentence four."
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

      expect(llmClient.rewriteChaptersForTts).toHaveBeenCalledWith([
        { chapter: 1, text: "Sentence one. Sentence two." },
        { chapter: 2, text: "Sentence three. Sentence four." }
      ]);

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

      // Check parts creation without initial chapterPrompt
      expect(prisma.videoPart.create).toHaveBeenNthCalledWith(1, {
        data: {
          projectId: 42,
          personaId: 1,
          sequenceNumber: 1,
          partText: "Sentence one. Sentence two.",
          ttsText: "Sentence one. Sentence two.",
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

    it("should skip LLM script generation when generatedScript is pre-supplied", async () => {
      const mockPersona = {
        id: 1,
        name: "Tech Guru",
        topics: ["AI", "Tech"],
        characterSheetPath: "ref1.png",
        headPicturePath: null,
      };

      const mockProject = {
        id: 50,
        personaId: 1,
        rawInputText: null,
        generatedScript: "Pre-written sentence one. Pre-written sentence two.",
        roughLengthInMins: null,
        wordCount: 6,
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

      const result = await pipelineService.initiateProject(1, undefined, 10.0, "Pre-written sentence one. Pre-written sentence two.");

      expect(prisma.videoProject.create).toHaveBeenCalledWith({
        data: {
          personaId: 1,
          rawInputText: null,
          roughLengthInMins: 0.05,
          generatedScript: "Pre-written sentence one. Pre-written sentence two.",
          wordCount: 6,
          type: ProjectType.FULL_AI_GENERATED_VIDEO,
          language: ProjectLanguage.ENGLISH,
          status: VideoProjectStatus.PENDING,
          isPublished: false,
          publishedLink: null,
          teamId: 1,
        },
      });

      expect(llmClient.generateScript).not.toHaveBeenCalled();

      expect(prisma.videoProject.update).toHaveBeenCalledWith({
        where: { id: 50 },
        data: {
          generatedScript: "Pre-written sentence one. Pre-written sentence two.",
          wordCount: 6,
          roughLengthInMins: 0.05,
          scriptGenSec: 0,
          status: VideoProjectStatus.SCRIPT_GENERATION_COMPLETED,
        },
      });

      expect(llmClient.splitScriptIntoChapters).toHaveBeenCalledWith(
        "Pre-written sentence one. Pre-written sentence two."
      );
      expect(llmClient.rewriteChaptersForTts).toHaveBeenCalled();
      expect(result.partsCount).toBeGreaterThan(0);
    });

    it("should handle optional parameters correctly", async () => {
      const mockPersona = {
        id: 1,
        name: "Tech Guru",
        topics: ["AI"],
        characterSheetPath: "ref1.png",
        headPicturePath: null,
      };

      const mockProject = {
        id: 44,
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
          generatedScript: null,
          wordCount: null,
          type: ProjectType.FULL_AI_GENERATED_VIDEO,
          language: ProjectLanguage.ENGLISH,
          status: VideoProjectStatus.PENDING,
          isPublished: false,
          publishedLink: null,
          teamId: 1,
        },
      });

      expect(llmClient.generateScript).toHaveBeenCalledWith(
        "Write a video script about: Quantum computing intro. Target word count approximately 325 words.",
        ["AI"],
        2.5
      );

      jest.restoreAllMocks();
    });

    it("should load writing DNA, script prompt, visual DNA, and video prompt files when paths exist in persona", async () => {
      const originalExistsSync1 = fs.existsSync;
      const originalReadFileSync1 = fs.readFileSync;
      jest.spyOn(fs, "existsSync").mockImplementation((p: unknown) => {
        if (typeof p === "string" && p.includes("storage/personas/1/")) return true;
        return originalExistsSync1(p as fs.PathLike);
      });
      jest.spyOn(fs, "readFileSync").mockImplementation((path: unknown, options?: unknown) => {
        if (path === "storage/personas/1/writing_dna.md") return "Writing DNA text content.";
        if (path === "storage/personas/1/script_prompt.md") return "Script prompt text content.";
        if (path === "storage/personas/1/visual_dna.md") return "Visual DNA text content.";
        if (path === "storage/personas/1/video_prompt.md") return "Video prompt text content.";
        return originalReadFileSync1(path as fs.PathLike, options as Parameters<typeof fs.readFileSync>[1]);
      });

      const mockPersona = {
        id: 1,
        name: "Tech Guru",
        topics: ["AI"],
        characterSheetPath: "ref1.png",
        headPicturePath: null,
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
        "Write a video script about: AI revolution. Target word count approximately 130 words.\n\n" +
        "Writing DNA Guidelines:\nWriting DNA text content.\n\n" +
        "Script Prompt Guidelines:\nScript prompt text content.";

      expect(llmClient.generateScript).toHaveBeenCalledWith(
        expectedPrompt,
        ["AI"],
        undefined
      );

      expect(llmClient.splitScriptIntoChapters).toHaveBeenCalledWith(
        "AI script sentence one. AI script sentence two."
      );

      jest.restoreAllMocks();
    });
  });

  describe("planVideoAssetsForProject", () => {
    it("should plan and create video assets for all parts of a project using LLM generated video chapters and audioDuration", async () => {
      const mockPersona = {
        id: 1,
        videoPromptPath: "mock_video_prompt.txt",
        visualDnaPath: null,
      };

      const mockParts = [
        {
          id: 101,
          projectId: 50,
          sequenceNumber: 1,
          partText: "Part 1 text",
          audioDuration: 6.5,
          assets: [],
        },
      ];

      const mockProject = {
        id: 50,
        persona: mockPersona,
        parts: mockParts,
        generatedScript: "Part 1 text",
      };

      const originalExistsSync2 = fs.existsSync;
      const originalReadFileSync2 = fs.readFileSync;
      jest.spyOn(fs, "existsSync").mockImplementation((p: unknown) => {
        if (p === "mock_video_prompt.txt") return true;
        return originalExistsSync2(p as fs.PathLike);
      });
      jest.spyOn(fs, "readFileSync").mockImplementation((p: unknown, options?: unknown) => {
        if (p === "mock_video_prompt.txt") return "Mock prompt guidelines";
        return originalReadFileSync2(p as fs.PathLike, options as Parameters<typeof fs.readFileSync>[1]);
      });
      (llmClient.generateVideoChapters as jest.Mock).mockResolvedValue([{ prompt: "Scene 1 visual" }]);

      (prisma.videoProject.findUnique as jest.Mock).mockResolvedValue(mockProject);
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
          promptGenSec: expect.any(Number),
          status: PartAssetStatus.PENDING,
        },
      });

      jest.restoreAllMocks();
    });

    it("should create VideoPartAsset with FAILED status, null prompt, and max retries when generateVideoChapters fails", async () => {
      const mockPersona = {
        id: 1,
        videoPromptPath: "mock_video_prompt.txt",
        visualDnaPath: null,
      };

      const mockParts = [
        {
          id: 101,
          projectId: 50,
          sequenceNumber: 1,
          partText: "Part 1 text should not become prompt",
          audioDuration: 6.5,
          assets: [],
        },
      ];

      const mockProject = {
        id: 50,
        persona: mockPersona,
        parts: mockParts,
        generatedScript: "Part 1 text",
      };

      const originalExistsSync = fs.existsSync;
      const originalReadFileSync = fs.readFileSync;
      jest.spyOn(fs, "existsSync").mockImplementation((p: unknown) => {
        if (p === "mock_video_prompt.txt") return true;
        return originalExistsSync(p as fs.PathLike);
      });
      jest.spyOn(fs, "readFileSync").mockImplementation((p: unknown, options?: unknown) => {
        if (p === "mock_video_prompt.txt") return "Mock prompt guidelines";
        return originalReadFileSync(p as fs.PathLike, options as Parameters<typeof fs.readFileSync>[1]);
      });
      (llmClient.generateVideoChapters as jest.Mock).mockRejectedValue(new Error("LLM generation failed"));

      (prisma.videoProject.findUnique as jest.Mock).mockResolvedValue(mockProject);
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
          prompt: null,
          desiredDuration: 6.5,
          promptGenSec: 0,
          status: PartAssetStatus.FAILED,
          retryCount: 0,
        },
      });

      jest.restoreAllMocks();
    });

    describe("retryFailedVideoPromptsForProject", () => {
      it("should retry video prompt generation for up to 5 sequential assets missing prompt and update status to PENDING", async () => {
        const mockPersona = {
          id: 1,
          videoPromptPath: "mock_video_prompt.txt",
          visualDnaPath: null,
        };

        const mockProject = {
          id: 97,
          persona: mockPersona,
        };

        const mockCandidateAssets = [
          {
            id: 601,
            projectId: 97,
            assetType: AssetType.VIDEO,
            prompt: null,
            status: PartAssetStatus.FAILED,
            retryCount: 0,
            videoPart: { id: 61, sequenceNumber: 61, partText: "Chapter 61 text", audioDuration: 10 },
          },
          {
            id: 602,
            projectId: 97,
            assetType: AssetType.VIDEO,
            prompt: null,
            status: PartAssetStatus.FAILED,
            retryCount: 0,
            videoPart: { id: 62, sequenceNumber: 62, partText: "Chapter 62 text", audioDuration: 12 },
          },
        ];

        const originalExistsSync = fs.existsSync;
        const originalReadFileSync = fs.readFileSync;
        jest.spyOn(fs, "existsSync").mockImplementation((p: unknown) => {
          if (p === "mock_video_prompt.txt") return true;
          return originalExistsSync(p as fs.PathLike);
        });
        jest.spyOn(fs, "readFileSync").mockImplementation((p: unknown, options?: unknown) => {
          if (p === "mock_video_prompt.txt") return "Mock prompt guidelines";
          return originalReadFileSync(p as fs.PathLike, options as Parameters<typeof fs.readFileSync>[1]);
        });

        (prisma.videoProject.findUnique as jest.Mock).mockResolvedValue(mockProject);
        (prisma.videoPartAsset.findMany as jest.Mock).mockResolvedValue(mockCandidateAssets);
        (prisma.videoPartAsset.update as jest.Mock).mockResolvedValue({});

        const mockChapters = [
          { prompt: "Visual prompt 61" },
          { prompt: "Visual prompt 62" },
        ];
        (llmClient.generateVideoChapters as jest.Mock).mockResolvedValue(mockChapters);

        const updatedCount = await pipelineService.retryFailedVideoPromptsForProject(97);

        expect(updatedCount).toBe(2);
        expect(llmClient.generateVideoChapters).toHaveBeenCalledWith(
          expect.stringContaining("Chapter 61:"),
          "Mock prompt guidelines"
        );
        expect(prisma.videoPartAsset.update).toHaveBeenCalledWith({
          where: { id: 601 },
          data: {
            prompt: JSON.stringify(mockChapters[0]),
            promptGenSec: expect.any(Number),
            status: PartAssetStatus.PENDING,
            retryCount: 0,
          },
        });

        jest.restoreAllMocks();
      });

      it("should increment retryCount and set status to FAILED when generateVideoChapters throws during retry", async () => {
        const mockPersona = {
          id: 1,
          videoPromptPath: "mock_video_prompt.txt",
          visualDnaPath: null,
        };

        const mockProject = {
          id: 97,
          persona: mockPersona,
        };

        const mockCandidateAssets = [
          {
            id: 601,
            projectId: 97,
            assetType: AssetType.VIDEO,
            prompt: null,
            status: PartAssetStatus.FAILED,
            retryCount: 0,
            videoPart: { id: 61, sequenceNumber: 61, partText: "Chapter 61 text", audioDuration: 10 },
          },
        ];

        const originalExistsSync = fs.existsSync;
        const originalReadFileSync = fs.readFileSync;
        jest.spyOn(fs, "existsSync").mockImplementation((p: unknown) => {
          if (p === "mock_video_prompt.txt") return true;
          return originalExistsSync(p as fs.PathLike);
        });
        jest.spyOn(fs, "readFileSync").mockImplementation((p: unknown, options?: unknown) => {
          if (p === "mock_video_prompt.txt") return "Mock prompt guidelines";
          return originalReadFileSync(p as fs.PathLike, options as Parameters<typeof fs.readFileSync>[1]);
        });

        (prisma.videoProject.findUnique as jest.Mock).mockResolvedValue(mockProject);
        (prisma.videoPartAsset.findMany as jest.Mock).mockResolvedValue(mockCandidateAssets);
        (prisma.videoPartAsset.update as jest.Mock).mockResolvedValue({});
        (llmClient.generateVideoChapters as jest.Mock).mockRejectedValue(new Error("LLM timeout"));

        await expect(pipelineService.retryFailedVideoPromptsForProject(97)).rejects.toThrow("LLM timeout");

        expect(prisma.videoPartAsset.update).toHaveBeenCalledWith({
          where: { id: 601 },
          data: {
            status: PartAssetStatus.FAILED,
            retryCount: 1,
          },
        });

        jest.restoreAllMocks();
      });
    });

    it("should batch generateVideoChapters calls into 5 chapters per LLM request for large project parts", async () => {
      const mockPersona = {
        id: 1,
        videoPromptPath: "mock_video_prompt.txt",
        visualDnaPath: null,
      };

      // Create 12 mock video parts
      const mockParts = Array.from({ length: 12 }, (_, idx) => ({
        id: 100 + idx + 1,
        projectId: 60,
        sequenceNumber: idx + 1,
        partText: `Part ${idx + 1} text`,
        audioDuration: 5.0,
        assets: [],
      }));

      const mockProject = {
        id: 60,
        persona: mockPersona,
        parts: mockParts,
        generatedScript: "Full script",
      };

      const originalExistsSync = fs.existsSync;
      const originalReadFileSync = fs.readFileSync;
      jest.spyOn(fs, "existsSync").mockImplementation((p: unknown) => {
        if (p === "mock_video_prompt.txt") return true;
        return originalExistsSync(p as fs.PathLike);
      });
      jest.spyOn(fs, "readFileSync").mockImplementation((p: unknown, options?: unknown) => {
        if (p === "mock_video_prompt.txt") return "Mock prompt guidelines";
        return originalReadFileSync(p as fs.PathLike, options as Parameters<typeof fs.readFileSync>[1]);
      });

      (llmClient.generateVideoChapters as jest.Mock)
        .mockResolvedValueOnce([{ prompt: "Ch 1" }, { prompt: "Ch 2" }, { prompt: "Ch 3" }, { prompt: "Ch 4" }, { prompt: "Ch 5" }])
        .mockResolvedValueOnce([{ prompt: "Ch 6" }, { prompt: "Ch 7" }, { prompt: "Ch 8" }, { prompt: "Ch 9" }, { prompt: "Ch 10" }])
        .mockResolvedValueOnce([{ prompt: "Ch 11" }, { prompt: "Ch 12" }]);

      (prisma.videoProject.findUnique as jest.Mock).mockResolvedValue(mockProject);
      (prisma.videoPartAsset.create as jest.Mock).mockResolvedValue({ id: 999 });

      const count = await pipelineService.planVideoAssetsForProject(60);

      expect(count).toBe(12);
      expect(llmClient.generateVideoChapters).toHaveBeenCalledTimes(3);

      // Verify first batch (parts 1..5)
      const firstCallScript = (llmClient.generateVideoChapters as jest.Mock).mock.calls[0][0];
      expect(firstCallScript).toContain("Chapter 1:");
      expect(firstCallScript).toContain("Chapter 5:");
      expect(firstCallScript).not.toContain("Chapter 6:");

      // Verify second batch (parts 6..10)
      const secondCallScript = (llmClient.generateVideoChapters as jest.Mock).mock.calls[1][0];
      expect(secondCallScript).toContain("Chapter 6:");
      expect(secondCallScript).toContain("Chapter 10:");
      expect(secondCallScript).not.toContain("Chapter 11:");

      // Verify third batch (parts 11..12)
      const thirdCallScript = (llmClient.generateVideoChapters as jest.Mock).mock.calls[2][0];
      expect(thirdCallScript).toContain("Chapter 11:");
      expect(thirdCallScript).toContain("Chapter 12:");

      expect(prisma.videoPartAsset.create).toHaveBeenCalledTimes(12);

      jest.restoreAllMocks();
    });

    it("should translate the script if verifyScriptLanguage returns false", async () => {
      const mockPersona = {
        id: 1,
        name: "Tech Guru",
        topics: ["AI"],
      };

      const mockProject = {
        id: 101,
        personaId: 1,
        persona: mockPersona,
        rawInputText: "Hola mundo",
        language: ProjectLanguage.GERMAN,
        generatedScript: "Hola mundo en español",
        status: VideoProjectStatus.PENDING,
      };

      (prisma.videoProject.findUnique as jest.Mock).mockResolvedValue(mockProject);
      (prisma.videoProject.update as jest.Mock).mockImplementation(({ data }) => Promise.resolve({ ...mockProject, ...data }));
      (llmClient.verifyScriptLanguage as jest.Mock).mockResolvedValueOnce(false);
      (llmClient.translateScript as jest.Mock).mockResolvedValueOnce("Hallo Welt auf Deutsch");

      await pipelineService.processPendingProject(101);

      expect(llmClient.verifyScriptLanguage).toHaveBeenCalledWith("Hola mundo en español", ProjectLanguage.GERMAN);
      expect(llmClient.translateScript).toHaveBeenCalledWith("Hola mundo en español", ProjectLanguage.GERMAN);
      expect(llmClient.splitScriptIntoChapters).toHaveBeenCalledWith("Hallo Welt auf Deutsch");
    });

    it("should evaluate script with judge and log attempt 1 to ScriptIterationLog when judge passes initially", async () => {
      const originalExistsSync = fs.existsSync;
      const originalReadFileSync = fs.readFileSync;
      jest.spyOn(fs, "existsSync").mockImplementation((p: unknown) => {
        if (typeof p === "string" && p.includes("script_judge.md")) return true;
        return originalExistsSync(p as fs.PathLike);
      });
      jest.spyOn(fs, "readFileSync").mockImplementation((path: unknown, options?: unknown) => {
        if (typeof path === "string" && path.includes("script_judge.md")) return "Judge prompt template for {{SCRIPT}}";
        return originalReadFileSync(path as fs.PathLike, options as Parameters<typeof fs.readFileSync>[1]);
      });

      const mockPersona = {
        id: 1,
        name: "Tech Guru",
        topics: ["Self improvement"],
        scriptJudgePath: "storage/personas/1/1_script_judge.md",
      };

      const mockProject = {
        id: 201,
        personaId: 1,
        persona: mockPersona,
        rawInputText: "Overcoming procrastination",
        generatedScript: "Initial high quality script about discipline. Subscribe for more.",
        status: VideoProjectStatus.PENDING,
      };

      (prisma.videoProject.findUnique as jest.Mock).mockResolvedValue(mockProject);
      (prisma.videoProject.update as jest.Mock).mockImplementation(({ data }) => Promise.resolve({ ...mockProject, ...data }));
      (llmClient.evaluateScriptWithJudge as jest.Mock).mockResolvedValueOnce({
        verdict: "PASS",
        overall_score: 95,
      });

      await pipelineService.processPendingProject(201);

      expect(llmClient.evaluateScriptWithJudge).toHaveBeenCalledTimes(1);
      expect(llmClient.improveScriptWithJudgeFeedback).not.toHaveBeenCalled();
      expect(prisma.scriptIterationLog.create).toHaveBeenCalledWith({
        data: {
          projectId: 201,
          attemptNumber: 1,
          scriptText: "Initial high quality script about discipline. Subscribe for more.",
          verdict: "PASS",
          score: 95,
          judgeFeedback: JSON.stringify({ verdict: "PASS", overall_score: 95 }),
          judgeGenSec: expect.any(Number),
        },
      });
      expect(llmClient.splitScriptIntoChapters).toHaveBeenCalledWith("Initial high quality script about discipline. Subscribe for more.");

      jest.restoreAllMocks();
    });

    it("should improve script and log multiple attempts when judge initially fails and passes on attempt 2", async () => {
      const originalExistsSync = fs.existsSync;
      const originalReadFileSync = fs.readFileSync;
      jest.spyOn(fs, "existsSync").mockImplementation((p: unknown) => {
        if (typeof p === "string" && p.includes("script_judge.md")) return true;
        return originalExistsSync(p as fs.PathLike);
      });
      jest.spyOn(fs, "readFileSync").mockImplementation((path: unknown, options?: unknown) => {
        if (typeof path === "string" && path.includes("script_judge.md")) return "Judge prompt template for {{SCRIPT}}";
        return originalReadFileSync(path as fs.PathLike, options as Parameters<typeof fs.readFileSync>[1]);
      });

      const mockPersona = {
        id: 1,
        name: "Tech Guru",
        topics: ["Self improvement"],
        scriptJudgePath: "storage/personas/1/1_script_judge.md",
      };

      const mockProject = {
        id: 202,
        personaId: 1,
        persona: mockPersona,
        rawInputText: "Focus tips",
        generatedScript: "Weak draft lacking hook and CTA.",
        status: VideoProjectStatus.PENDING,
      };

      (prisma.videoProject.findUnique as jest.Mock).mockResolvedValue(mockProject);
      (prisma.videoProject.update as jest.Mock).mockImplementation(({ data }) => Promise.resolve({ ...mockProject, ...data }));

      // Attempt 1 fails, Attempt 2 passes
      (llmClient.evaluateScriptWithJudge as jest.Mock)
        .mockResolvedValueOnce({
          verdict: "REVISE",
          overall_score: 70,
          critical_flaws: ["Missing hook", "Missing CTA"],
        })
        .mockResolvedValueOnce({
          verdict: "PASS",
          overall_score: 90,
        });

      (llmClient.improveScriptWithJudgeFeedback as jest.Mock).mockResolvedValueOnce("Improved script with strong hook and CTA.");

      await pipelineService.processPendingProject(202);

      expect(llmClient.evaluateScriptWithJudge).toHaveBeenCalledTimes(2);
      expect(llmClient.improveScriptWithJudgeFeedback).toHaveBeenCalledTimes(1);

      expect(prisma.scriptIterationLog.create).toHaveBeenNthCalledWith(1, {
        data: {
          projectId: 202,
          attemptNumber: 1,
          scriptText: "Weak draft lacking hook and CTA.",
          verdict: "REVISE",
          score: 70,
          judgeFeedback: expect.stringContaining("REVISE"),
          judgeGenSec: expect.any(Number),
        },
      });

      expect(prisma.scriptIterationLog.create).toHaveBeenNthCalledWith(2, {
        data: {
          projectId: 202,
          attemptNumber: 2,
          scriptText: "Improved script with strong hook and CTA.",
          verdict: "PASS",
          score: 90,
          judgeFeedback: expect.stringContaining("PASS"),
          judgeGenSec: expect.any(Number),
        },
      });

      expect(llmClient.splitScriptIntoChapters).toHaveBeenCalledWith("Improved script with strong hook and CTA.");

      jest.restoreAllMocks();
    });

    it("should cap improvement iterations at 3 and proceed with the latest revised script", async () => {
      const originalExistsSync = fs.existsSync;
      const originalReadFileSync = fs.readFileSync;
      jest.spyOn(fs, "existsSync").mockImplementation((p: unknown) => {
        if (typeof p === "string" && p.includes("script_judge.md")) return true;
        return originalExistsSync(p as fs.PathLike);
      });
      jest.spyOn(fs, "readFileSync").mockImplementation((path: unknown, options?: unknown) => {
        if (typeof path === "string" && path.includes("script_judge.md")) return "Judge prompt template for {{SCRIPT}}";
        return originalReadFileSync(path as fs.PathLike, options as Parameters<typeof fs.readFileSync>[1]);
      });

      const mockPersona = {
        id: 1,
        name: "Tech Guru",
        topics: ["Self improvement"],
        scriptJudgePath: "storage/personas/1/1_script_judge.md",
      };

      const mockProject = {
        id: 203,
        personaId: 1,
        persona: mockPersona,
        rawInputText: "Focus tips",
        generatedScript: "Draft version 1",
        status: VideoProjectStatus.PENDING,
      };

      (prisma.videoProject.findUnique as jest.Mock).mockResolvedValue(mockProject);
      (prisma.videoProject.update as jest.Mock).mockImplementation(({ data }) => Promise.resolve({ ...mockProject, ...data }));

      // Always returns score 75 (failing)
      (llmClient.evaluateScriptWithJudge as jest.Mock).mockResolvedValue({
        verdict: "REVISE",
        overall_score: 75,
      });

      (llmClient.improveScriptWithJudgeFeedback as jest.Mock)
        .mockResolvedValueOnce("Draft version 2 (Improvement 1)")
        .mockResolvedValueOnce("Draft version 3 (Improvement 2)")
        .mockResolvedValueOnce("Draft version 4 (Improvement 3)");

      await pipelineService.processPendingProject(203);

      // 1 initial evaluation + 3 improvement evaluations = 4 evaluations total
      expect(llmClient.evaluateScriptWithJudge).toHaveBeenCalledTimes(4);
      expect(llmClient.improveScriptWithJudgeFeedback).toHaveBeenCalledTimes(3);
      expect(prisma.scriptIterationLog.create).toHaveBeenCalledTimes(4);

      expect(prisma.scriptIterationLog.create).toHaveBeenNthCalledWith(1, { data: expect.objectContaining({ attemptNumber: 1, scriptText: "Draft version 1" }) });
      expect(prisma.scriptIterationLog.create).toHaveBeenNthCalledWith(2, { data: expect.objectContaining({ attemptNumber: 2, scriptText: "Draft version 2 (Improvement 1)" }) });
      expect(prisma.scriptIterationLog.create).toHaveBeenNthCalledWith(3, { data: expect.objectContaining({ attemptNumber: 3, scriptText: "Draft version 3 (Improvement 2)" }) });
      expect(prisma.scriptIterationLog.create).toHaveBeenNthCalledWith(4, { data: expect.objectContaining({ attemptNumber: 4, scriptText: "Draft version 4 (Improvement 3)" }) });

      expect(llmClient.splitScriptIntoChapters).toHaveBeenCalledWith("Draft version 4 (Improvement 3)");

      jest.restoreAllMocks();
    });
  });

  describe("createTalkingHeadAssetsForProject", () => {
    it("should create TALKING_HEAD VideoPartAsset for each part of a project", async () => {
      const mockProject = {
        id: 70,
        type: ProjectType.TALKING_HEAD_VIDEO,
        parts: [
          { id: 701, audioDuration: 4.5, assets: [] },
          { id: 702, audioDuration: 6.0, assets: [] },
        ],
      };

      (prisma.videoProject.findUnique as jest.Mock).mockResolvedValue(mockProject);
      (prisma.videoPartAsset.create as jest.Mock).mockResolvedValue({ id: 999 });

      const count = await pipelineService.createTalkingHeadAssetsForProject(70);

      expect(count).toBe(2);
      expect(prisma.videoPartAsset.create).toHaveBeenNthCalledWith(1, {
        data: {
          projectId: 70,
          videoPartId: 701,
          assetType: AssetType.TALKING_HEAD,
          prompt: undefined,
          desiredDuration: 4.5,
          status: PartAssetStatus.PENDING,
        },
      });
      expect(prisma.videoPartAsset.create).toHaveBeenNthCalledWith(2, {
        data: {
          projectId: 70,
          videoPartId: 702,
          assetType: AssetType.TALKING_HEAD,
          prompt: undefined,
          desiredDuration: 6.0,
          status: PartAssetStatus.PENDING,
        },
      });
    });
  });

  describe("createProject and updateProject with publishedLink", () => {
    it("should pass publishedLink when creating project via createProject", async () => {
      const mockPersona = { id: 1, name: "Test" };
      const mockCreated = { id: 80, personaId: 1, publishedLink: "https://youtu.be/test1234" };

      (prisma.persona.findUnique as jest.Mock).mockResolvedValue(mockPersona);
      (prisma.videoProject.create as jest.Mock).mockResolvedValue(mockCreated);

      const res = await pipelineService.createProject(
        1,
        "Custom raw input",
        undefined,
        undefined,
        ProjectType.FULL_AI_GENERATED_VIDEO,
        ProjectLanguage.ENGLISH,
        true,
        "https://youtu.be/test1234"
      );

      expect(prisma.videoProject.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          personaId: 1,
          isPublished: true,
          publishedLink: "https://youtu.be/test1234",
        }),
      });
      expect(res).toEqual(mockCreated);
    });

    it("should update project with isPublished and publishedLink", async () => {
      const existing = { id: 80, personaId: 1, isPublished: false, publishedLink: null };
      const updated = { id: 80, personaId: 1, isPublished: true, publishedLink: "https://youtube.com/watch?v=xyz" };

      (prisma.videoProject.findUnique as jest.Mock).mockResolvedValue(existing);
      (prisma.videoProject.update as jest.Mock).mockResolvedValue(updated);

      const res = await pipelineService.updateProject(80, {
        isPublished: true,
        publishedLink: "https://youtube.com/watch?v=xyz",
      });

      expect(prisma.videoProject.findUnique).toHaveBeenCalledWith({ where: { id: 80 } });
      expect(prisma.videoProject.update).toHaveBeenCalledWith({
        where: { id: 80 },
        data: {
          isPublished: true,
          publishedLink: "https://youtube.com/watch?v=xyz",
        },
      });
      expect(res).toEqual(updated);
    });

    it("should throw error if project to update does not exist", async () => {
      (prisma.videoProject.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(
        pipelineService.updateProject(999, { publishedLink: "https://youtube.com" })
      ).rejects.toThrow("Video project with ID 999 not found");
    });
  });
});

