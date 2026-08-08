import fs from "fs";
import path from "path";
import { extractWordTimestamps, formatWordTimestampsPerSecond } from "./whisperTranscriber";

describe("whisperTranscriber Utility (Native Pipeline)", () => {
  const mockAudioDir = path.resolve("./storage/assets/test_whisper_native");

  beforeAll(() => {
    if (!fs.existsSync(mockAudioDir)) {
      fs.mkdirSync(mockAudioDir, { recursive: true });
    }
  });

  afterAll(() => {
    if (fs.existsSync(mockAudioDir)) {
      fs.rmSync(mockAudioDir, { recursive: true, force: true });
    }
  });

  describe("formatWordTimestampsPerSecond", () => {
    it("should format wordTimestamps JSON into a per-second breakdown string", () => {
      const sampleJson = JSON.stringify({
        text: "Starting a new routine is really easy.",
        words: [
          { word: "Starting", start: 0, end: 0.4 },
          { word: "a", start: 0.4, end: 0.58 },
          { word: "new", start: 0.58, "end": 0.7 },
          { word: "routine", start: 0.7, end: 1.1 },
          { word: "is", start: 1.1, end: 1.42 },
          { word: "really", start: 1.42, end: 1.74 },
          { word: "easy.", start: 1.74, end: 2.34 }
        ]
      });

      const formatted = formatWordTimestampsPerSecond(sampleJson);
      const lines = formatted.split("\n");

      expect(lines.length).toBe(3);
      expect(lines[0]).toBe("Second 1 (0s-1s): Starting a new routine");
      expect(lines[1]).toBe("Second 2 (1s-2s): is really easy.");
      expect(lines[2]).toBe("Second 3 (2s-3s): [pause]");
    });

    it("should return empty string for invalid or empty JSON", () => {
      expect(formatWordTimestampsPerSecond("")).toBe("");
      expect(formatWordTimestampsPerSecond("invalid json")).toBe("");
    });
  });

  describe("extractWordTimestamps", () => {
    it("should throw an error if audio file does not exist", async () => {
      await expect(extractWordTimestamps("./non_existent_audio.mp3")).rejects.toThrow(
        "Audio file does not exist at path"
      );
    });

    it("should throw an error if audio file is invalid/corrupt and cannot be transcribed", async () => {
      const corruptAudioPath = path.join(mockAudioDir, "corrupt.mp3");
      fs.writeFileSync(corruptAudioPath, Buffer.from("invalid audio data"));

      await expect(extractWordTimestamps(corruptAudioPath)).rejects.toThrow(
        "Whisper transcription failed for"
      );
    });
  });
});
