import { prisma } from "../config/db";
import { config } from "../config/env";
import { ttsClient } from "../services/ai/tts.client";
import { imageGenClient } from "../services/ai/imagegen.client";
import { videoGenClient } from "../services/ai/videogen.client";
import { flashHeadClient } from "../services/ai/flashhead.client";
import { llmClient } from "../services/ai/llm.client";
import { PartAssetStatus, VideoProjectStatus, AssetType, ProjectType, ShortsProjectStatus } from "@prisma/client";

import { pipelineService } from "../services/pipeline.service";
import { shortsService } from "../services/shorts.service";
import { gpuCoordinator } from "./gpuCoordinator";
import { getExactAudioDurationInSeconds } from "../utils/audioDuration";
import { extractWordTimestamps } from "../utils/whisperTranscriber";
import { stitchProjectVideo, stitchProjectAudio, upscaleProjectVideo } from "../utils/ffmpegStitcher";
import { sanitizeTtsText, detectAudioRepetition } from "../utils/ttsSanitizer";
import path from "path";
import fs from "fs";
import { burnSubtitlesToVideo } from "../utils/subtitleBurner";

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
    // setTimeout(() => {
    //   this.checkProjectCompletion(62);
    // }, 2000);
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

  /**
   * Returns whether the background processing loop is active.
   */
  getIsRunning(): boolean {
    return this.isRunning;
  }

  /**
   * Returns whether a processing tick is currently executing.
   */
  getIsProcessing(): boolean {
    return this.isProcessing;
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
      if (activePhase === "BURNING_SUBTITLES") {
        const handledSubtitles = await this.processNextBurningSubtitlesTask();
        if (handledSubtitles) return true;
      } else if (activePhase === "UPSCALING") {
        const handledUpscaling = await this.processNextUpscalingTask();
        if (handledUpscaling) return true;
      } else if (activePhase === "FLASHHEAD") {
        const handledFlashHead = await this.processNextFlashHeadTask();
        if (handledFlashHead) return true;
      } else if (activePhase === "VIDEOGEN") {
        const handledVideoGen = await this.processNextVideoGenTask();
        if (handledVideoGen) return true;
      } else if (activePhase === "IMAGEGEN") {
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

      // --- PHASE 4: VideoGen Tasks (Only if zero LLM, TTS & ImageGen tasks remaining) ---
      const handledVideoGen = await this.processNextVideoGenTask();
      if (handledVideoGen) return true; // Dedicated VideoGen task processed; exit tick to preserve GPU focus

      // --- PHASE 5: FlashHead Tasks (Only if zero LLM, TTS, ImageGen & VideoGen tasks remaining) ---
      const handledFlashHead = await this.processNextFlashHeadTask();
      if (handledFlashHead) return true; // Dedicated FlashHead task processed; exit tick to preserve GPU focus

      // --- PHASE 6: Upscaling Tasks (Only if zero LLM, TTS, ImageGen, VideoGen & FlashHead tasks remaining) ---
      const handledUpscaling = await this.processNextUpscalingTask();
      if (handledUpscaling) return true; // Dedicated Upscaling task processed; exit tick to preserve GPU focus

      // --- PHASE 7: Subtitle Burning Tasks (Only if zero LLM, TTS, ImageGen, VideoGen, FlashHead & Upscaling tasks remaining) ---
      const handledSubtitles = await this.processNextBurningSubtitlesTask();
      if (handledSubtitles) return true; // Dedicated Subtitles task processed; exit tick to preserve GPU focus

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
    if (config.PAUSE_LLM_GENERATION) {
      return false;
    }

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

    // 1b. Check for projects in VIDEO_PLANNING_PENDING status requiring LLM video planning
    const pendingPlanningProject = await prisma.videoProject.findFirst({
      where: { status: VideoProjectStatus.VIDEO_PLANNING_PENDING },
      orderBy: { createdAt: "asc" }
    });

    if (pendingPlanningProject) {
      console.log(`[WorkerDaemon]: 🤖 [LLM PHASE] Planning video assets for Project ${pendingPlanningProject.id}.`);
      try {
        await gpuCoordinator.ensurePhaseEnvironment("LLM");
        await prisma.videoProject.update({
          where: { id: pendingPlanningProject.id },
          data: { status: VideoProjectStatus.VIDEO_PLANNING_IN_PROGRESS }
        });
        await pipelineService.planVideoAssetsForProject(pendingPlanningProject.id);
        await prisma.videoProject.update({
          where: { id: pendingPlanningProject.id },
          data: { status: VideoProjectStatus.VIDEO_PLANNING_COMPLETED }
        });
        await prisma.videoProject.update({
          where: { id: pendingPlanningProject.id },
          data: { status: VideoProjectStatus.ASSET_GENERATION_IN_PROGRESS }
        });
        console.log(`[WorkerDaemon]: ✅ [LLM COMPLETED] Video assets planned for Project ${pendingPlanningProject.id}.`);
      } catch (err) {
        console.error(`[WorkerDaemon]: ❌ [LLM ERROR] Failed to plan video assets for project ${pendingPlanningProject.id}:`, err);
      }
      return true;
    }

    // 1c. Check for PENDING ShortsProjects requiring transcription, LLM discovery & verification
    const pendingShortsProject = prisma.shortsProject
      ? await prisma.shortsProject.findFirst({
          where: { status: ShortsProjectStatus.PENDING },
          orderBy: { createdAt: "asc" },
        })
      : null;

    if (pendingShortsProject) {
      console.log(`[WorkerDaemon]: 🤖 [LLM PHASE] Processing PENDING ShortsProject ${pendingShortsProject.id} for project ${pendingShortsProject.videoProjectId}.`);
      try {
        await gpuCoordinator.ensurePhaseEnvironment("LLM");
        await shortsService.processPendingShortsProject(pendingShortsProject.id);
      } catch (err) {
        console.error(`[WorkerDaemon]: ❌ [LLM ERROR] Failed to process ShortsProject ${pendingShortsProject.id}:`, err);
      }
      return true;
    }

    // 1d. Check for VideoPartAssets (assetType: VIDEO) missing a prompt (prompt is null/empty and asset generation is pending/failed)
    const now = Date.now();
    const stuckCutoff = new Date(now - STUCK_THRESHOLD_MS);
    const failedRetryCutoff = new Date(now - FAILED_COOLDOWN_MS);

    const failedVideoAssetNeedingPrompt = await prisma.videoPartAsset.findFirst({
      where: {
        assetType: AssetType.VIDEO,
        status: PartAssetStatus.FAILED,
        updatedAt: { lt: failedRetryCutoff },
        OR: [{ prompt: null }, { prompt: "" }]
      },
      include: {
        videoPart: true
      },
      orderBy: { createdAt: "asc" }
    });

    if (failedVideoAssetNeedingPrompt) {
      console.log(`[WorkerDaemon]: 🤖 [LLM PHASE] Retrying video prompt generation for Project ${failedVideoAssetNeedingPrompt.projectId}.`);
      try {
        await gpuCoordinator.ensurePhaseEnvironment("LLM");
        await pipelineService.retryFailedVideoPromptsForProject(failedVideoAssetNeedingPrompt.projectId);
      } catch (err) {
        console.error(`[WorkerDaemon]: ❌ [LLM ERROR] Failed to retry video prompts for project ${failedVideoAssetNeedingPrompt.projectId}:`, err);
      }
      return true;
    }

    // 1d. Check for VideoPartAssets missing an image prompt (prompt is null/empty and asset generation is pending/failed)
    const assetNeedingPrompt = await prisma.videoPartAsset.findFirst({
      where: {
        assetType: AssetType.IMAGE,
        prompt: null,
        OR: [
          { status: PartAssetStatus.PENDING },
          {
            AND: [
              { status: PartAssetStatus.FAILED },
              { retryCount: { lt: MAX_RETRIES } },
              { updatedAt: { lt: failedRetryCutoff } }
            ]
          },
          {
            AND: [
              { status: PartAssetStatus.GENERATING },
              { updatedAt: { lt: stuckCutoff } }
            ]
          }
        ]
      },
      include: {
        videoPart: true
      },
      orderBy: { createdAt: "asc" }
    });

    if (assetNeedingPrompt) {
      console.log(`[WorkerDaemon]: 🤖 [LLM PHASE] Generating image prompt for Asset ${assetNeedingPrompt.id} of Part ${assetNeedingPrompt.videoPartId} (Seq ${assetNeedingPrompt.videoPart.sequenceNumber}).`);
      try {
        await gpuCoordinator.ensurePhaseEnvironment("LLM");
        const promptStartTime = Date.now();
        const prompt = await llmClient.generateImagePrompt(assetNeedingPrompt.videoPart.partText);
        const promptGenSec = parseFloat(((Date.now() - promptStartTime) / 1000).toFixed(2));
        await prisma.videoPartAsset.update({
          where: { id: assetNeedingPrompt.id },
          data: {
            prompt,
            promptGenSec
          }
        });
        console.log(`[WorkerDaemon]: ✅ [LLM COMPLETED] Generated image prompt for Asset ${assetNeedingPrompt.id} in ${promptGenSec}s.`);
      } catch (err) {
        console.error(`[WorkerDaemon]: ❌ [LLM ERROR] Failed to generate image prompt for Asset ${assetNeedingPrompt.id}:`, err);
        // Mark asset status as FAILED and increment retry count so worker won't lock up
        await prisma.videoPartAsset.update({
          where: { id: assetNeedingPrompt.id },
          data: {
            status: PartAssetStatus.FAILED,
            retryCount: assetNeedingPrompt.retryCount + 1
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
    if (config.PAUSE_AUDIO_GENERATION) {
      return false;
    }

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
      include: {
        persona: true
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
        status: {
          notIn: [
            VideoProjectStatus.VIDEO_PLANNING_PENDING,
            VideoProjectStatus.VIDEO_PLANNING_IN_PROGRESS,
            VideoProjectStatus.VIDEO_PLANNING_COMPLETED,
            VideoProjectStatus.ASSET_GENERATION_IN_PROGRESS,
            VideoProjectStatus.UPSCALING_PENDING,
            VideoProjectStatus.UPSCALING_IN_PROGRESS,
            VideoProjectStatus.BURNING_SUBTITLES_PENDING,
            VideoProjectStatus.BURNING_SUBTITLES_IN_PROGRESS,
            VideoProjectStatus.COMPLETED,
            VideoProjectStatus.FAILED
          ]
        }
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

    const textForTts = sanitizeTtsText(partForTts.ttsText || partForTts.partText);
    const textPreview = textForTts.length > 50 ? `${textForTts.substring(0, 50)}...` : textForTts;

    console.log(`[WorkerDaemon]: 🎙️ [TTS START] Requesting audio generation for Part ${partForTts.id} | Text: "${textPreview}"`);

    const startTime = Date.now();
    try {
      const refAudioPath = partForTts.persona?.referenceAudioPath || undefined;
      await ttsClient.generateAudio(textForTts, audioPath, refAudioPath);
      const durationSec = (Date.now() - startTime) / 1000;

      let audioDuration: number | null = null;
      try {
        // Measure exact physical audio duration with 2-decimal float precision.
        // Integer rounding (Math.round) caused cumulative timeline drift of 1.5s-2.5s across 20-40 stitched parts.
        const rawDuration = await getExactAudioDurationInSeconds(audioPath);
        audioDuration = Math.round(rawDuration * 100) / 100;
      } catch (durErr) {
        console.warn(`[WorkerDaemon]: Warning: Failed to extract audio duration for ${audioPath}:`, durErr);
      }

      let wordTimestampsJson: string | null = null;
      try {
        const timestampResult = await extractWordTimestamps(audioPath);
        wordTimestampsJson = JSON.stringify(timestampResult);

        // Check for audio repetition or hallucination against partText
        if (timestampResult?.text) {
          const repetitionCheck = detectAudioRepetition(timestampResult.text, partForTts.partText);
          if (repetitionCheck.hasRepetition) {
            console.warn(
              `[WorkerDaemon]: ⚠️ Detected TTS audio repetition/hallucination in Part ${partForTts.id} (${repetitionCheck.reason}). Retrying audio generation once with clean plain text...`
            );
            const cleanPlainText = sanitizeTtsText(partForTts.partText);
            await ttsClient.generateAudio(cleanPlainText, audioPath, refAudioPath);

            try {
              const rawDuration = await getExactAudioDurationInSeconds(audioPath);
              audioDuration = Math.round(rawDuration * 100) / 100;
            } catch (durErr) {
              console.warn(`[WorkerDaemon]: Warning: Failed to re-extract audio duration for ${audioPath}:`, durErr);
            }

            try {
              const reTimestampResult = await extractWordTimestamps(audioPath);
              if (reTimestampResult) {
                wordTimestampsJson = JSON.stringify(reTimestampResult);
              }
            } catch (reTsErr) {
              console.warn(`[WorkerDaemon]: Warning: Failed to re-extract word timestamps for ${audioPath}:`, reTsErr);
            }
          }
        }
      } catch (tsErr) {
        console.warn(`[WorkerDaemon]: Warning: Failed to extract word timestamps for ${audioPath}:`, tsErr);
      }

      await prisma.videoPart.update({
        where: { id: partForTts.id },
        data: {
          audioStatus: PartAssetStatus.COMPLETED,
          audioPath: audioPath,
          audioGenSec: durationSec,
          audioDuration: audioDuration,
          wordTimestamps: wordTimestampsJson,
        }
      });
      console.log(`[WorkerDaemon]: ✅ [TTS COMPLETED] Audio generated for Part ${partForTts.id} in ${durationSec.toFixed(2)}s (audio duration: ${audioDuration ?? "N/A"}s) | Output: ${audioPath}`);

      // Check if all audio parts for this project are completed, then plan video assets
      const totalPartsCount = await prisma.videoPart.count({
        where: { projectId: partForTts.projectId }
      });
      const completedAudioPartsCount = await prisma.videoPart.count({
        where: {
          projectId: partForTts.projectId,
          audioStatus: PartAssetStatus.COMPLETED
        }
      });

      if (totalPartsCount > 0 && totalPartsCount === completedAudioPartsCount) {
        const project = await prisma.videoProject.findUnique({
          where: { id: partForTts.projectId },
          select: { type: true }
        });

        if (project?.type === ProjectType.AUDIOBOOK) {
          console.log(`[WorkerDaemon]: All ${completedAudioPartsCount}/${totalPartsCount} audio parts completed for AUDIOBOOK Project ${partForTts.projectId}. Skipping video planning...`);
        } else if (project?.type === ProjectType.TALKING_HEAD_VIDEO) {
          console.log(`[WorkerDaemon]: All ${completedAudioPartsCount}/${totalPartsCount} audio parts completed for TALKING_HEAD_VIDEO Project ${partForTts.projectId}. Creating talking head assets directly...`);
          await pipelineService.createTalkingHeadAssetsForProject(partForTts.projectId);
          await prisma.videoProject.update({
            where: { id: partForTts.projectId },
            data: { status: VideoProjectStatus.ASSET_GENERATION_IN_PROGRESS }
          });
        } else {
          console.log(`[WorkerDaemon]: All ${completedAudioPartsCount}/${totalPartsCount} audio parts completed for Project ${partForTts.projectId}. Setting project status to VIDEO_PLANNING_PENDING...`);
          await prisma.videoProject.update({
            where: { id: partForTts.projectId },
            data: { status: VideoProjectStatus.VIDEO_PLANNING_PENDING }
          });
        }
      }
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
  /**
   * PHASE 3: ImageGen Tasks Handler
   * Generates image for exactly 1 VideoPartAsset whose status is PENDING or retryable FAILED.
   */
  private async processNextImageGenTask(): Promise<boolean> {
    if (config.PAUSE_VIDEO_GENERATION) {
      return false;
    }

    const now = Date.now();
    const stuckCutoff = new Date(now - STUCK_THRESHOLD_MS);
    const failedRetryCutoff = new Date(now - FAILED_COOLDOWN_MS);

    const assetForImage = await prisma.videoPartAsset.findFirst({
      where: {
        assetType: AssetType.IMAGE,
        OR: [
          { status: PartAssetStatus.PENDING },
          {
            AND: [
              { status: PartAssetStatus.FAILED },
              { retryCount: { lt: MAX_RETRIES } },
              { updatedAt: { lt: failedRetryCutoff } }
            ]
          },
          {
            AND: [
              { status: PartAssetStatus.GENERATING },
              { updatedAt: { lt: stuckCutoff } }
            ]
          }
        ]
      },
      include: {
        videoPart: {
          include: {
            project: {
              include: {
                persona: true
              }
            }
          }
        }
      },
      orderBy: { createdAt: "asc" }
    });

    if (!assetForImage) return false;

    const videoPart = assetForImage.videoPart;
    console.log(`[WorkerDaemon]: 🖼️ [IMAGEGEN PHASE] Processing Asset ${assetForImage.id} (Part ${videoPart.id}, Seq ${videoPart.sequenceNumber}) of Project ${videoPart.projectId}`);

    try {
      await gpuCoordinator.ensurePhaseEnvironment("IMAGEGEN");
    } catch (gpuErr) {
      console.error(`[WorkerDaemon]: ❌ [GPU COORDINATOR ERROR] Failed to prepare IMAGEGEN phase environment:`, gpuErr);
      return false;
    }

    // Update parent project status
    await prisma.videoProject.updateMany({
      where: {
        id: videoPart.projectId,
        status: {
          notIn: [
            VideoProjectStatus.VIDEO_PLANNING_PENDING,
            VideoProjectStatus.VIDEO_PLANNING_IN_PROGRESS,
            VideoProjectStatus.VIDEO_PLANNING_COMPLETED,
            VideoProjectStatus.ASSET_GENERATION_IN_PROGRESS,
            VideoProjectStatus.UPSCALING_PENDING,
            VideoProjectStatus.UPSCALING_IN_PROGRESS,
            VideoProjectStatus.BURNING_SUBTITLES_PENDING,
            VideoProjectStatus.BURNING_SUBTITLES_IN_PROGRESS,
            VideoProjectStatus.COMPLETED,
            VideoProjectStatus.FAILED
          ]
        }
      },
      data: { status: VideoProjectStatus.ASSET_GENERATION_IN_PROGRESS }
    });

    // File path setup
    const projectAssetDir = path.join(config.ASSET_STORE_DIR, `project_${videoPart.projectId}`);
    const seqStr = String(videoPart.sequenceNumber).padStart(3, "0");
    const imagePath = path.join(projectAssetDir, `img_${seqStr}.png`);

    // Update DB status to GENERATING
    await prisma.videoPartAsset.update({
      where: { id: assetForImage.id },
      data: { status: PartAssetStatus.GENERATING }
    });

    const promptForImage = assetForImage.prompt || videoPart.partText;
    const promptPreview = promptForImage.length > 50 ? `${promptForImage.substring(0, 50)}...` : promptForImage;

    console.log(`[WorkerDaemon]: 🖼️ [IMAGEGEN START] Requesting image generation for Asset ${assetForImage.id} | Prompt: "${promptPreview}"`);

    const startTime = Date.now();
    try {
      await imageGenClient.generateImage(
        promptForImage,
        videoPart.project.persona.characterSheetPath,
        imagePath
      );
      const durationSec = (Date.now() - startTime) / 1000;

      await prisma.videoPartAsset.update({
        where: { id: assetForImage.id },
        data: {
          status: PartAssetStatus.COMPLETED,
          path: imagePath,
          genSec: durationSec
        }
      });
      console.log(`[WorkerDaemon]: ✅ [IMAGEGEN COMPLETED] Image generated for Asset ${assetForImage.id} in ${durationSec.toFixed(2)}s | Output: ${imagePath}`);
    } catch (err) {
      console.error(`[WorkerDaemon]: ❌ [IMAGEGEN ERROR] Image generation failed for Asset ${assetForImage.id}:`, err);
      await prisma.videoPartAsset.update({
        where: { id: assetForImage.id },
        data: {
          status: PartAssetStatus.FAILED,
          retryCount: assetForImage.retryCount + 1
        }
      });
    }

    await this.checkProjectCompletion(videoPart.projectId);
    return true;
  }

  /**
   * PHASE 4: VideoGen Tasks Handler
   * Generates video for exactly 1 VideoPartAsset (assetType: VIDEO) whose status is PENDING or retryable FAILED.
   */
  private async processNextVideoGenTask(): Promise<boolean> {
    if (config.PAUSE_VIDEO_GENERATION) {
      return false;
    }

    const now = Date.now();
    const stuckCutoff = new Date(now - STUCK_THRESHOLD_MS);
    const failedRetryCutoff = new Date(now - FAILED_COOLDOWN_MS);

    const assetForVideo = await prisma.videoPartAsset.findFirst({
      where: {
        assetType: AssetType.VIDEO,
        prompt: { not: null },
        OR: [
          { status: PartAssetStatus.PENDING },
          {
            AND: [
              { status: PartAssetStatus.FAILED },
              { retryCount: { lt: MAX_RETRIES } },
              { updatedAt: { lt: failedRetryCutoff } }
            ]
          },
          {
            AND: [
              { status: PartAssetStatus.GENERATING },
              { updatedAt: { lt: stuckCutoff } }
            ]
          }
        ]
      },
      include: {
        videoPart: {
          include: {
            assets: true,
            project: {
              include: {
                persona: true
              }
            }
          }
        }
      },
      orderBy: { createdAt: "asc" }
    });

    if (!assetForVideo) return false;

    const videoPart = assetForVideo.videoPart;
    console.log(`[WorkerDaemon]: 🎬 [VIDEOGEN PHASE] Processing Asset ${assetForVideo.id} (Part ${videoPart.id}, Seq ${videoPart.sequenceNumber}) of Project ${videoPart.projectId}`);

    try {
      await gpuCoordinator.ensurePhaseEnvironment("VIDEOGEN");
    } catch (gpuErr) {
      console.error(`[WorkerDaemon]: ❌ [GPU COORDINATOR ERROR] Failed to prepare VIDEOGEN phase environment:`, gpuErr);
      return false;
    }

    // Update parent project status
    await prisma.videoProject.updateMany({
      where: {
        id: videoPart.projectId,
        status: {
          notIn: [
            VideoProjectStatus.VIDEO_PLANNING_PENDING,
            VideoProjectStatus.VIDEO_PLANNING_IN_PROGRESS,
            VideoProjectStatus.VIDEO_PLANNING_COMPLETED,
            VideoProjectStatus.ASSET_GENERATION_IN_PROGRESS,
            VideoProjectStatus.UPSCALING_PENDING,
            VideoProjectStatus.UPSCALING_IN_PROGRESS,
            VideoProjectStatus.BURNING_SUBTITLES_PENDING,
            VideoProjectStatus.BURNING_SUBTITLES_IN_PROGRESS,
            VideoProjectStatus.COMPLETED,
            VideoProjectStatus.FAILED
          ]
        }
      },
      data: { status: VideoProjectStatus.ASSET_GENERATION_IN_PROGRESS }
    });

    // File path setup
    const projectAssetDir = path.join(config.ASSET_STORE_DIR, `project_${videoPart.projectId}`);
    const seqStr = String(videoPart.sequenceNumber).padStart(3, "0");
    const videoPath = path.join(projectAssetDir, `vid_${seqStr}_${assetForVideo.id}.mp4`);

    // Extract text prompt & duration directly from videoPartAsset.prompt
    if (!assetForVideo.prompt || !assetForVideo.prompt.trim()) {
      console.error(
        `[WorkerDaemon]: ❌ [VIDEOGEN ERROR] Asset ${assetForVideo.id} of Part ${videoPart.id} has no valid prompt. Marking as FAILED for manual review.`
      );
      await prisma.videoPartAsset.update({
        where: { id: assetForVideo.id },
        data: {
          status: PartAssetStatus.FAILED,
          retryCount: MAX_RETRIES,
        },
      });
      return true;
    }

    let targetDuration: number | undefined = undefined;
    let promptText = assetForVideo.prompt;
    if (assetForVideo.prompt.trim().startsWith("{")) {
      try {
        const parsed = JSON.parse(assetForVideo.prompt);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          if (parsed.target_duration !== undefined && parsed.target_duration !== null) {
            if (typeof parsed.target_duration === "number") {
              targetDuration = parsed.target_duration;
            } else if (typeof parsed.target_duration === "string") {
              const match = parsed.target_duration.match(/(\d+(?:\.\d+)?)/);
              if (match) {
                const parsedNum = parseFloat(match[1]);
                if (!isNaN(parsedNum)) {
                  targetDuration = parsedNum;
                }
              }
            }
          }

          const miniMaxOrder = [
            "subject_definitions",
            "summary",
            "retention_analysis",
            "detailed_description",
            "overall_soundscape",
            "non_diegetic_music",
          ];
          const miniMaxSet = new Set(miniMaxOrder);

          const keysToRemove = new Set([
            "chapter",
            "target_duration",
            "script_lines_covered",
            "handoff",
            "tts_script_lines"
          ]);

          const remainingKeys = Object.keys(parsed).filter((k) => !keysToRemove.has(k));

          if (remainingKeys.length === 1 && remainingKeys[0] === "prompt" && typeof parsed.prompt === "string") {
            promptText = parsed.prompt;
          } else {
            const hasMiniMaxKeys = remainingKeys.some((k) => miniMaxSet.has(k));
            if (hasMiniMaxKeys) {
              remainingKeys.sort((a, b) => {
                const idxA = miniMaxOrder.indexOf(a);
                const idxB = miniMaxOrder.indexOf(b);
                const posA = idxA !== -1 ? idxA : 999;
                const posB = idxB !== -1 ? idxB : 999;
                return posA - posB;
              });
            }

            const sections: string[] = [];
            for (const key of remainingKeys) {
              const value = (parsed as Record<string, unknown>)[key];
              if (value === undefined || value === null) {
                continue;
              }

              const title = hasMiniMaxKeys && (miniMaxSet.has(key) || key === "negative_prompt")
                ? `${key}:`
                : `${key.replace(/_/g, " ").toUpperCase()}:`;

              let contentStr = "";

              if (typeof value === "string") {
                contentStr = value;
              } else if (Array.isArray(value)) {
                contentStr = value
                  .map((item) => {
                    if (typeof item === "string") return item;
                    if (typeof item === "object" && item !== null) {
                      if (item.visual_description) {
                        const timeStr = item.timestamp ? `[${item.timestamp}] ` : "";
                        const tagStr = item.tag ? `${item.tag} ` : "";
                        const catStr = item.category ? `(${item.category})` : "";
                        const header = `${timeStr}${tagStr}${catStr}`.trim();
                        const desc = item.visual_description;
                        const sfx = item.sfx ? `. SFX: ${item.sfx}` : "";
                        const amb = item.ambient ? `. Ambient: ${item.ambient}` : "";
                        const mus = item.music ? `. Music: ${item.music}` : "";
                        return `${header ? header + ": " : ""}${desc}${sfx}${amb}${mus}`;
                      }
                      return JSON.stringify(item);
                    }
                    return String(item);
                  })
                  .join("\n");
              } else if (typeof value === "object") {
                contentStr = JSON.stringify(value, null, 2);
              } else {
                contentStr = String(value);
              }

              if (contentStr.trim()) {
                sections.push(`${title}\n${contentStr}`);
              }
            }

            if (sections.length > 0) {
              promptText = sections.join("\n\n");
            }
          }
        }
      } catch {
        // Fallback to raw prompt string if JSON parsing fails
      }
    }

    // Update DB status to GENERATING and save normalized text prompt
    await prisma.videoPartAsset.update({
      where: { id: assetForVideo.id },
      data: {
        status: PartAssetStatus.GENERATING,
        generationPromptText: promptText
      }
    });

    const promptPreview = promptText.length > 50 ? `${promptText.substring(0, 50)}...` : promptText;

    // Resolve reference image from persona characterSheetPath or image asset path
    let refImage: string | null = null;
    const personaCharSheet = videoPart.project.persona.characterSheetPath;
    if (personaCharSheet) {
      refImage = personaCharSheet;
    } else {
      const completedImageAsset = videoPart.assets.find(
        (a) => a.assetType === AssetType.IMAGE && a.status === PartAssetStatus.COMPLETED && a.path
      );
      if (completedImageAsset?.path) {
        refImage = completedImageAsset.path;
      }
    }

    const effectiveDuration = assetForVideo.desiredDuration ?? targetDuration;

    console.log(`[WorkerDaemon]: 🎬 [VIDEOGEN START] Requesting video generation for Asset ${assetForVideo.id} | Duration: ${effectiveDuration ?? "default"}s | Prompt: "${promptPreview}"`);

    const startTime = Date.now();
    try {
      const audioPath = assetForVideo.videoPart?.audioPath;
      await videoGenClient.generateVideo(
        promptText,
        refImage,
        videoPath,
        undefined,
        effectiveDuration,
        audioPath
      );
      const durationSec = (Date.now() - startTime) / 1000;

      await prisma.videoPartAsset.update({
        where: { id: assetForVideo.id },
        data: {
          status: PartAssetStatus.COMPLETED,
          path: videoPath,
          genSec: durationSec
        }
      });
      console.log(`[WorkerDaemon]: ✅ [VIDEOGEN COMPLETED] Video generated for Asset ${assetForVideo.id} in ${durationSec.toFixed(2)}s | Output: ${videoPath}`);
    } catch (err) {
      console.error(`[WorkerDaemon]: ❌ [VIDEOGEN ERROR] Video generation failed for Asset ${assetForVideo.id}:`, err);
      await prisma.videoPartAsset.update({
        where: { id: assetForVideo.id },
        data: {
          status: PartAssetStatus.FAILED,
          retryCount: assetForVideo.retryCount + 1
        }
      });
    }

    await this.checkProjectCompletion(videoPart.projectId);
    return true;
  }

  /**
   * PHASE 5: FlashHead Tasks Handler
   * Generates talking head video for exactly 1 VideoPartAsset (assetType: TALKING_HEAD) whose status is PENDING or retryable FAILED.
   */
  private async processNextFlashHeadTask(): Promise<boolean> {
    if (config.PAUSE_VIDEO_GENERATION) {
      return false;
    }

    const now = Date.now();
    const stuckCutoff = new Date(now - STUCK_THRESHOLD_MS);
    const failedRetryCutoff = new Date(now - FAILED_COOLDOWN_MS);

    const assetForFlashHead = await prisma.videoPartAsset.findFirst({
      where: {
        assetType: AssetType.TALKING_HEAD,
        OR: [
          { status: PartAssetStatus.PENDING },
          {
            AND: [
              { status: PartAssetStatus.FAILED },
              { retryCount: { lt: MAX_RETRIES } },
              { updatedAt: { lt: failedRetryCutoff } }
            ]
          },
          {
            AND: [
              { status: PartAssetStatus.GENERATING },
              { updatedAt: { lt: stuckCutoff } }
            ]
          }
        ]
      },
      include: {
        videoPart: {
          include: {
            project: {
              include: {
                persona: true
              }
            }
          }
        }
      },
      orderBy: { createdAt: "asc" }
    });

    if (!assetForFlashHead) return false;

    const videoPart = assetForFlashHead.videoPart;
    console.log(`[WorkerDaemon]: 🗣️ [FLASHHEAD PHASE] Processing Asset ${assetForFlashHead.id} (Part ${videoPart.id}, Seq ${videoPart.sequenceNumber}) of Project ${videoPart.projectId}`);

    try {
      await gpuCoordinator.ensurePhaseEnvironment("FLASHHEAD");
    } catch (gpuErr) {
      console.error(`[WorkerDaemon]: ❌ [GPU COORDINATOR ERROR] Failed to prepare FLASHHEAD phase environment:`, gpuErr);
      return false;
    }

    // Update parent project status
    await prisma.videoProject.updateMany({
      where: {
        id: videoPart.projectId,
        status: {
          notIn: [
            VideoProjectStatus.ASSET_GENERATION_IN_PROGRESS,
            VideoProjectStatus.UPSCALING_PENDING,
            VideoProjectStatus.UPSCALING_IN_PROGRESS,
            VideoProjectStatus.BURNING_SUBTITLES_PENDING,
            VideoProjectStatus.BURNING_SUBTITLES_IN_PROGRESS,
            VideoProjectStatus.COMPLETED,
            VideoProjectStatus.FAILED
          ]
        }
      },
      data: { status: VideoProjectStatus.ASSET_GENERATION_IN_PROGRESS }
    });

    // File path setup
    const projectAssetDir = path.join(config.ASSET_STORE_DIR, `project_${videoPart.projectId}`);
    const seqStr = String(videoPart.sequenceNumber).padStart(3, "0");
    const videoPath = path.join(projectAssetDir, `vid_${seqStr}_${assetForFlashHead.id}.mp4`);

    // Update DB status to GENERATING
    await prisma.videoPartAsset.update({
      where: { id: assetForFlashHead.id },
      data: { status: PartAssetStatus.GENERATING }
    });

    // Resolve head picture from persona headPicturePath, falling back to characterSheetPath
    const persona = videoPart.project.persona;
    const refImage = persona.headPicturePath || persona.characterSheetPath || null;
    const audioPath = videoPart.audioPath;

    console.log(`[WorkerDaemon]: 🗣️ [FLASHHEAD START] Requesting talking head video generation for Asset ${assetForFlashHead.id} | Audio: ${audioPath || "N/A"}`);

    const startTime = Date.now();
    try {
      await flashHeadClient.generateVideo(
        refImage,
        audioPath,
        videoPath
      );
      const durationSec = (Date.now() - startTime) / 1000;

      await prisma.videoPartAsset.update({
        where: { id: assetForFlashHead.id },
        data: {
          status: PartAssetStatus.COMPLETED,
          path: videoPath,
          genSec: durationSec
        }
      });
      console.log(`[WorkerDaemon]: ✅ [FLASHHEAD COMPLETED] Talking head video generated for Asset ${assetForFlashHead.id} in ${durationSec.toFixed(2)}s | Output: ${videoPath}`);
    } catch (err) {
      console.error(`[WorkerDaemon]: ❌ [FLASHHEAD ERROR] Talking head video generation failed for Asset ${assetForFlashHead.id}:`, err);
      await prisma.videoPartAsset.update({
        where: { id: assetForFlashHead.id },
        data: {
          status: PartAssetStatus.FAILED,
          retryCount: assetForFlashHead.retryCount + 1
        }
      });
    }

    await this.checkProjectCompletion(videoPart.projectId);
    return true;
  }

  private async checkProjectCompletion(projectId: number): Promise<void> {
    const project = await prisma.videoProject.findUnique({
      where: { id: projectId },
      select: { type: true }
    });
    if (!project) {
      return;
    }
    const projectType = project.type;

    const totalPartsCount = await prisma.videoPart.count({
      where: { projectId }
    });

    const completedAudioPartsCount = await prisma.videoPart.count({
      where: {
        projectId,
        audioStatus: PartAssetStatus.COMPLETED
      }
    });

    if (projectType === ProjectType.AUDIOBOOK) {
      if (totalPartsCount > 0 && totalPartsCount === completedAudioPartsCount) {
        console.log(`[WorkerDaemon]: AUDIOBOOK Project ${projectId} is complete (${completedAudioPartsCount}/${totalPartsCount} audio parts). Stitching audio and updating project status to COMPLETED.`);
        try {
          const projectAssetDir = path.resolve(path.join(config.ASSET_STORE_DIR, `project_${projectId}`));

          const stitchedAudioPath = await stitchProjectAudio(projectId, projectAssetDir);
          console.log(`[WorkerDaemon]: ✅ Successfully stitched audio for AUDIOBOOK project ${projectId} at ${stitchedAudioPath}`);

          const audioAggregation = await prisma.videoPart.aggregate({
            where: { projectId },
            _sum: { audioGenSec: true }
          });

          const totalAudioGenSec = audioAggregation?._sum?.audioGenSec ?? 0;

          await prisma.videoProject.update({
            where: { id: projectId },
            data: {
              status: VideoProjectStatus.COMPLETED,
              exportDirectory: projectAssetDir,
              totalAudioGenSec,
              totalVideoGenSec: 0
            }
          });
        } catch (err) {
          console.error(`[WorkerDaemon]: Failed to stitch audio or update project status for AUDIOBOOK ${projectId}:`, err);
          await prisma.videoProject.update({
            where: { id: projectId },
            data: { status: VideoProjectStatus.FAILED }
          }).catch(dbErr => console.error("Failed to set project status to FAILED:", dbErr));
        }
      }
      return;
    }

    const totalAssetsCount = await prisma.videoPartAsset.count({
      where: {
        videoPart: { projectId }
      }
    });

    const completedAssetsCount = await prisma.videoPartAsset.count({
      where: {
        videoPart: { projectId },
        status: PartAssetStatus.COMPLETED
      }
    });

    if (
      totalPartsCount > 0 &&
      totalPartsCount === completedAudioPartsCount &&
      totalAssetsCount > 0 &&
      totalAssetsCount === completedAssetsCount
    ) {
      console.log(`[WorkerDaemon]: Project ${projectId} is complete (${completedAudioPartsCount}/${totalPartsCount} audio parts, ${completedAssetsCount}/${totalAssetsCount} assets). Stitching video and updating project status to COMPLETED.`);
      try {
        const projectAssetDir = path.resolve(path.join(config.ASSET_STORE_DIR, `project_${projectId}`));

        // Stitch all audio and video assets together into 1 video (stitched_video.mp4)
        const stitchedVideoPath = await stitchProjectVideo(projectId, projectAssetDir);
        console.log(`[WorkerDaemon]: ✅ Successfully stitched video for project ${projectId} at ${stitchedVideoPath}`);

        const audioAggregation = await prisma.videoPart.aggregate({
          where: { projectId },
          _sum: { audioGenSec: true }
        });

        const assetAggregation = await prisma.videoPartAsset.aggregate({
          where: { projectId },
          _sum: { genSec: true }
        });

        const totalAudioGenSec = audioAggregation?._sum?.audioGenSec ?? 0;
        const totalVideoGenSec = assetAggregation?._sum?.genSec ?? 0;

        await prisma.videoProject.update({
          where: { id: projectId },
          data: {
            status: VideoProjectStatus.UPSCALING_PENDING,
            exportDirectory: projectAssetDir,
            totalAudioGenSec,
            totalVideoGenSec
          }
        });
        console.log(`[WorkerDaemon]: 🎬 Project ${projectId} stitched successfully. Status transitioned to UPSCALING_PENDING.`);
      } catch (err) {
        console.error(`[WorkerDaemon]: Failed to stitch video or update project status for ${projectId}:`, err);
        // Set project to FAILED status
        await prisma.videoProject.update({
          where: { id: projectId },
          data: { status: VideoProjectStatus.FAILED }
        }).catch(dbErr => console.error("Failed to set project status to FAILED:", dbErr));
      }
    }
  }

  /**
   * PHASE 6: Upscaling Tasks Handler
   * Selects projects in UPSCALING_PENDING status, invokes 2x AI super-resolution + inline 1.5x Lanczos 1440p upscaler,
   * and transitions status to COMPLETED.
   */
  private async processNextUpscalingTask(): Promise<boolean> {
    if (config.PAUSE_VIDEO_GENERATION) {
      return false;
    }

    const pendingProject = await prisma.videoProject.findFirst({
      where: { status: VideoProjectStatus.UPSCALING_PENDING },
      orderBy: { createdAt: "asc" }
    });

    if (!pendingProject) {
      return false;
    }

    console.log(`[WorkerDaemon]: 🚀 [UPSCALING PHASE] Starting 1440p upscaling for Project ${pendingProject.id}`);

    // Transition status to UPSCALING_IN_PROGRESS
    await prisma.videoProject.update({
      where: { id: pendingProject.id },
      data: { status: VideoProjectStatus.UPSCALING_IN_PROGRESS }
    });

    try {
      // 1. Prepare GPU environment for upscaling (frees VRAM from LLM/TTS/FlashHead, ensures ComfyUI container is running)
      await gpuCoordinator.ensurePhaseEnvironment("UPSCALING");

      const projectAssetDir = pendingProject.exportDirectory || path.resolve(path.join(config.ASSET_STORE_DIR, `project_${pendingProject.id}`));

      const upscaleStart = Date.now();
      const upscaledPath = await upscaleProjectVideo(pendingProject.id, projectAssetDir);
      const upscaleGenSec = Number(((Date.now() - upscaleStart) / 1000).toFixed(2));
      console.log(`[WorkerDaemon]: ✅ [UPSCALING PHASE] Successfully upscaled Project ${pendingProject.id} to 1440p at ${upscaledPath} (${upscaleGenSec}s)`);

      // Update status to BURNING_SUBTITLES_PENDING and store upscaleGenSec
      await prisma.videoProject.update({
        where: { id: pendingProject.id },
        data: {
          status: VideoProjectStatus.BURNING_SUBTITLES_PENDING,
          upscaleGenSec
        }
      });
      console.log(`[WorkerDaemon]: 📝 Project ${pendingProject.id} upscaled. Status transitioned to BURNING_SUBTITLES_PENDING.`);
      return true;
    } catch (err) {
      console.error(`[WorkerDaemon]: ❌ [UPSCALING ERROR] Failed to upscale Project ${pendingProject.id}:`, err);
      await prisma.videoProject.update({
        where: { id: pendingProject.id },
        data: { status: VideoProjectStatus.FAILED }
      }).catch(dbErr => console.error("Failed to set project status to FAILED:", dbErr));
      return true;
    }
  }

  /**
   * PHASE 7: Subtitle Burning Tasks Handler
   * Selects projects in BURNING_SUBTITLES_PENDING status, burns subtitles onto 1440p video
   * without per-word highlight using the youtube-box style preset, and transitions status to COMPLETED.
   */
  private async processNextBurningSubtitlesTask(): Promise<boolean> {
    if (config.PAUSE_VIDEO_GENERATION) {
      return false;
    }

    const pendingProject = await prisma.videoProject.findFirst({
      where: { status: VideoProjectStatus.BURNING_SUBTITLES_PENDING },
      orderBy: { createdAt: "asc" }
    });

    if (!pendingProject) {
      return false;
    }

    console.log(`[WorkerDaemon]: 🚀 [SUBTITLES PHASE] Starting subtitle burning for Project ${pendingProject.id}`);

    // Transition status to BURNING_SUBTITLES_IN_PROGRESS
    await prisma.videoProject.update({
      where: { id: pendingProject.id },
      data: { status: VideoProjectStatus.BURNING_SUBTITLES_IN_PROGRESS }
    });

    try {
      // 1. Prepare GPU environment for subtitles burning (stops heavy containers, unloads models)
      await gpuCoordinator.ensurePhaseEnvironment("BURNING_SUBTITLES");

      const projectAssetDir = pendingProject.exportDirectory || path.resolve(path.join(config.ASSET_STORE_DIR, `project_${pendingProject.id}`));

      // 2. Identify 1440p master video or fallback to stitched_video.mp4
      const inputVideo1440p = path.join(projectAssetDir, "stitched_video_1440p.mp4");
      const defaultVideo = path.join(projectAssetDir, "stitched_video.mp4");
      const videoPath = fs.existsSync(inputVideo1440p)
        ? inputVideo1440p
        : fs.existsSync(defaultVideo)
        ? defaultVideo
        : inputVideo1440p;

      if (!fs.existsSync(videoPath) && process.env.MOCK_AI !== "true" && config.NODE_ENV !== "test") {
        throw new Error(`Cannot burn subtitles: Source video not found in ${projectAssetDir} (checked stitched_video_1440p.mp4, stitched_video.mp4)`);
      }

      const subtitlesStart = Date.now();
      const burnResult = await burnSubtitlesToVideo({
        videoPath,
        highlightWords: false,
        style: "youtube-box",
      });
      const subtitlesGenSec = Number(((Date.now() - subtitlesStart) / 1000).toFixed(2));
      console.log(`[WorkerDaemon]: ✅ [SUBTITLES PHASE] Successfully burned subtitles for Project ${pendingProject.id} at ${burnResult.outputVideoPath} (${subtitlesGenSec}s)`);

      // 3. Establish master alias copy (stitched_video_subtitled.mp4)
      const subtitledCopyPath = path.join(projectAssetDir, "stitched_video_subtitled.mp4");
      if (burnResult.outputVideoPath !== subtitledCopyPath && fs.existsSync(burnResult.outputVideoPath)) {
        try {
          fs.copyFileSync(burnResult.outputVideoPath, subtitledCopyPath);
          console.log(`[WorkerDaemon]: ✅ Copied subtitled video to master alias: ${subtitledCopyPath}`);
        } catch (copyErr) {
          console.warn("[WorkerDaemon]: Warning: Failed to copy subtitled master alias:", copyErr);
        }
      }

      // 4. Update status to COMPLETED and store subtitlesGenSec
      await prisma.videoProject.update({
        where: { id: pendingProject.id },
        data: {
          status: VideoProjectStatus.COMPLETED,
          subtitlesGenSec
        }
      });
      return true;
    } catch (err) {
      console.error(`[WorkerDaemon]: ❌ [SUBTITLES ERROR] Failed to burn subtitles for Project ${pendingProject.id}:`, err);
      await prisma.videoProject.update({
        where: { id: pendingProject.id },
        data: { status: VideoProjectStatus.FAILED }
      }).catch(dbErr => console.error("Failed to set project status to FAILED:", dbErr));
      return true;
    }
  }
}

export const workerDaemon = new WorkerDaemon();

