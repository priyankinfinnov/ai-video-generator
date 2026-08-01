import { prisma } from "../config/db";
import { config } from "../config/env";
import { ttsClient } from "../services/ai/tts.client";
import { imageGenClient } from "../services/ai/imagegen.client";
import { llmClient } from "../services/ai/llm.client";
import { PartAssetStatus, VideoProjectStatus } from "@prisma/client";
import { pipelineService } from "../services/pipeline.service";
import { gpuCoordinator } from "./gpuCoordinator";
import path from "path";

const STUCK_THRESHOLD_MS = 10 * 60 * 1000; // 10 minutes threshold for slow model generation
const FAILED_COOLDOWN_MS = 2 * 60 * 1000;  // 2 minutes backoff delay before retrying failed assets
const MAX_RETRIES = 3;

export class WorkerDaemon {
  private isRunning: boolean = false;
  private isProcessing: boolean = false;
  private timer: NodeJS.Timeout | null = null;
  private intervalMs: number;

  constructor() {
    // Default to 1 second for rapid sequential processing, or parse CRON_INTERVAL
    // If CRON_INTERVAL is * * * * *, run every 60 seconds.
    this.intervalMs = config.CRON_INTERVAL === "* * * * *" ? 60000 : 1000;
  }

  /**
   * Starts the background processing loop.
   */
  start(): void {
    if (this.isRunning) {
      console.log("[WorkerDaemon]: Daemon is already running.");
      return;
    }

    this.isRunning = true;
    console.log(`[WorkerDaemon]: Starting background loop with interval ${this.intervalMs / 1000}s`);

    // Run first tick immediately and schedule subsequent ticks
    this.processTick()
      .then(didWork => {
        this.scheduleNext(didWork);
      })
      .catch(err => {
        console.error("[WorkerDaemon Tick Error]:", err);
        this.scheduleNext(false);
      });
  }

  /**
   * Stops the background processing loop gracefully.
   */
  stop(): void {
    this.isRunning = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    console.log("[WorkerDaemon]: Background loop stopped.");
  }

  private scheduleNext(immediate: boolean = false): void {
    if (!this.isRunning) return;
    const delay = immediate ? 0 : this.intervalMs;
    this.timer = setTimeout(async () => {
      try {
        const didWork = await this.processTick();
        this.scheduleNext(didWork);
      } catch (err) {
        console.error("[WorkerDaemon Tick Error]:", err);
        this.scheduleNext(false);
      }
    }, delay);
  }

  /**
   * Core loop iteration. Processes tasks phase by phase:
   * 1. PHASE 1: ALL LLM Tasks (Script generation for PENDING projects + imagePrompt generation for all VideoParts).
   * 2. PHASE 2: ALL TTS Tasks (Audio generation for pending/retryable VideoParts).
   * 3. PHASE 3: ALL ImageGen Tasks (Image generation for pending/retryable VideoParts).
   * 
   * Strict rule for single-GPU setup: Exactly 1 task execution per tick.
   * Returns true if a task was processed, false if no tasks were processed.
   */
  async processTick(): Promise<boolean> {
    if (this.isProcessing) {
      console.log("[WorkerDaemon]: Tick skipped; previous processing tick still in progress.");
      return false;
    }

    this.isProcessing = true;
    try {
      const activePhase = gpuCoordinator.getCurrentPhase();

      // Stick to active phase first to finish pending batch and avoid model thrashing
      if (activePhase === "IMAGEGEN") {
        const handledImageGen = await this.processNextImageGenTask();
        if (handledImageGen) return true;
      } else if (activePhase === "TTS") {
        const handledTts = await this.processNextTtsTask();
        if (handledTts) return true;
      }

      // --- PHASE 1: LLM Tasks ---
      const handledLlm = await this.processNextLlmTask();
      if (handledLlm) return true; // Dedicated LLM task processed; exit tick to preserve GPU focus

      // --- PHASE 2: TTS Tasks (Only if zero LLM tasks remaining across DB) ---
      const handledTts = await this.processNextTtsTask();
      if (handledTts) return true; // Dedicated TTS task processed; exit tick to preserve GPU focus

      // --- PHASE 3: ImageGen Tasks (Only if zero LLM & zero TTS tasks remaining across DB) ---
      const handledImageGen = await this.processNextImageGenTask();
      if (handledImageGen) return true; // Dedicated ImageGen task processed; exit tick to preserve GPU focus

      return false; // No tasks were found/processed
    } finally {
      this.isProcessing = false;
    }
  }

