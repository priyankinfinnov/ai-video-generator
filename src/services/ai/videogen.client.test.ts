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

  it("should have default workflow path pointing to existing h3-singularity-SLA-API.json", () => {
    const instance = new VideoGenClient();
    const defaultPath = (instance as unknown as { defaultWorkflowPath: string }).defaultWorkflowPath;
    expect(defaultPath).toContain("h3-singularity-SLA-API.json");
    expect(fs.existsSync(defaultPath)).toBe(true);
  });

  it("should correctly update real h3-singularity-SLA-API.json workflow without corrupting steps", async () => {
    const instance = new VideoGenClient();
    const defaultPath = (instance as unknown as { defaultWorkflowPath: string }).defaultWorkflowPath;
    const raw = await fs.promises.readFile(defaultPath, "utf-8");
    const workflow = JSON.parse(raw);

    instance.updateWorkflowNodes(
      workflow,
      "Cinematic flat vector presentation scene",
      123456789,
      "uploaded_avatar.png",
      8.5,
      "speech_voice.wav"
    );

    // Prompt updated in linked PrimitiveStringMultiline
    expect(workflow["138"].inputs.value).toBe("Cinematic flat vector presentation scene");
    expect(workflow["136"].inputs.prompt).toEqual(["138", 0]);

    // Noise seed updated
    expect(workflow["129"].inputs.noise_seed).toBe(123456789);

    // Image updated
    expect(workflow["137"].inputs.image).toBe("uploaded_avatar.png");

    // Duration float updated
    expect(workflow["132"].inputs.value).toBe(8.5);

    // Step counts on PrimitiveInt must remain intact (20 and 5)
    expect(workflow["143"].inputs.value).toBe(20);
    expect(workflow["144"].inputs.value).toBe(8);

    // Audio node dynamically linked
    const audioLink = workflow["136"].inputs["ref_audios.ref_audio_0"];
    expect(audioLink).toBeDefined();
    const audioNodeId = audioLink[0];
    expect(workflow[audioNodeId].class_type).toBe("LoadAudio");
    expect(workflow[audioNodeId].inputs.audio).toBe("speech_voice.wav");

    // When audio is removed
    instance.updateWorkflowNodes(
      workflow,
      "Cinematic scene 2",
      987654321,
      "uploaded_avatar.png",
      6,
      null
    );
    expect(workflow["136"].inputs["ref_audios.ref_audio_0"]).toBeUndefined();
    expect(workflow[audioNodeId]).toBeUndefined();
  });
});
