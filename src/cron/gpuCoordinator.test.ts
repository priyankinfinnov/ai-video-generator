import { config } from "../config/env";
import { gpuCoordinator } from "./gpuCoordinator";

describe("GpuCoordinator", () => {
  beforeEach(() => {
    process.env.MOCK_AI = "true";
  });

  it("should return true for isContainerRunning in mock test mode", async () => {
    const running = await gpuCoordinator.isContainerRunning("fish-speech-s2pro");
    expect(running).toBe(true);
  });

  it("should return true for checkTtsHealth and checkComfyUiHealth in mock test mode", async () => {
    const ttsHealthy = await gpuCoordinator.checkTtsHealth();
    expect(ttsHealthy).toBe(true);
    const comfyHealthy = await gpuCoordinator.checkComfyUiHealth();
    expect(comfyHealthy).toBe(true);
  });

  it("should successfully start and stop containers in mock test mode", async () => {
    await expect(gpuCoordinator.startContainer("fish-speech-s2pro")).resolves.not.toThrow();
    await expect(gpuCoordinator.stopContainer("fish-speech-s2pro")).resolves.not.toThrow();
  });

  it("should return empty loaded models list in mock test mode", async () => {
    const loaded = await gpuCoordinator.getLoadedModels();
    expect(loaded).toEqual([]);
  });

  it("should successfully load and unload models in mock test mode", async () => {
    const model = process.env.LLM_MODEL || config.LLM_MODEL;
    await expect(gpuCoordinator.loadModel(model)).resolves.not.toThrow();
    await expect(gpuCoordinator.unloadModel(model)).resolves.not.toThrow();
    await expect(gpuCoordinator.unloadModel()).resolves.not.toThrow();
  });

  it("should coordinate environment for LLM, TTS, IMAGEGEN, VIDEOGEN, UPSCALING, and BURNING_SUBTITLES phases", async () => {
    await gpuCoordinator.ensurePhaseEnvironment("LLM");
    expect(gpuCoordinator.getCurrentPhase()).toBe("LLM");

    await gpuCoordinator.ensurePhaseEnvironment("TTS");
    expect(gpuCoordinator.getCurrentPhase()).toBe("TTS");

    await gpuCoordinator.ensurePhaseEnvironment("IMAGEGEN");
    expect(gpuCoordinator.getCurrentPhase()).toBe("IMAGEGEN");

    await gpuCoordinator.ensurePhaseEnvironment("VIDEOGEN");
    expect(gpuCoordinator.getCurrentPhase()).toBe("VIDEOGEN");

    await gpuCoordinator.ensurePhaseEnvironment("UPSCALING");
    expect(gpuCoordinator.getCurrentPhase()).toBe("UPSCALING");

    await gpuCoordinator.ensurePhaseEnvironment("BURNING_SUBTITLES");
    expect(gpuCoordinator.getCurrentPhase()).toBe("BURNING_SUBTITLES");
  });

  it("should skip ensurePhaseEnvironment when pause flags are set", async () => {
    process.env.PAUSE_LLM_GENERATION = "true";
    process.env.PAUSE_AUDIO_GENERATION = "true";
    process.env.PAUSE_VIDEO_GENERATION = "true";

    // Set initial phase
    await gpuCoordinator.ensurePhaseEnvironment("LLM");
    // Should still be null since LLM was paused from start
    expect(gpuCoordinator.getCurrentPhase()).not.toBe("LLM");

    delete process.env.PAUSE_LLM_GENERATION;
    delete process.env.PAUSE_AUDIO_GENERATION;
    delete process.env.PAUSE_VIDEO_GENERATION;
  });
});
