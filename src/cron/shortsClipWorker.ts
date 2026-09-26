import { prisma } from "../config/db";
import { shortsService } from "../services/shorts.service";
import { ShortsClipStatus } from "@prisma/client";

const STUCK_THRESHOLD_MS = 10 * 60 * 1000; // 10 minutes threshold for stuck clips
const FAILED_COOLDOWN_MS = 2 * 60 * 1000;  // 2 minutes backoff delay before retrying failed clips
const MAX_RETRIES = 3;

export class ShortsClipWorker {
  private isRunning: boolean = false;
  private isProcessing: boolean = false;
  private timer: NodeJS.Timeout | null = null;
  private intervalMs: number = 3000; // Poll every 3 seconds

  /**
   * Starts the background shorts clip processing loop.
   */
  start(): void {
    if (this.isRunning) {
      console.log("[ShortsClipWorker]: Worker is already running.");
      return;
    }

    this.isRunning = true;
    console.log(`[ShortsClipWorker]: Starting background shorts clip worker loop with interval ${this.intervalMs / 1000}s`);

    this.processTick()
      .then((didWork) => {
        this.scheduleNext(didWork);
      })
      .catch((err) => {
        console.error("[ShortsClipWorker Tick Error]:", err);
        this.scheduleNext(false);
      });
  }

  /**
   * Stops the background worker loop gracefully.
   */
  stop(): void {
    this.isRunning = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    console.log("[ShortsClipWorker]: Background loop stopped.");
  }

  /**
   * Returns whether the shorts clip worker loop is active.
   */
  getIsRunning(): boolean {
    return this.isRunning;
  }

  /**
   * Returns whether a shorts clip tick is currently executing.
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
        console.error("[ShortsClipWorker Tick Error]:", err);
        this.scheduleNext(false);
      }
    }, delay);
  }

  /**
   * Core processing loop iteration for ShortsClips:
   * 1. Auto-recovers stuck clips.
   * 2. Finds the next pending or retryable failed ShortsClip.
   * 3. Carves segments (9:16 center crop), stitches them, and burns vertical subtitles.
   */
  async processTick(): Promise<boolean> {
    if (this.isProcessing) {
      return false;
    }

    this.isProcessing = true;
    try {
      const now = Date.now();
      const stuckCutoff = new Date(now - STUCK_THRESHOLD_MS);
      const failedRetryCutoff = new Date(now - FAILED_COOLDOWN_MS);

      // 1. Recover stuck clips
      const stuckClip = await prisma.shortsClip.findFirst({
        where: {
          status: {
            in: [ShortsClipStatus.CARVING_IN_PROGRESS, ShortsClipStatus.BURNING_SUBTITLES_IN_PROGRESS],
          },
          updatedAt: { lt: stuckCutoff },
        },
      });

      if (stuckClip) {
        console.warn(`[ShortsClipWorker]: ⚠️ Auto-recovering stuck ShortsClip ${stuckClip.id} (status: ${stuckClip.status}). Resetting to PENDING.`);
        await prisma.shortsClip.update({
          where: { id: stuckClip.id },
          data: {
            status: ShortsClipStatus.PENDING,
            retryCount: stuckClip.retryCount + 1,
          },
        });
      }

      // 2. Select next pending or retryable failed clip
      const pendingClip = await prisma.shortsClip.findFirst({
        where: {
          OR: [
            { status: ShortsClipStatus.PENDING },
            {
              AND: [
                { status: ShortsClipStatus.FAILED },
                { retryCount: { lt: MAX_RETRIES } },
                { updatedAt: { lt: failedRetryCutoff } },
              ],
            },
          ],
        },
        orderBy: { createdAt: "asc" },
      });

      if (!pendingClip) {
        return false;
      }

      console.log(`[ShortsClipWorker]: 🎬 Processing ShortsClip ${pendingClip.id} for ShortsProject ${pendingClip.shortsProjectId} ("${pendingClip.title}")...`);
      try {
        await shortsService.carveAndStitchClip(pendingClip.id);
        console.log(`[ShortsClipWorker]: ✅ Finished processing ShortsClip ${pendingClip.id}.`);
      } catch (err) {
        console.error(`[ShortsClipWorker]: ❌ Failed to carve/stitch ShortsClip ${pendingClip.id}:`, err);
      }

      return true;
    } finally {
      this.isProcessing = false;
    }
  }
}

export const shortsClipWorker = new ShortsClipWorker();
