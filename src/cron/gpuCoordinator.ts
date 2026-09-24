import { exec } from "child_process";
import { promisify } from "util";
import { config } from "../config/env";

const execAsync = promisify(exec);

export type PipelinePhase = "LLM" | "TTS" | "IMAGEGEN" | "VIDEOGEN" | "FLASHHEAD" | "UPSCALING" | "BURNING_SUBTITLES";

const POLL_INTERVAL_MS = 10000; // 10 seconds polling interval

export class GpuCoordinator {
  private currentPhase: PipelinePhase | null = null;
  private containerName: string;
  private comfyUiContainerName: string;
  private flashHeadContainerName: string;
  private upscalerContainerName: string;
  private llmModelName: string;
  private imageGenModelName: string;

  constructor() {
    this.containerName = process.env.FISH_SPEECH_CONTAINER || "fish-speech-s2pro";
    this.comfyUiContainerName = process.env.COMFYUI_CONTAINER || "comfyui_minimax_h3_api";
    this.flashHeadContainerName = process.env.COMFYUI_FLASHHEAD_CONTAINER || "comfyui_flashhead_api";
    this.upscalerContainerName = process.env.UPSCALER_CONTAINER || config.UPSCALER_CONTAINER || "video_upscaler_api";
    this.llmModelName = config.LLM_MODEL;
    this.imageGenModelName = config.IMAGEGEN_MODEL;
  }

  private getLemonadeBaseUrl(): string {
    const rawUrl = config.LEMONADE_API_URL.replace(/\/+$/, "");
    return rawUrl.endsWith("/v1") ? rawUrl.replace(/\/v1$/, "") : rawUrl;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Checks whether a Docker container is currently running.
   */
  async isContainerRunning(containerName: string = this.containerName): Promise<boolean> {
    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      return true;
    }

    try {
      const { stdout } = await execAsync(
        `docker ps --format "{{.Names}}" --filter "name=^/${containerName}$" --filter "status=running"`
      );
      return stdout.trim().split("\n").includes(containerName);
    } catch (err) {
      console.warn(`[GpuCoordinator]: Failed to inspect Docker container '${containerName}':`, err);
      return false;
    }
  }

  /**
   * Performs an HTTP health check against the TTS server.
   */
  async checkTtsHealth(): Promise<boolean> {
    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      return true;
    }

