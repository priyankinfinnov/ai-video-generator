import { prisma } from "../config/db";
import { config } from "../config/env";
import { automationService } from "../services/automation.service";

export class AutomationWorker {
  private isRunning: boolean = false;
  private isProcessing: boolean = false;
  private timer: NodeJS.Timeout | null = null;
  private intervalMs: number = config.AUTOMATION_POLL_INTERVAL_MS || 300000; // 5 minutes default

  /**
   * Starts the 5-minute background automation worker loop.
   */
  start(): void {
    if (this.isRunning) {
      console.log("[AutomationWorker]: Worker is already running.");
      return;
    }

    if (!config.ENABLE_AUTOMATION_WORKER) {
      console.log("[AutomationWorker]: Automation worker disabled by configuration.");
      return;
    }

    this.isRunning = true;
    console.log(
      `[AutomationWorker]: 🤖 Starting background automation worker loop with interval ${this.intervalMs / 1000}s (5 mins)`
    );

    // Initial check shortly after startup (10 seconds)
    setTimeout(() => {
      this.processTick()
        .then(() => this.scheduleNext())
        .catch((err) => {
          console.error("[AutomationWorker Initial Tick Error]:", err);
          this.scheduleNext();
        });
    }, 10000);
  }

  /**
   * Stops the worker loop gracefully.
   */
  stop(): void {
    this.isRunning = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    console.log("[AutomationWorker]: Background loop stopped.");
  }

  getIsRunning(): boolean {
    return this.isRunning;
  }

  getIsProcessing(): boolean {
    return this.isProcessing;
  }

  private scheduleNext(): void {
    if (!this.isRunning) return;
    this.timer = setTimeout(async () => {
      try {
        await this.processTick();
      } catch (err) {
        console.error("[AutomationWorker Tick Error]:", err);
      } finally {
        this.scheduleNext();
      }
    }, this.intervalMs);
  }

  /**
   * Main tick executed every 5 minutes:
   * 1. Fetches all active automations
   * 2. Evaluates cooldown, randomized time window, and executes uploads
   */
  async processTick(): Promise<void> {
    if (this.isProcessing) {
      return;
    }

    this.isProcessing = true;
    try {
      const activeAutomations = await prisma.automation.findMany({
        where: { isEnabled: true },
        select: { id: true, personaId: true, platform: true, targetType: true },
      });

      if (activeAutomations.length === 0) {
        return;
      }

      console.log(`[AutomationWorker]: 🔄 Checking ${activeAutomations.length} active automations...`);

      for (const auto of activeAutomations) {
        try {
          await automationService.executeAutomation(auto.id);
        } catch (err) {
          console.error(`[AutomationWorker]: Error executing automation #${auto.id}:`, err);
        }
      }
    } catch (err) {
      console.error("[AutomationWorker.processTick Fatal Error]:", err);
    } finally {
      this.isProcessing = false;
    }
  }
}

export const automationWorker = new AutomationWorker();
