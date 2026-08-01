import { prisma } from "../config/db";
import { config } from "../config/env";
import { ttsClient } from "../services/ai/tts.client";
import { imageGenClient } from "../services/ai/imagegen.client";
import { llmClient } from "../services/ai/llm.client";
import { PartAssetStatus, VideoProjectStatus, VideoPart } from "@prisma/client";
import { pipelineService } from "../services/pipeline.service";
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
    // Default to 10 seconds for development to process quickly, or parse CRON_INTERVAL
    // If CRON_INTERVAL is * * * * *, run every 60 seconds.
    this.intervalMs = config.CRON_INTERVAL === "* * * * *" ? 60000 : 10000;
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

    // Run first tick immediately and schedule subsequent ticks only when complete
    this.processTick()
      .catch(err => console.error("[WorkerDaemon Tick Error]:", err))
      .finally(() => {
        this.scheduleNext();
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

  private scheduleNext(): void {
    if (!this.isRunning) return;
    this.timer = setTimeout(async () => {
      try {
        await this.processTick();
      } catch (err) {
        console.error("[WorkerDaemon Tick Error]:", err);
      } finally {
        this.scheduleNext();
      }
    }, this.intervalMs);
  }

  /**
   * Core loop iteration. Polls pending or stuck parts and processes them.
   */
  async processTick(): Promise<void> {
    if (this.isProcessing) {
      console.log("[WorkerDaemon]: Tick skipped; previous processing tick still in progress.");
      return;
    }

    this.isProcessing = true;
    try {
      // 1. Process PENDING projects (script generation & splitting)
      const pendingProjects = await prisma.videoProject.findMany({
        where: { status: VideoProjectStatus.PENDING },
        take: 5
      });

      if (pendingProjects.length > 0) {
        console.log(`[WorkerDaemon]: Found ${pendingProjects.length} PENDING project(s) to initiate script pipeline.`);
        for (const proj of pendingProjects) {
          try {
            await pipelineService.processPendingProject(proj.id);
          } catch (err) {
            console.error(`[WorkerDaemon]: Failed to process pending project ${proj.id}:`, err);
          }
        }
      }

      const now = Date.now();
      const stuckCutoff = new Date(now - STUCK_THRESHOLD_MS);
      const failedRetryCutoff = new Date(now - FAILED_COOLDOWN_MS);

      // Fetch pending, failed (with backoff & max retry limit), or stuck parts
      const parts = await prisma.videoPart.findMany({
        where: {
          OR: [
            { audioStatus: PartAssetStatus.PENDING },
            { imageStatus: PartAssetStatus.PENDING },
            {
              AND: [
                { audioStatus: PartAssetStatus.FAILED },
                { retryCount: { lt: MAX_RETRIES } },
                { updatedAt: { lt: failedRetryCutoff } }
              ]
            },
            {
              AND: [
                { imageStatus: PartAssetStatus.FAILED },
                { retryCount: { lt: MAX_RETRIES } },
                { updatedAt: { lt: failedRetryCutoff } }
              ]
            },
            {
              AND: [
                { audioStatus: PartAssetStatus.GENERATING },
                { updatedAt: { lt: stuckCutoff } }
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
        orderBy: { sequenceNumber: "asc" },
        take: 5
      });

      if (parts.length === 0) {
        return;
      }

      console.log(`[WorkerDaemon]: Found ${parts.length} parts to process.`);

      for (const part of parts) {
        await this.processPart(part);
      }
    } finally {
      this.isProcessing = false;
    }
  }

  private async processPart(part: VideoPart & { project: { persona: { referenceImages: string[] } } }): Promise<void> {
    const now = Date.now();
    const stuckCutoffTime = now - STUCK_THRESHOLD_MS;
    const failedRetryCutoffTime = now - FAILED_COOLDOWN_MS;
    const updatedAtTime = part.updatedAt.getTime();

    // Strict evaluation: only process asset if it is PENDING, FAILED (and ready for retry), or stuck GENERATING (> 10 mins)
    const processAudio = (
      part.audioStatus === PartAssetStatus.PENDING ||
      (part.audioStatus === PartAssetStatus.FAILED && part.retryCount < MAX_RETRIES && updatedAtTime < failedRetryCutoffTime) ||
      (part.audioStatus === PartAssetStatus.GENERATING && updatedAtTime < stuckCutoffTime)
    );

    const processImage = (
      part.imageStatus === PartAssetStatus.PENDING ||
      (part.imageStatus === PartAssetStatus.FAILED && part.retryCount < MAX_RETRIES && updatedAtTime < failedRetryCutoffTime) ||
      (part.imageStatus === PartAssetStatus.GENERATING && updatedAtTime < stuckCutoffTime)
    );

    if (!processAudio && !processImage) {
      console.log(`[WorkerDaemon]: Skipping Part ${part.id} (Seq ${part.sequenceNumber}) as audio and image generation are active or awaiting retry cooldown.`);
      return;
    }

    console.log(`[WorkerDaemon]: Processing Part ${part.id} (Seq ${part.sequenceNumber}) of Project ${part.projectId} (Audio: ${processAudio}, Image: ${processImage})`);

    // Update parent project status to generation in progress if needed
    await prisma.videoProject.updateMany({
      where: {
        id: part.projectId,
        status: { notIn: [VideoProjectStatus.ASSET_GENERATION_IN_PROGRESS, VideoProjectStatus.COMPLETED, VideoProjectStatus.FAILED] }
      },
      data: { status: VideoProjectStatus.ASSET_GENERATION_IN_PROGRESS }
    });

    // Define storage filenames and directories
    const projectAssetDir = path.join(config.ASSET_STORE_DIR, `project_${part.projectId}`);
    const seqStr = String(part.sequenceNumber).padStart(3, "0");

    const audioPath = path.join(projectAssetDir, `aud_${seqStr}.mp3`);
    const imagePath = path.join(projectAssetDir, `img_${seqStr}.png`);

    // Atomically set statuses to GENERATING in DB
    await prisma.videoPart.update({
      where: { id: part.id },
      data: {
        audioStatus: processAudio ? PartAssetStatus.GENERATING : part.audioStatus,
        imageStatus: processImage ? PartAssetStatus.GENERATING : part.imageStatus,
      }
    });

    const tasks: Promise<void>[] = [];
    let audioSuccess = !processAudio;
    let imageSuccess = !processImage;
    let audioGenSec: number | null = null;
    let imageGenSec: number | null = null;
    let computedTtsText: string | null = part.ttsText;
    let computedImagePrompt: string | null = part.imagePrompt;

    // Audio generation promise
    if (processAudio) {
      tasks.push(
        (async () => {
          try {
            if (!computedTtsText) {
              computedTtsText = part.ttsText || part.partText;
            }
            const textForTts = computedTtsText || part.partText;
            const textPreview = textForTts.length > 50 ? `${textForTts.substring(0, 50)}...` : textForTts;

            console.log(`[WorkerDaemon]: 🎙️ [TTS START] Requesting audio generation for Part ${part.id} (Seq ${part.sequenceNumber}) | Text: "${textPreview}"`);

            const startTime = Date.now();
            await ttsClient.generateAudio(textForTts, audioPath);
            const durationSec = (Date.now() - startTime) / 1000;

            audioSuccess = true;
            audioGenSec = durationSec;
            console.log(`[WorkerDaemon]: ✅ [TTS COMPLETED] Audio generated for Part ${part.id} in ${durationSec.toFixed(2)}s | Output: ${audioPath}`);
          } catch (err) {
            console.error(`[WorkerDaemon]: ❌ [TTS ERROR] Audio generation failed for Part ${part.id}:`, err);
            audioSuccess = false;
          }
        })()
      );
    }

    // Image generation promise
    if (processImage) {
      tasks.push(
        (async () => {
          try {
            if (!computedImagePrompt) {
              computedImagePrompt = await llmClient.generateImagePrompt(part.partText);
            }
            const promptForImage = computedImagePrompt || part.partText;
            const promptPreview = promptForImage.length > 50 ? `${promptForImage.substring(0, 50)}...` : promptForImage;

            console.log(`[WorkerDaemon]: 🖼️ [IMAGEGEN START] Requesting image generation for Part ${part.id} (Seq ${part.sequenceNumber}) | Prompt: "${promptPreview}"`);

            const startTime = Date.now();
            await imageGenClient.generateImage(
              promptForImage,
              part.project.persona.referenceImages,
              imagePath
            );
            const durationSec = (Date.now() - startTime) / 1000;

            imageSuccess = true;
            imageGenSec = durationSec;
            console.log(`[WorkerDaemon]: ✅ [IMAGEGEN COMPLETED] Image generated for Part ${part.id} in ${durationSec.toFixed(2)}s | Output: ${imagePath}`);
          } catch (err) {
            console.error(`[WorkerDaemon]: ❌ [IMAGEGEN ERROR] Image generation failed for Part ${part.id}:`, err);
            imageSuccess = false;
          }
        })()
      );
    }

    // Await both operations concurrently
    await Promise.all(tasks);

    const hasFailure = (processAudio && !audioSuccess) || (processImage && !imageSuccess);
    const newRetryCount = hasFailure ? part.retryCount + 1 : part.retryCount;

    // Save outputs and transition statuses
    await prisma.videoPart.update({
      where: { id: part.id },
      data: {
        ttsText: computedTtsText,
        imagePrompt: computedImagePrompt,
        audioStatus: processAudio
          ? (audioSuccess ? PartAssetStatus.COMPLETED : PartAssetStatus.FAILED)
          : part.audioStatus,
        audioPath: audioSuccess ? audioPath : part.audioPath,
        audioGenSec: processAudio
          ? (audioSuccess ? audioGenSec : null)
          : part.audioGenSec,
        imageStatus: processImage
          ? (imageSuccess ? PartAssetStatus.COMPLETED : PartAssetStatus.FAILED)
          : part.imageStatus,
        imagePath: imageSuccess ? imagePath : part.imagePath,
        imageGenSec: processImage
          ? (imageSuccess ? imageGenSec : null)
          : part.imageGenSec,
        retryCount: newRetryCount,
      }
    });

    // Check project completion
    await this.checkProjectCompletion(part.projectId);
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