    try {
      const response = await fetch(config.TTS_API_URL);
      // Status 200 or 404/405 means the HTTP server is listening and healthy
      return response.status < 500;
    } catch {
      return false;
    }
  }

  /**
   * Performs an HTTP health check against the ComfyUI server.
   */
  async checkComfyUiHealth(): Promise<boolean> {
    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      return true;
    }

    try {
      const response = await fetch(config.COMFYUI_API_URL);
      return response.status < 500;
    } catch {
      return false;
    }
  }

  /**
   * Performs an HTTP health check against the ComfyUI FlashHead server.
   */
  async checkFlashHeadHealth(): Promise<boolean> {
    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      return true;
    }

    try {
      const response = await fetch(config.COMFYUI_FLASHHEAD_API_URL);
      return response.status < 500;
    } catch {
      return false;
    }
  }

  /**
   * Starts a Docker container if not running, and recursively polls every 10 seconds
   * until the container is running and passing health checks.
   */
  async startContainer(containerName: string = this.containerName, maxAttempts: number = 30): Promise<void> {
    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      console.log(`[GpuCoordinator Mock]: Starting Docker container '${containerName}'...`);
      return;
    }

    const checkHealth = async () => {
      if (containerName === this.comfyUiContainerName) {
        return await this.checkComfyUiHealth();
      } else if (containerName === this.flashHeadContainerName) {
        return await this.checkFlashHeadHealth();
      } else if (containerName === this.upscalerContainerName) {
        return true; // Daemon container without HTTP port; running state is sufficient
      } else {
        return await this.checkTtsHealth();
      }
    };

    let isRunning = await this.isContainerRunning(containerName);
    let isHealthy = await checkHealth();

    if (!isRunning) {
      console.log(`[GpuCoordinator]: 🚀 Dispatching docker start for '${containerName}'...`);
      try {
        await execAsync(`docker start ${containerName}`);
      } catch (err) {
        console.error(`[GpuCoordinator]: ❌ Failed to invoke docker start on '${containerName}':`, err);
        throw err;
      }
    }

    let attempts = 0;
    while ((!isRunning || !isHealthy) && attempts < maxAttempts) {
      attempts++;
      console.log(`[GpuCoordinator]: ⏳ Waiting 10s for container '${containerName}' to become healthy (Attempt ${attempts}/${maxAttempts})...`);
      await this.sleep(POLL_INTERVAL_MS);
      isRunning = await this.isContainerRunning(containerName);
      isHealthy = await checkHealth();
    }

    if (!isRunning || !isHealthy) {
      throw new Error(`Docker container '${containerName}' failed health check after ${maxAttempts * 10} seconds.`);
    }

    console.log(`[GpuCoordinator]: ✅ Docker container '${containerName}' is running and passing health check.`);
  }

  /**
   * Stops a Docker container if it is currently running.
   */
  async stopContainer(containerName: string = this.containerName): Promise<void> {
    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      console.log(`[GpuCoordinator Mock]: Stopping Docker container '${containerName}'...`);
      return;
    }

    const running = await this.isContainerRunning(containerName);
    if (!running) {
      console.log(`[GpuCoordinator]: Docker container '${containerName}' is already stopped.`);
      return;
    }

    console.log(`[GpuCoordinator]: 🛑 Stopping Docker container '${containerName}'...`);
    try {
      await execAsync(`docker stop ${containerName}`);
      console.log(`[GpuCoordinator]: ✅ Docker container '${containerName}' stopped successfully.`);
    } catch (err) {
      console.error(`[GpuCoordinator]: ❌ Failed to stop Docker container '${containerName}':`, err);
      throw err;
    }
  }

  /**
   * Queries Lemonade Server for currently loaded models.
   */
  async getLoadedModels(): Promise<string[]> {
    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      return [];
    }

    const baseUrl = this.getLemonadeBaseUrl();
    const endpoints = [`${baseUrl}/api/v1/health`, `${baseUrl}/v1/health` ];

    for (const endpoint of endpoints) {
      try {
        const response = await fetch(endpoint, {
          headers: { Authorization: `Bearer ${config.LEMONADE_API_KEY}` }
        });
        if (!response.ok) continue;

        const data = (await response.json()) as {
          all_models_loaded?: Array<{ model_name?: string }>;
          loaded_models?: string[];
          model_loaded?: string | null;
        };

        if (Array.isArray(data.all_models_loaded)) {
          return data.all_models_loaded.map(m => m.model_name || "").filter(Boolean);
        }
        if (Array.isArray(data.loaded_models)) {
          return data.loaded_models;
        }
        if (data.model_loaded) {
          return [data.model_loaded];
        }
      } catch {
        // Try next endpoint fallback
      }
    }

    return [];
  }

  /**
   * Checks if a specific model is loaded on Lemonade Server.
   */
  async isModelLoaded(modelName: string): Promise<boolean> {
    const loadedModels = await this.getLoadedModels();
    return loadedModels.includes(modelName);
  }

  /**
   * Sends a load request to Lemonade Server and recursively polls every 10 seconds
   * until the model is confirmed loaded in memory.
   */
  async loadModel(modelName: string, maxAttempts: number = 30): Promise<void> {
    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      console.log(`[GpuCoordinator Mock]: Loading model '${modelName}' on Lemonade Server...`);
      return;
    }

    if (await this.isModelLoaded(modelName)) {
      console.log(`[GpuCoordinator]: Model '${modelName}' is already loaded on Lemonade Server.`);
      return;
    }

    console.log(`[GpuCoordinator]: 🧠 Requesting load for model '${modelName}' on Lemonade Server...`);
    const baseUrl = this.getLemonadeBaseUrl();
    const endpoints = [`${baseUrl}/api/v1/load`, `${baseUrl}/v1/load`];

    let requestDispatched = false;
    let lastError = "";

    for (const endpoint of endpoints) {
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${config.LEMONADE_API_KEY}`
          },
          body: JSON.stringify({ model: modelName, model_name: modelName, pinned: true })
        });

        if (response.ok) {
          requestDispatched = true;
          break;
        } else {
          lastError = `HTTP ${response.status} ${response.statusText}`;
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
      }
    }

    if (!requestDispatched) {
      throw new Error(`Failed to dispatch load command for model '${modelName}' on Lemonade Server: ${lastError}`);
    }

    // Recursively poll every 10s until model is loaded
    let isLoaded = await this.isModelLoaded(modelName);
    let attempts = 0;

    while (!isLoaded && attempts < maxAttempts) {
      attempts++;
      console.log(`[GpuCoordinator]: ⏳ Waiting 10s for model '${modelName}' to complete loading (Attempt ${attempts}/${maxAttempts})...`);
      await this.sleep(POLL_INTERVAL_MS);
      isLoaded = await this.isModelLoaded(modelName);
    }

    if (!isLoaded) {
      throw new Error(`Model '${modelName}' failed to finish loading after ${maxAttempts * 10} seconds.`);
    }

    console.log(`[GpuCoordinator]: ✅ Model '${modelName}' loaded and verified on Lemonade Server.`);
  }

  /**
   * Unloads a specific model or all models from Lemonade Server.
   */
  async unloadModel(modelName?: string): Promise<void> {
    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      console.log(`[GpuCoordinator Mock]: Unloading model '${modelName || "ALL"}' from Lemonade Server...`);
      return;
    }

    console.log(`[GpuCoordinator]: 🗑️ Unloading model '${modelName || "ALL"}' from Lemonade Server...`);
    const baseUrl = this.getLemonadeBaseUrl();
    const endpoints = [`${baseUrl}/api/v1/unload`, `${baseUrl}/v1/unload`];

    const bodyData = modelName ? { model: modelName, model_name: modelName } : {};

    for (const endpoint of endpoints) {
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${config.LEMONADE_API_KEY}`
          },
          body: JSON.stringify(bodyData)
        });

        if (response.ok) {
          console.log(`[GpuCoordinator]: ✅ Model '${modelName || "ALL"}' unloaded successfully.`);
          return;
        }
      } catch {
        // Try next endpoint fallback
      }
    }

    console.warn(`[GpuCoordinator]: Warning: Failed to send unload command to Lemonade Server.`);
  }

  /**
   * Orchestrates the GPU environment (Docker containers & Lemonade models) for the given phase.
   */
  async ensurePhaseEnvironment(phase: PipelinePhase): Promise<void> {
    if (phase === "LLM" && config.PAUSE_LLM_GENERATION) {
      console.log("[GpuCoordinator]: ⏸️ LLM generation is paused via PAUSE_LLM_GENERATION. Skipping phase environment switch.");
      return;
    }
    if (phase === "TTS" && config.PAUSE_AUDIO_GENERATION) {
      console.log("[GpuCoordinator]: ⏸️ Audio generation is paused via PAUSE_AUDIO_GENERATION. Skipping phase environment switch.");
      return;
    }
    if ((phase === "IMAGEGEN" || phase === "VIDEOGEN" || phase === "FLASHHEAD" || phase === "UPSCALING" || phase === "BURNING_SUBTITLES") && config.PAUSE_VIDEO_GENERATION) {
      console.log(`[GpuCoordinator]: ⏸️ Video generation is paused via PAUSE_VIDEO_GENERATION. Skipping phase environment switch for '${phase}'.`);
      return;
    }

    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      console.log(`[GpuCoordinator Mock]: Ensuring phase environment for ${phase}`);
      this.currentPhase = phase;
      return;
    }

    console.log(`[GpuCoordinator]: 🔄 Coordinating GPU environment for phase '${phase}'...`);

    if (phase === "LLM") {
      // 1. Stop Fish Speech, ComfyUI, FlashHead, and Upscaler containers if running to free VRAM
      await this.stopContainer(this.containerName);
      await this.stopContainer(this.comfyUiContainerName);
      await this.stopContainer(this.flashHeadContainerName);
      await this.stopContainer(this.upscalerContainerName);

      // 2. Manage Lemonade model lifecycle only if LLM_PROVIDER is lemonade
      if (config.LLM_PROVIDER === "lemonade") {
        const loadedModels = await this.getLoadedModels();
        for (const loaded of loadedModels) {
          if (loaded !== this.llmModelName) {
            console.log(`[GpuCoordinator]: Unloading non-LLM model '${loaded}' for LLM phase...`);
            await this.unloadModel(loaded);
          }
        }

        // 3. Ensure LLM model is loaded (with 10s recursive polling check)
        if (!loadedModels.includes(this.llmModelName)) {
          await this.loadModel(this.llmModelName);
        }
      } else {
        console.log(`[GpuCoordinator]: LLM provider is '${config.LLM_PROVIDER}'. Skipping Lemonade Server model load/unload for LLM phase.`);
      }
    } else if (phase === "TTS") {
      // 1. Stop ComfyUI, FlashHead, and Upscaler containers
      await this.stopContainer(this.comfyUiContainerName);
      await this.stopContainer(this.flashHeadContainerName);
      await this.stopContainer(this.upscalerContainerName);

      // 2. Unload all models on Lemonade Server to free VRAM
      const loadedModels = await this.getLoadedModels();
      if (loadedModels.length > 0) {
        console.log(`[GpuCoordinator]: Unloading all Lemonade models for TTS phase...`);
        for (const loaded of loadedModels) {
          await this.unloadModel(loaded);
        }
      } else {
        await this.unloadModel();
      }

      // 3. Start Fish Speech docker container if not running (with 10s recursive health check polling)
      await this.startContainer(this.containerName);
    } else if (phase === "IMAGEGEN") {
      // 1. Stop Fish Speech, ComfyUI, FlashHead, and Upscaler containers if running
      await this.stopContainer(this.containerName);
      await this.stopContainer(this.comfyUiContainerName);
      await this.stopContainer(this.flashHeadContainerName);
      await this.stopContainer(this.upscalerContainerName);

      // 2. Unload any loaded models that are NOT the ImageGen model
      const loadedModels = await this.getLoadedModels();
      for (const loaded of loadedModels) {
        if (loaded !== this.imageGenModelName) {
          console.log(`[GpuCoordinator]: Unloading non-ImageGen model '${loaded}' for ImageGen phase...`);
          await this.unloadModel(loaded);
        }
      }

      // 3. Ensure ImageGen model is loaded (with 10s recursive polling check)
      if (!loadedModels.includes(this.imageGenModelName)) {
        await this.loadModel(this.imageGenModelName);
      }
    } else if (phase === "VIDEOGEN") {
      // 1. Stop Fish Speech, FlashHead, and Upscaler containers if running
      await this.stopContainer(this.containerName);
      await this.stopContainer(this.flashHeadContainerName);
      await this.stopContainer(this.upscalerContainerName);

      // 2. Unload all models on Lemonade Server to free VRAM
      const loadedModels = await this.getLoadedModels();
      if (loadedModels.length > 0) {
        console.log(`[GpuCoordinator]: Unloading all Lemonade models for VIDEOGEN phase...`);
        for (const loaded of loadedModels) {
          await this.unloadModel(loaded);
        }
      } else {
        await this.unloadModel();
      }

      // 3. Start ComfyUI docker container if not running
      await this.startContainer(this.comfyUiContainerName);
    } else if (phase === "FLASHHEAD") {
      // 1. Stop Fish Speech, MiniMax H3, and Upscaler containers if running
      await this.stopContainer(this.containerName);
      await this.stopContainer(this.comfyUiContainerName);
      await this.stopContainer(this.upscalerContainerName);

      // 2. Unload all models on Lemonade Server to free VRAM
      const loadedModels = await this.getLoadedModels();
      if (loadedModels.length > 0) {
        console.log(`[GpuCoordinator]: Unloading all Lemonade models for FLASHHEAD phase...`);
        for (const loaded of loadedModels) {
          await this.unloadModel(loaded);
        }
      } else {
        await this.unloadModel();
      }

      // 3. Start FlashHead docker container if not running
      await this.startContainer(this.flashHeadContainerName);
    } else if (phase === "UPSCALING") {
      // 1. Stop Fish Speech, MiniMax H3, and FlashHead containers if running
      await this.stopContainer(this.containerName);
      await this.stopContainer(this.comfyUiContainerName);
      await this.stopContainer(this.flashHeadContainerName);

      // 2. Unload all models on Lemonade Server to free maximum VRAM for upscaling
      const loadedModels = await this.getLoadedModels();
      if (loadedModels.length > 0) {
        console.log(`[GpuCoordinator]: Unloading all Lemonade models for UPSCALING phase...`);
        for (const loaded of loadedModels) {
          await this.unloadModel(loaded);
        }
      } else {
        await this.unloadModel();
      }

      // 3. Start dedicated Video Upscaler container if not running
      await this.startContainer(this.upscalerContainerName);
    } else if (phase === "BURNING_SUBTITLES") {
      // 1. Stop heavy video generation & upscaler containers if running to free VRAM/RAM for ffmpeg / Whisper
      await this.stopContainer(this.containerName);
      await this.stopContainer(this.comfyUiContainerName);
      await this.stopContainer(this.flashHeadContainerName);
      await this.stopContainer(this.upscalerContainerName);

      // 2. Unload all models on Lemonade Server
      const loadedModels = await this.getLoadedModels();
      if (loadedModels.length > 0) {
        console.log(`[GpuCoordinator]: Unloading all Lemonade models for BURNING_SUBTITLES phase...`);
        for (const loaded of loadedModels) {
          await this.unloadModel(loaded);
        }
      } else {
        await this.unloadModel();
      }
    }

    this.currentPhase = phase;
    console.log(`[GpuCoordinator]: ✅ Phase environment for '${phase}' is ready.`);
  }

  getCurrentPhase(): PipelinePhase | null {
    return this.currentPhase;
  }
}

export const gpuCoordinator = new GpuCoordinator();
