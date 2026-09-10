import { stitchProjectVideo, stitchProjectAudio, upscaleProjectVideo } from "./ffmpegStitcher";
import { prisma } from "../config/db";
import { PartAssetStatus, AssetType } from "@prisma/client";
import fs from "fs";
import path from "path";
import child_process from "child_process";

jest.mock("../config/db", () => ({
  prisma: {
    videoPart: {
      findMany: jest.fn(),
    },
  },
}));

jest.mock("child_process", () => ({
  exec: jest.fn(),
}));

describe("ffmpegStitcher Utility", () => {
  const testProjectDir = path.resolve("./storage/assets/test_project_stitch");

  beforeEach(() => {
    jest.clearAllMocks();
    if (fs.existsSync(testProjectDir)) {
      fs.rmSync(testProjectDir, { recursive: true, force: true });
    }
  });

  afterEach(() => {
    if (fs.existsSync(testProjectDir)) {
      fs.rmSync(testProjectDir, { recursive: true, force: true });
    }
  });

  it("should create mock stitched outputs in mock mode (MOCK_AI=true)", async () => {
    process.env.MOCK_AI = "true";

    const result = await stitchProjectVideo(1, testProjectDir);

    expect(result).toBe(path.join(testProjectDir, "stitched_video_480p.mp4"));
    expect(fs.existsSync(result)).toBe(true);
    expect(fs.existsSync(path.join(testProjectDir, "stitched_video_only_480p.mp4"))).toBe(true);
    expect(fs.existsSync(path.join(testProjectDir, "stitched_video.mp4"))).toBe(true);
    expect(fs.existsSync(path.join(testProjectDir, "stitched_video_only.mp4"))).toBe(true);
    expect(fs.existsSync(path.join(testProjectDir, "stitched_audio.mp3"))).toBe(true);
    expect(fs.readFileSync(result, "utf-8")).toBe("MOCK_STITCHED_VIDEO_CONTENT");
  });

  it("should execute ffmpeg commands to stitch parts in standard execution mode", async () => {
    delete process.env.MOCK_AI;

    const mockParts = [
      {
        id: 10,
        sequenceNumber: 1,
        audioPath: path.join(testProjectDir, "aud_001.mp3"),
        assets: [
          {
            id: 100,
            assetType: AssetType.VIDEO,
            status: PartAssetStatus.COMPLETED,
            path: path.join(testProjectDir, "vid_001_100.mp4"),
          },
        ],
      },
    ];

    (prisma.videoPart.findMany as jest.Mock).mockResolvedValue(mockParts);

    // Create dummy source audio and video files
    fs.mkdirSync(testProjectDir, { recursive: true });
    fs.writeFileSync(mockParts[0].audioPath, "dummy audio");
    fs.writeFileSync(mockParts[0].assets[0].path, "dummy video");

    // Mock exec callback implementation
    (child_process.exec as unknown as jest.Mock).mockImplementation((cmd, cb) => {
      // Simulate ffmpeg creating temporary segment file or outputs
      if (cmd.includes("temp_segment_")) {
        const match = cmd.match(/"([^"]*temp_segment_[^"]*\.mp4)"/);
        if (match && match[1]) {
          fs.writeFileSync(match[1], "dummy temp segment");
        }
      } else if (cmd.includes("stitched_video_only_480p.mp4")) {
        const match = cmd.match(/"([^"]*stitched_video_only_480p\.mp4)"/);
        if (match && match[1]) {
          fs.writeFileSync(match[1], "dummy video only 480p");
        }
      } else if (cmd.includes("stitched_video_480p.mp4")) {
        const match = cmd.match(/"([^"]*stitched_video_480p\.mp4)"/);
        if (match && match[1]) {
          fs.writeFileSync(match[1], "dummy final stitched video 480p");
        }
      } else if (cmd.includes("stitched_audio.mp3")) {
        const match = cmd.match(/"([^"]*stitched_audio\.mp3)"/);
        if (match && match[1]) {
          fs.writeFileSync(match[1], "dummy audio only");
        }
      }
      cb(null, { stdout: "success", stderr: "" });
    });

    const resultPath = await stitchProjectVideo(1, testProjectDir);

    expect(resultPath).toBe(path.join(testProjectDir, "stitched_video_480p.mp4"));
    expect(child_process.exec).toHaveBeenCalledTimes(4); // 1 segment + 1 video concat + 1 video-only + 1 audio concat
    expect(fs.existsSync(resultPath)).toBe(true);
    expect(fs.existsSync(path.join(testProjectDir, "stitched_video_only_480p.mp4"))).toBe(true);
    expect(fs.existsSync(path.join(testProjectDir, "stitched_video.mp4"))).toBe(true);
    expect(fs.existsSync(path.join(testProjectDir, "stitched_video_only.mp4"))).toBe(true);
    expect(fs.existsSync(path.join(testProjectDir, "stitched_audio.mp3"))).toBe(true);
  });

  it("should throw error if project has no video parts", async () => {
    delete process.env.MOCK_AI;
    (prisma.videoPart.findMany as jest.Mock).mockResolvedValue([]);

    await expect(stitchProjectVideo(99, testProjectDir)).rejects.toThrow(
      "No video parts found for project 99"
    );
  });

  describe("stitchProjectAudio", () => {
    it("should create mock stitched audio in mock mode (MOCK_AI=true)", async () => {
      process.env.MOCK_AI = "true";

      const result = await stitchProjectAudio(1, testProjectDir);

      expect(result).toBe(path.join(testProjectDir, "stitched_audio.mp3"));
      expect(fs.existsSync(result)).toBe(true);
      expect(fs.readFileSync(result, "utf-8")).toBe("MOCK_STITCHED_AUDIO_CONTENT");
    });

    it("should execute ffmpeg concat for audio parts in standard execution mode", async () => {
      delete process.env.MOCK_AI;

      const mockParts = [
        {
          id: 10,
          sequenceNumber: 1,
          audioPath: path.join(testProjectDir, "aud_001.mp3"),
        },
        {
          id: 11,
          sequenceNumber: 2,
          audioPath: path.join(testProjectDir, "aud_002.mp3"),
        },
      ];

      (prisma.videoPart.findMany as jest.Mock).mockResolvedValue(mockParts);

      fs.mkdirSync(testProjectDir, { recursive: true });
      fs.writeFileSync(mockParts[0].audioPath, "dummy audio 1");
      fs.writeFileSync(mockParts[1].audioPath, "dummy audio 2");

      (child_process.exec as unknown as jest.Mock).mockImplementation((cmd, cb) => {
        if (cmd.includes("stitched_audio.mp3")) {
          const match = cmd.match(/"([^"]*stitched_audio\.mp3)"/);
          if (match && match[1]) {
            fs.writeFileSync(match[1], "dummy audio only");
          }
        }
        cb(null, { stdout: "success", stderr: "" });
      });

      const resultPath = await stitchProjectAudio(1, testProjectDir);

      expect(resultPath).toBe(path.join(testProjectDir, "stitched_audio.mp3"));
      expect(child_process.exec).toHaveBeenCalledTimes(1);
      expect(fs.existsSync(resultPath)).toBe(true);
    });
  });

  describe("upscaleProjectVideo", () => {
    it("should generate mock 1440p upscaled files in mock mode (MOCK_AI=true)", async () => {
      process.env.MOCK_AI = "true";

      const resultPath = await upscaleProjectVideo(1, testProjectDir);

      expect(resultPath).toBe(path.join(testProjectDir, "stitched_video_1440p.mp4"));
      expect(fs.existsSync(resultPath)).toBe(true);
      expect(fs.existsSync(path.join(testProjectDir, "stitched_video_only_1440p.mp4"))).toBe(true);
      expect(fs.existsSync(path.join(testProjectDir, "stitched_video.mp4"))).toBe(true);
      expect(fs.existsSync(path.join(testProjectDir, "stitched_video_only.mp4"))).toBe(true);
    });

    it("should throw error if no base stitched video exists", async () => {
      delete process.env.MOCK_AI;

      await expect(upscaleProjectVideo(1, testProjectDir)).rejects.toThrow(
        "Cannot upscale: No stitched video found"
      );
    });
  });
});