  /**
   * PHASE 1: LLM Tasks Handler
   * 1a. Script generation & part splitting for PENDING VideoProjects.
   * 1b. Generating imagePrompt via LLM for any VideoPart lacking one.
   */
  private async processNextLlmTask(): Promise<boolean> {
    // 1a. Check for PENDING projects requiring LLM script generation & splitting
    const pendingProject = await prisma.videoProject.findFirst({
      where: { status: VideoProjectStatus.PENDING },
      orderBy: { createdAt: "asc" }
    });

    if (pendingProject) {
      console.log(`[WorkerDaemon]: 🤖 [LLM PHASE] Processing PENDING project ${pendingProject.id} for script generation.`);
      try {
        await gpuCoordinator.ensurePhaseEnvironment("LLM");
        await pipelineService.processPendingProject(pendingProject.id);
      } catch (err) {
        console.error(`[WorkerDaemon]: ❌ [LLM ERROR] Failed to process pending project ${pendingProject.id}:`, err);
      }
      return true;
    }

    // 1b. Check for VideoParts missing an imagePrompt (imagePrompt is null/empty and image generation is pending/failed)
    const now = Date.now();
    const stuckCutoff = new Date(now - STUCK_THRESHOLD_MS);
    const failedRetryCutoff = new Date(now - FAILED_COOLDOWN_MS);

    const partNeedingImagePrompt = await prisma.videoPart.findFirst({
      where: {
        imagePrompt: null,
        OR: [
          { imageStatus: PartAssetStatus.PENDING },
          {
            AND: [
              { imageStatus: PartAssetStatus.FAILED },
              { retryCount: { lt: MAX_RETRIES } },
              { updatedAt: { lt: failedRetryCutoff } }
            ]
          },
          {
            AND: [
              { imageStatus: PartAssetStatus.GENERATING },
              { updatedAt: { lt: stuckCutoff } }
            ]
          }
        ]
      },
      orderBy: { sequenceNumber: "asc" }
    });

    if (partNeedingImagePrompt) {
      console.log(`[WorkerDaemon]: 🤖 [LLM PHASE] Generating image prompt for Part ${partNeedingImagePrompt.id} (Seq ${partNeedingImagePrompt.sequenceNumber}).`);
      try {
        await gpuCoordinator.ensurePhaseEnvironment("LLM");
        const prompt = await llmClient.generateImagePrompt(partNeedingImagePrompt.partText);
        await prisma.videoPart.update({
          where: { id: partNeedingImagePrompt.id },
          data: { imagePrompt: prompt }
        });
        console.log(`[WorkerDaemon]: ✅ [LLM COMPLETED] Generated image prompt for Part ${partNeedingImagePrompt.id}.`);
      } catch (err) {
        console.error(`[WorkerDaemon]: ❌ [LLM ERROR] Failed to generate image prompt for Part ${partNeedingImagePrompt.id}:`, err);
        // Mark image status as FAILED and increment retry count so worker won't lock up
        await prisma.videoPart.update({
          where: { id: partNeedingImagePrompt.id },
          data: {
            imageStatus: PartAssetStatus.FAILED,
            retryCount: partNeedingImagePrompt.retryCount + 1
          }
        });
      }
      return true;
    }

    return false;
  }

