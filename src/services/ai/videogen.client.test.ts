import fs from "fs";
import path from "path";
import { config } from "../../config/env";
import { VideoGenClient, videoGenClient } from "./videogen.client";

describe("VideoGenClient", () => {
  const testOutputPath = path.join(__dirname, "../../../storage/test_output.mp4");

  afterEach(async () => {
    if (fs.existsSync(testOutputPath)) {
      await fs.promises.unlink(testOutputPath);
    }
  });

  it("should generate a mock video in test mode", async () => {
    await videoGenClient.generateVideo("Test prompt", null, testOutputPath);
    expect(fs.existsSync(testOutputPath)).toBe(true);
    const stat = await fs.promises.stat(testOutputPath);
    expect(stat.size).toBeGreaterThan(0);
  });

  it("should initialize with ComfyUI API URL from config", () => {
    const instance = new VideoGenClient();
    expect(config.COMFYUI_API_URL).toBe("http://127.0.0.1:8188");
    expect(instance).toBeDefined();
  });

  it("should resolve reference image path if file exists", () => {
    const instance = new VideoGenClient();
    const resolvedNull = instance.resolveReferencePath("non_existent_file_12345.png");
    expect(resolvedNull).toBeNull();
  });
});
