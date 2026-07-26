import { prisma } from "../config/db";
import { config } from "../config/env";
import { ttsClient } from "../services/ai/tts.client";
import { imageGenClient } from "../services/ai/imagegen.client";
import { llmClient } from "../services/ai/llm.client";
import { PartAssetStatus, VideoProjectStatus, VideoPart } from "@prisma/client";
import path from "path";

export class WorkerDaemon {
  private isRunning: boolean = false;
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

    // Run immediately on start
    this.processTick().catch(err => console.error("[WorkerDaemon Tick Error]:", err));

    this.scheduleNext();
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
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);

    // 1. Fetch pending, failed, or stuck parts (limit to 5 to avoid overloading)
    const parts = await prisma.videoPart.findMany({
      where: {
        OR: [
          { audioStatus: { in: [PartAssetStatus.PENDING, PartAssetStatus.FAILED] } },
          { imageStatus: { in: [PartAssetStatus.PENDING, PartAssetStatus.FAILED] } },
          // Auto-recovery: If task is generating for more than 5 minutes, assume worker crashed
          {
            AND: [
              { audioStatus: PartAssetStatus.GENERATING },
              { updatedAt: { lt: fiveMinutesAgo } }
            ]
          },
          {
            AND: [
              { imageStatus: PartAssetStatus.GENERATING },
              { updatedAt: { lt: fiveMinutesAgo } }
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

    // Process parts sequentially or in parallel chunks
    for (const part of parts) {
      await this.processPart(part);
    }
  }

  private async processPart(part: VideoPart & { project: { persona: { referenceImages: string[] } } }): Promise<void> {
    console.log(`[WorkerDaemon]: Processing Part ${part.id} (Seq ${part.sequenceNumber}) of Project ${part.projectId}`);

    // Update parent project status to generation in progress if needed
    await prisma.videoProject.updateMany({
      where: {
        id: part.projectId,
        status: { notIn: [VideoProjectStatus.ASSET_GENERATION_IN_PROGRESS, VideoProjectStatus.COMPLETED, VideoProjectStatus.FAILED] }
      },
      data: { status: VideoProjectStatus.ASSET_GENERATION_IN_PROGRESS }
    });

    // Determine what needs to be updated
    const processAudio = part.audioStatus !== PartAssetStatus.COMPLETED;
    const processImage = part.imageStatus !== PartAssetStatus.COMPLETED;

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
              computedTtsText = await llmClient.rewriteTextForTts(part.partText);
            }
            const textForTts = computedTtsText || part.partText;

            const startTime = Date.now();
            await ttsClient.generateAudio(textForTts, audioPath);
            audioSuccess = true;
            audioGenSec = (Date.now() - startTime) / 1000;
          } catch (err) {
            console.error(`[WorkerDaemon]: Audio gen failed for part ${part.id}:`, err);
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

            const startTime = Date.now();
            await imageGenClient.generateImage(
              promptForImage,
              part.project.persona.referenceImages,
              imagePath
            );
            imageSuccess = true;
            imageGenSec = (Date.now() - startTime) / 1000;
          } catch (err) {
            console.error(`[WorkerDaemon]: Image gen failed for part ${part.id}:`, err);
            imageSuccess = false;
          }
        })()
      );
    }

    // Await both operations concurrently
    await Promise.all(tasks);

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