  /**
   * PHASE 2: TTS Tasks Handler
   * Generates audio for exactly 1 VideoPart whose audioStatus is PENDING or retryable FAILED.
   */
  private async processNextTtsTask(): Promise<boolean> {
    const now = Date.now();
    const stuckCutoff = new Date(now - STUCK_THRESHOLD_MS);
    const failedRetryCutoff = new Date(now - FAILED_COOLDOWN_MS);

    const partForTts = await prisma.videoPart.findFirst({
      where: {
        OR: [
          { audioStatus: PartAssetStatus.PENDING },
          {
            AND: [
              { audioStatus: PartAssetStatus.FAILED },
              { retryCount: { lt: MAX_RETRIES } },
              { updatedAt: { lt: failedRetryCutoff } }
            ]
          },
          {
            AND: [
              { audioStatus: PartAssetStatus.GENERATING },
              { updatedAt: { lt: stuckCutoff } }
            ]
          }
        ]
      },
      orderBy: { sequenceNumber: "asc" }
    });

    if (!partForTts) return false;

    console.log(`[WorkerDaemon]: 🎙️ [TTS PHASE] Processing Part ${partForTts.id} (Seq ${partForTts.sequenceNumber}) of Project ${partForTts.projectId}`);

    try {
      await gpuCoordinator.ensurePhaseEnvironment("TTS");
    } catch (gpuErr) {
      console.error(`[WorkerDaemon]: ❌ [GPU COORDINATOR ERROR] Failed to prepare TTS phase environment:`, gpuErr);
      return false;
    }

    // Update parent project status
    await prisma.videoProject.updateMany({
      where: {
        id: partForTts.projectId,
        status: { notIn: [VideoProjectStatus.ASSET_GENERATION_IN_PROGRESS, VideoProjectStatus.COMPLETED, VideoProjectStatus.FAILED] }
      },
      data: { status: VideoProjectStatus.ASSET_GENERATION_IN_PROGRESS }
    });

    // File path setup
    const projectAssetDir = path.join(config.ASSET_STORE_DIR, `project_${partForTts.projectId}`);
    const seqStr = String(partForTts.sequenceNumber).padStart(3, "0");
    const audioPath = path.join(projectAssetDir, `aud_${seqStr}.mp3`);

    // Update DB status to GENERATING
    await prisma.videoPart.update({
      where: { id: partForTts.id },
      data: { audioStatus: PartAssetStatus.GENERATING }
    });

    const textForTts = partForTts.ttsText || partForTts.partText;
    const textPreview = textForTts.length > 50 ? `${textForTts.substring(0, 50)}...` : textForTts;

    console.log(`[WorkerDaemon]: 🎙️ [TTS START] Requesting audio generation for Part ${partForTts.id} | Text: "${textPreview}"`);

    const startTime = Date.now();
    try {
      await ttsClient.generateAudio(textForTts, audioPath);
      const durationSec = (Date.now() - startTime) / 1000;

      await prisma.videoPart.update({
        where: { id: partForTts.id },
        data: {
          audioStatus: PartAssetStatus.COMPLETED,
          audioPath: audioPath,
          audioGenSec: durationSec
        }
      });
      console.log(`[WorkerDaemon]: ✅ [TTS COMPLETED] Audio generated for Part ${partForTts.id} in ${durationSec.toFixed(2)}s | Output: ${audioPath}`);
    } catch (err) {
      console.error(`[WorkerDaemon]: ❌ [TTS ERROR] Audio generation failed for Part ${partForTts.id}:`, err);
      await prisma.videoPart.update({
        where: { id: partForTts.id },
        data: {
          audioStatus: PartAssetStatus.FAILED,
          retryCount: partForTts.retryCount + 1
        }
      });
    }

    await this.checkProjectCompletion(partForTts.projectId);
    return true;
  }

