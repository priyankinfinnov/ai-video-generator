import fs from "fs";
import path from "path";
import { getAudioDurationInSeconds } from "./audioDuration";

describe("getAudioDurationInSeconds", () => {
  const tempDir = path.join(__dirname, "../../scratch_test_audio");

  beforeAll(() => {
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }
  });

  afterAll(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("should throw an error if the file does not exist", async () => {
    await expect(getAudioDurationInSeconds(path.join(tempDir, "nonexistent.mp3"))).rejects.toThrow(
      "Audio file does not exist"
    );
  });

  it("should return fallback rounded 5 seconds for non-WAV plain file", async () => {
    const filePath = path.join(tempDir, "sample.txt");
    fs.writeFileSync(filePath, "dummy content");
    const duration = await getAudioDurationInSeconds(filePath);
    expect(duration).toBe(5);
  });
});
