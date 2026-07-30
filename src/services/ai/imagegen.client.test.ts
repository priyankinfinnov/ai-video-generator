import fs from "fs";
import path from "path";
import { imageGenClient } from "./imagegen.client";

describe("ImageGenClient", () => {
  const testOutputPath = path.join(__dirname, "../../../storage/test_output.png");

  afterEach(async () => {
    if (fs.existsSync(testOutputPath)) {
      await fs.promises.unlink(testOutputPath);
    }
  });

  it("should generate a mock image in test mode", async () => {
    await imageGenClient.generateImage("Test prompt", [], testOutputPath);
    expect(fs.existsSync(testOutputPath)).toBe(true);
    const stat = await fs.promises.stat(testOutputPath);
    expect(stat.size).toBeGreaterThan(0);
  });
});
