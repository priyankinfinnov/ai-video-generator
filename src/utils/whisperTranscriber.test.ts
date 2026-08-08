import fs from "fs";
import path from "path";
import { extractWordTimestamps } from "./whisperTranscriber";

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
