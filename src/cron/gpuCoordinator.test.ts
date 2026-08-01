import { gpuCoordinator } from "./gpuCoordinator";

describe("GpuCoordinator", () => {
  beforeEach(() => {
    process.env.MOCK_AI = "true";
  });

  it("should return true for isContainerRunning in mock test mode", async () => {
    const running = await gpuCoordinator.isContainerRunning("fish-speech-s2pro");
    expect(running).toBe(true);
  });

  it("should return true for checkTtsHealth in mock test mode", async () => {
    const healthy = await gpuCoordinator.checkTtsHealth();
    expect(healthy).toBe(true);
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
    await expect(gpuCoordinator.loadModel("Gemma-4-E4B-it-GGUF")).resolves.not.toThrow();
    await expect(gpuCoordinator.unloadModel("Gemma-4-E4B-it-GGUF")).resolves.not.toThrow();
    await expect(gpuCoordinator.unloadModel()).resolves.not.toThrow();
  });

  it("should coordinate environment for LLM, TTS, and IMAGEGEN phases", async () => {
    await gpuCoordinator.ensurePhaseEnvironment("LLM");
    expect(gpuCoordinator.getCurrentPhase()).toBe("LLM");

    await gpuCoordinator.ensurePhaseEnvironment("TTS");
    expect(gpuCoordinator.getCurrentPhase()).toBe("TTS");

    await gpuCoordinator.ensurePhaseEnvironment("IMAGEGEN");
    expect(gpuCoordinator.getCurrentPhase()).toBe("IMAGEGEN");
  });
});
