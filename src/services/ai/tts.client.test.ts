import fs from "fs";
import path from "path";
import { TtsClient } from "./tts.client";

describe("TtsClient", () => {
  const testOutputPath = path.join(__dirname, "../../../storage/test_output.mp3");

  afterEach(async () => {
    if (fs.existsSync(testOutputPath)) {
      await fs.promises.unlink(testOutputPath);
    }
  });

  it("should generate a mock audio file in test mode", async () => {
    process.env.MOCK_AI = "true";
    const client = new TtsClient();

    await client.generateAudio("Hello world", testOutputPath);

    expect(fs.existsSync(testOutputPath)).toBe(true);
    const stat = await fs.promises.stat(testOutputPath);
    expect(stat.size).toBeGreaterThan(0);
  });
});
