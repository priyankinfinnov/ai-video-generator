import { shortsService, FramingShotDecision } from "./shorts.service";
import { prisma } from "../config/db";
import { ShortsProjectStatus, ShortsClipStatus } from "@prisma/client";

jest.mock("../config/db", () => ({
  prisma: {
    videoProject: {
      findUnique: jest.fn(),
    },
    shortsProject: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    shortsClip: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
      aggregate: jest.fn(),
    },
  },
}));

jest.mock("../cron/gpuCoordinator", () => ({
  gpuCoordinator: {
    ensurePhaseEnvironment: jest.fn().mockResolvedValue(undefined),
  },
}));

describe("ShortsService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("formatTimestampedTranscript", () => {
    it("should format word-level timestamps into time-bracketed lines", () => {
      const transcription = {
        text: "Hello world and welcome to this video.",
        words: [
          { word: "Hello", start: 0.0, end: 0.5 },
          { word: "world", start: 0.5, end: 1.0 },
          { word: "and", start: 1.0, end: 1.3 },
          { word: "welcome.", start: 1.3, end: 2.0 },
          { word: "To", start: 2.1, end: 2.5 },
          { word: "this", start: 2.5, end: 2.8 },
          { word: "video.", start: 2.8, end: 3.5 },
        ],
      };

      const result = shortsService.formatTimestampedTranscript(transcription);
      expect(result).toContain("[0.00s - 2.00s] Hello world and welcome.");
      expect(result).toContain("[2.10s - 3.50s] To this video.");
    });

    it("should return raw text if words array is empty", () => {
      const transcription = {
        text: "Fallback raw script text",
        words: [],
      };
      const result = shortsService.formatTimestampedTranscript(transcription);
      expect(result).toBe("Fallback raw script text");
    });
  });

  describe("getTranscriptFromVideoParts", () => {
    it("should assemble continuous word timestamps across parts", async () => {
      const parts = [
        {
          sequenceNumber: 1,
          audioPath: null,
          audioDuration: 5.0,
          wordTimestamps: JSON.stringify({
            text: "Hello world",
            words: [
              { word: "Hello", start: 0.0, end: 1.0 },
              { word: "world", start: 1.0, end: 2.0 },
            ],
          }),
        },
        {
          sequenceNumber: 2,
          audioPath: null,
          audioDuration: 6.0,
          wordTimestamps: JSON.stringify({
            text: "Next part",
            words: [
              { word: "Next", start: 0.5, end: 1.5 },
              { word: "part", start: 1.5, end: 2.5 },
            ],
          }),
        },
      ];

      const res = await shortsService.getTranscriptFromVideoParts(parts);
      expect(res).not.toBeNull();
      expect(res!.words).toHaveLength(4);
      expect(res!.words[0].word).toBe("Hello");
      expect(res!.words[0].start).toBe(0.0);
      expect(res!.words[2].word).toBe("Next");
      expect(res!.words[2].start).toBe(5.5); // 5.0 offset + 0.5
      expect(res!.words[3].end).toBe(7.5); // 5.0 offset + 2.5
    });

    it("should return null if parts array is empty or lacks wordTimestamps", async () => {
      expect(await shortsService.getTranscriptFromVideoParts([])).toBeNull();
      expect(
        await shortsService.getTranscriptFromVideoParts([
          { sequenceNumber: 1, audioPath: null, audioDuration: 5, wordTimestamps: null },
        ])
      ).toBeNull();
    });
  });

  describe("parseOrRepairShortsJson", () => {
    it("should parse standard valid JSON array", () => {
      const json = JSON.stringify([
        {
          title: "Viral Hook 1",
          shorts_transcript: "This is the transcript.",
          virality_reason: "High curiosity.",
          segments: [
            { start_time: 10.0, end_time: 25.0, segment_transcript: "This is the transcript." },
          ],
        },
      ]);

      const result = shortsService.parseOrRepairShortsJson(json);
      expect(result).toHaveLength(1);
      expect(result[0].title).toBe("Viral Hook 1");
      expect(result[0].segments[0].start_time).toBe(10.0);
    });

    it("should strip markdown fences and parse correctly", () => {
      const raw = `\`\`\`json
[
  {
    "title": "Fenced Hook",
    "shorts_transcript": "Fenced transcript.",
    "segments": [
      { "start_time": 5.0, "end_time": 15.0, "segment_transcript": "Fenced transcript." }
    ]
  }
]
\`\`\``;

      const result = shortsService.parseOrRepairShortsJson(raw);
      expect(result).toHaveLength(1);
      expect(result[0].title).toBe("Fenced Hook");
    });

    it("should handle trailing commas and whitespace", () => {
      const raw = `[
        {
          "title": "Trailing Comma",
          "shorts_transcript": "Text",
          "segments": [
            { "start_time": 1.0, "end_time": 5.0, "segment_transcript": "Text", },
          ],
        },
      ]`;

      const result = shortsService.parseOrRepairShortsJson(raw);
      expect(result).toHaveLength(1);
      expect(result[0].title).toBe("Trailing Comma");
    });

    it("should parse multi-segment mix-and-matched shorts with non-chronological order", () => {
      const raw = JSON.stringify([
        {
          title: "Multi-Segment Spliced Hook",
          shorts_transcript: "The climax happened first. Here is how we got there.",
          virality_reason: "High retention hook from minute 4 followed by minute 1 setup.",
          segments: [
            { start_time: 240.0, end_time: 244.5, segment_transcript: "The climax happened first." },
            { start_time: 60.0, end_time: 75.0, segment_transcript: "Here is how we got there." },
          ],
        },
      ]);

      const result = shortsService.parseOrRepairShortsJson(raw);
      expect(result).toHaveLength(1);
      expect(result[0].segments).toHaveLength(2);
      expect(result[0].segments[0].start_time).toBe(240.0);
      expect(result[0].segments[1].start_time).toBe(60.0);
    });

    it("should throw error if input is empty", () => {
      expect(() => shortsService.parseOrRepairShortsJson("")).toThrow("Empty content received from LLM");
    });
  });

  describe("createShortsProject", () => {
    it("should create a shorts project in PENDING state", async () => {
      (prisma.videoProject.findUnique as jest.Mock).mockResolvedValue({
        id: 10,
        exportDirectory: "/path/to/project_10",
      });

      const mockShortsProject = {
        id: 1,
        videoProjectId: 10,
        status: ShortsProjectStatus.PENDING,
        exportDirectory: "/path/to/project_10",
      };

      (prisma.shortsProject.create as jest.Mock).mockResolvedValue(mockShortsProject);

      const result = await shortsService.createShortsProject(10);
      expect(prisma.shortsProject.create).toHaveBeenCalledWith({
        data: {
          videoProjectId: 10,
          status: ShortsProjectStatus.PENDING,
          exportDirectory: "/path/to/project_10",
          teamId: 1,
        },
      });
      expect(result.status).toBe(ShortsProjectStatus.PENDING);
    });

    it("should throw error if parent video project does not exist", async () => {
      (prisma.videoProject.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(shortsService.createShortsProject(99)).rejects.toThrow(
        "Video project with ID 99 not found"
      );
    });
  });

  describe("getShortsProject and listShortsProjects", () => {
    it("should retrieve a shorts project by ID", async () => {
      const mockProject = { id: 2, videoProjectId: 10, clips: [] };
      (prisma.shortsProject.findUnique as jest.Mock).mockResolvedValue(mockProject);

      const result = await shortsService.getShortsProject(2);
      expect(result).toEqual(mockProject);
    });

    it("should list shorts projects with optional filter", async () => {
      const mockList = [{ id: 1 }, { id: 2 }];
      (prisma.shortsProject.findMany as jest.Mock).mockResolvedValue(mockList);

      const result = await shortsService.listShortsProjects(10);
      expect(prisma.shortsProject.findMany).toHaveBeenCalledWith({
        where: { videoProjectId: 10 },
        include: {
          clips: { orderBy: { id: "asc" } },
        },
        orderBy: { createdAt: "desc" },
      });
      expect(result).toEqual(mockList);
    });
  });

  describe("processPendingShortsProject", () => {
    it("should process through transcription, discovery, verification, and populate clips in mock mode", async () => {
      const mockShortsProject = {
        id: 5,
        videoProjectId: 12,
        status: ShortsProjectStatus.PENDING,
        videoProject: {
          id: 12,
          exportDirectory: "./storage/assets/project_12",
        },
      };

      (prisma.shortsProject.findUnique as jest.Mock).mockResolvedValue(mockShortsProject);
      (prisma.shortsProject.update as jest.Mock).mockImplementation(({ data }) =>
        Promise.resolve({ ...mockShortsProject, ...data })
      );
      (prisma.shortsClip.create as jest.Mock).mockResolvedValue({ id: 101 });

      const result = await shortsService.processPendingShortsProject(5);

      expect(prisma.shortsProject.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 5 },
          data: expect.objectContaining({ status: ShortsProjectStatus.CLIPS_IN_PROGRESS }),
        })
      );
      expect(prisma.shortsClip.create).toHaveBeenCalled();
      expect(result.status).toBe(ShortsProjectStatus.CLIPS_IN_PROGRESS);
    });
  });

  describe("carveAndStitchClip", () => {
    it("should carve and stitch clip in mock mode and update status to COMPLETED", async () => {
      const mockClip = {
        id: 101,
        shortsProjectId: 5,
        status: ShortsClipStatus.PENDING,
        segments: [{ start_time: 0, end_time: 5, segment_transcript: "Mock text" }],
        shortsProject: {
          id: 5,
          videoProject: {
            id: 12,
            exportDirectory: "./storage/assets/project_12",
          },
        },
      };

      (prisma.shortsClip.findUnique as jest.Mock).mockResolvedValue(mockClip);
      (prisma.shortsClip.update as jest.Mock).mockImplementation(({ data }) =>
        Promise.resolve({ ...mockClip, ...data })
      );
      (prisma.shortsClip.count as jest.Mock)
        .mockResolvedValueOnce(1) // totalClips
        .mockResolvedValueOnce(1); // completedClips
      (prisma.shortsClip.aggregate as jest.Mock).mockResolvedValue({
        _sum: { renderSec: 1.0, subtitlesSec: 1.0 },
      });

      const result = await shortsService.carveAndStitchClip(101);

      expect(result.status).toBe(ShortsClipStatus.COMPLETED);
      expect(prisma.shortsProject.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 5 },
          data: expect.objectContaining({ status: ShortsProjectStatus.COMPLETED }),
        })
      );
    });
  });

  describe("checkShortsProjectCompletion", () => {
    it("should mark project COMPLETED when all clips are completed", async () => {
      (prisma.shortsClip.count as jest.Mock)
        .mockResolvedValueOnce(3) // totalClips
        .mockResolvedValueOnce(3); // completedClips
      (prisma.shortsClip.aggregate as jest.Mock).mockResolvedValue({
        _sum: { renderSec: 5.0, subtitlesSec: 4.5 },
      });

      await shortsService.checkShortsProjectCompletion(7);

      expect(prisma.shortsProject.update).toHaveBeenCalledWith({
        where: { id: 7 },
        data: {
          status: ShortsProjectStatus.COMPLETED,
          totalRenderSec: 9.5,
        },
      });
    });
  });

  describe("analyzeSegmentFraming", () => {
    it("should return default crop framing in test/mock mode", async () => {
      const framing = await shortsService.analyzeSegmentFraming("dummy.mp4", 5.0, 10.0);
      expect(framing).toHaveLength(1);
      expect(framing[0].mode).toBe("CROP");
      expect(framing[0].start).toBe(5.0);
      expect(framing[0].end).toBe(10.0);
    });

    it("should support DOUBLE_SPLIT framing decisions with separate top and bottom crop regions", () => {
      const decision: FramingShotDecision = {
        start: 0.0,
        end: 5.0,
        mode: "DOUBLE_SPLIT",
        topCropW: 1280,
        topCropH: 1138,
        topCropX: 1280,
        topCropY: 100,
        bottomCropW: 1280,
        bottomCropH: 1138,
        bottomCropX: 0,
        bottomCropY: 100,
        reason: "Presenter on right, slide on left",
      };

      expect(decision.mode).toBe("DOUBLE_SPLIT");
      expect(decision.topCropX).toBe(1280);
      expect(decision.bottomCropX).toBe(0);
      expect(decision.topCropW).toBe(1280);
      expect(decision.bottomCropW).toBe(1280);
    });
  });
});


