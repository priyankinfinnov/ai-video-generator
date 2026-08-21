import fs from "fs";
import path from "path";
import { extractWordTimestamps, formatWordTimestamps } from "./whisperTranscriber";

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

  describe("formatWordTimestamps", () => {
    it("should format wordTimestamps JSON into a word-by-word timestamp breakdown string up to 2 decimal places", () => {
      const sampleJson = JSON.stringify({
        text: "Starting a new routine is really easy.",
        words: [
          { word: "Starting", start: 0, end: 0.4 },
          { word: "a", start: 0.4, end: 0.58 },
          { word: "new", start: 0.58, end: 0.7 },
          { word: "routine", start: 0.7, end: 1.1 },
          { word: "is", start: 1.1, end: 1.42 },
          { word: "really", start: 1.42, end: 1.74 },
          { word: "easy.", start: 1.74, end: 2.34 }
        ]
      });

      const formatted = formatWordTimestamps(sampleJson);
      const lines = formatted.split("\n");

      expect(lines.length).toBe(7);
      expect(lines[0]).toBe("0.00s - 0.40s: Starting");
      expect(lines[1]).toBe("0.40s - 0.58s: a");
      expect(lines[2]).toBe("0.58s - 0.70s: new");
      expect(lines[3]).toBe("0.70s - 1.10s: routine");
      expect(lines[4]).toBe("1.10s - 1.42s: is");
      expect(lines[5]).toBe("1.42s - 1.74s: really");
      expect(lines[6]).toBe("1.74s - 2.34s: easy.");
    });

    it("should return empty string for invalid or empty JSON", () => {
      expect(formatWordTimestamps("")).toBe("");
      expect(formatWordTimestamps("invalid json")).toBe("");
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
