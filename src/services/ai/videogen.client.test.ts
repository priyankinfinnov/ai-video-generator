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

  it("should resolve reference image path if file exists or return null if non-existent", () => {
    const instance = new VideoGenClient();
    const resolvedNull = instance.resolveReferencePath("non_existent_file_12345.png");
    expect(resolvedNull).toBeNull();

    const resolvedArrayNull = instance.resolveReferencePath(["non_existent_1.png", "non_existent_2.png"]);
    expect(resolvedArrayNull).toBeNull();

    const persona4Ref = instance.resolveReferencePath(["storage/personas/4/ref_4.png"]);
    expect(persona4Ref).not.toBeNull();
    expect(persona4Ref).toContain("ref_4.png");
  });

  it("should set duration on PrimitiveFloat node in workflow via updateWorkflowNodes", () => {
    const instance = new VideoGenClient();
    const mockWorkflow = {
      "142": {
        class_type: "MiniMaxH3ReferenceToVideo",
        inputs: { prompt: "old prompt" }
      },
      "127": {
        class_type: "RandomNoise",
        inputs: { noise_seed: 123 }
      },
      "134": {
        class_type: "PrimitiveFloat",
        inputs: { value: 5 }
      }
    };

    instance.updateWorkflowNodes(mockWorkflow, "New test prompt", 9999, "ref.png", 14);

    expect(mockWorkflow["142"].inputs.prompt).toBe("New test prompt");
    expect(mockWorkflow["127"].inputs.noise_seed).toBe(9999);
    expect(mockWorkflow["134"].inputs.value).toBe(14);
  });
});
