import fs from "fs";
import path from "path";
import { config } from "../../config/env";
import { ImageGenClient, imageGenClient } from "./imagegen.client";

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

  it("should initialize with YouTube 16:9 size and quality defaults from config", () => {
    const instance = new ImageGenClient();
    expect(config.IMAGEGEN_SIZE).toBe("1024x576");
    expect(config.IMAGEGEN_ASPECT_RATIO).toBe("16:9");
    expect(config.IMAGEGEN_QUALITY).toBe("standard");
    expect(instance).toBeDefined();
  });
});