  /**
   * PHASE 3: ImageGen Tasks Handler
   * Generates image for exactly 1 VideoPart whose imageStatus is PENDING or retryable FAILED.
   */
  private async processNextImageGenTask(): Promise<boolean> {
    const now = Date.now();
    const stuckCutoff = new Date(now - STUCK_THRESHOLD_MS);
    const failedRetryCutoff = new Date(now - FAILED_COOLDOWN_MS);

    const partForImage = await prisma.videoPart.findFirst({
      where: {
        OR: [
          { imageStatus: PartAssetStatus.PENDING },
          {
            AND: [
              { imageStatus: PartAssetStatus.FAILED },
              { retryCount: { lt: MAX_RETRIES } },
              { updatedAt: { lt: failedRetryCutoff } }
            ]
          },
          {
            AND: [
              { imageStatus: PartAssetStatus.GENERATING },
              { updatedAt: { lt: stuckCutoff } }
            ]
          }
        ]
      },
      include: {
        project: {
          include: {
            persona: true
          }
        }
      },
      orderBy: { sequenceNumber: "asc" }
    });

    if (!partForImage) return false;

    console.log(`[WorkerDaemon]: 🖼️ [IMAGEGEN PHASE] Processing Part ${partForImage.id} (Seq ${partForImage.sequenceNumber}) of Project ${partForImage.projectId}`);

    try {
      await gpuCoordinator.ensurePhaseEnvironment("IMAGEGEN");
    } catch (gpuErr) {
      console.error(`[WorkerDaemon]: ❌ [GPU COORDINATOR ERROR] Failed to prepare IMAGEGEN phase environment:`, gpuErr);
      return false;
    }

    // Update parent project status
    await prisma.videoProject.updateMany({
      where: {
        id: partForImage.projectId,
        status: { notIn: [VideoProjectStatus.ASSET_GENERATION_IN_PROGRESS, VideoProjectStatus.COMPLETED, VideoProjectStatus.FAILED] }
      },
      data: { status: VideoProjectStatus.ASSET_GENERATION_IN_PROGRESS }
    });

    // File path setup
    const projectAssetDir = path.join(config.ASSET_STORE_DIR, `project_${partForImage.projectId}`);
    const seqStr = String(partForImage.sequenceNumber).padStart(3, "0");
    const imagePath = path.join(projectAssetDir, `img_${seqStr}.png`);

    // Update DB status to GENERATING
    await prisma.videoPart.update({
      where: { id: partForImage.id },
      data: { imageStatus: PartAssetStatus.GENERATING }
    });

    const promptForImage = partForImage.imagePrompt || partForImage.partText;
    const promptPreview = promptForImage.length > 50 ? `${promptForImage.substring(0, 50)}...` : promptForImage;

    console.log(`[WorkerDaemon]: 🖼️ [IMAGEGEN START] Requesting image generation for Part ${partForImage.id} | Prompt: "${promptPreview}"`);

    const startTime = Date.now();
    try {
      await imageGenClient.generateImage(
        promptForImage,
        partForImage.project.persona.referenceImages,
        imagePath
      );
      const durationSec = (Date.now() - startTime) / 1000;

      await prisma.videoPart.update({
        where: { id: partForImage.id },
        data: {
          imageStatus: PartAssetStatus.COMPLETED,
          imagePath: imagePath,
          imageGenSec: durationSec
        }
      });
      console.log(`[WorkerDaemon]: ✅ [IMAGEGEN COMPLETED] Image generated for Part ${partForImage.id} in ${durationSec.toFixed(2)}s | Output: ${imagePath}`);
    } catch (err) {
      console.error(`[WorkerDaemon]: ❌ [IMAGEGEN ERROR] Image generation failed for Part ${partForImage.id}:`, err);
      await prisma.videoPart.update({
        where: { id: partForImage.id },
        data: {
          imageStatus: PartAssetStatus.FAILED,
          retryCount: partForImage.retryCount + 1
        }
      });
    }

    await this.checkProjectCompletion(partForImage.projectId);
    return true;
  }

  private async checkProjectCompletion(projectId: number): Promise<void> {
    const totalPartsCount = await prisma.videoPart.count({
      where: { projectId }
    });

    const completedPartsCount = await prisma.videoPart.count({
      where: {
        projectId,
        audioStatus: PartAssetStatus.COMPLETED,
        imageStatus: PartAssetStatus.COMPLETED
      }
    });

    if (totalPartsCount > 0 && totalPartsCount === completedPartsCount) {
      console.log(`[WorkerDaemon]: Project ${projectId} is complete (${completedPartsCount}/${totalPartsCount} parts). Updating project status to COMPLETED.`);
      try {
        const projectAssetDir = path.resolve(path.join(config.ASSET_STORE_DIR, `project_${projectId}`));
        await prisma.videoProject.update({
          where: { id: projectId },
          data: {
            status: VideoProjectStatus.COMPLETED,
            exportDirectory: projectAssetDir
          }
        });
      } catch (err) {
        console.error(`[WorkerDaemon]: Failed to update project status for ${projectId}:`, err);
        // Set project to FAILED status
        await prisma.videoProject.update({
          where: { id: projectId },
          data: { status: VideoProjectStatus.FAILED }
        }).catch(dbErr => console.error("Failed to set project status to FAILED:", dbErr));
      }
    }
  }
}

export const workerDaemon = new WorkerDaemon();
