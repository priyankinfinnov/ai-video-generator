import { prisma } from "../config/db";
import {
  Automation,
  AutomationRun,
  AutomationRunStatus,
  SocialPlatform,
  AutomationTarget,
  UploadType,
  ScheduleFrequency,
  UploadStatus,
  VideoProjectStatus,
  ShortsClipStatus,
  Prisma,
} from "@prisma/client";
import { youtubeUploadService } from "./youtubeUpload.service";
import { instagramPublishService } from "./instagramPublish.service";
import { PaginationParams, PaginatedResponse, formatPaginatedResponse } from "../utils/pagination";

export interface CreateAutomationInput {
  name?: string | null;
  teamId: number;
  personaId: number;
  platform: SocialPlatform;
  targetType: AutomationTarget;
  uploadType?: UploadType;
  frequency?: ScheduleFrequency;
  timeRangeStart?: string | null;
  timeRangeEnd?: string | null;
  cooldownHours?: number;
  postsPerPeriod?: number | null;
  intervalHours?: number | null;
  daysOfWeek?: number[];
  isEnabled?: boolean;
  customConfig?: Record<string, unknown> | null;
}

export interface UpdateAutomationInput {
  name?: string | null;
  platform?: SocialPlatform;
  targetType?: AutomationTarget;
  uploadType?: UploadType;
  frequency?: ScheduleFrequency;
  timeRangeStart?: string | null;
  timeRangeEnd?: string | null;
  cooldownHours?: number;
  postsPerPeriod?: number | null;
  intervalHours?: number | null;
  daysOfWeek?: number[];
  isEnabled?: boolean;
  customConfig?: Record<string, unknown> | null;
}

export interface AutomationRunFilter {
  automationId?: number;
  personaId?: number;
  platform?: SocialPlatform;
  targetType?: AutomationTarget;
  status?: AutomationRunStatus | "SKIPPED";
  sortBy?: "startedAt" | "completedAt" | "createdAt";
  sortOrder?: "asc" | "desc";
}

export class AutomationService {
  /**
   * Lists automation runs with filtering, sorting, and pagination.
   */
  async listAutomationRuns(
    teamId: number,
    filter?: AutomationRunFilter,
    pagination?: PaginationParams
  ): Promise<AutomationRun[] | PaginatedResponse<AutomationRun>> {
    const where: Prisma.AutomationRunWhereInput = { teamId };

    if (filter?.automationId !== undefined) {
      where.automationId = filter.automationId;
    }
    if (filter?.personaId !== undefined) {
      where.personaId = filter.personaId;
    }
    if (filter?.platform !== undefined) {
      where.platform = filter.platform;
    }
    if (filter?.targetType !== undefined) {
      where.targetType = filter.targetType;
    }
    if (filter?.status !== undefined) {
      if (filter.status === "SKIPPED") {
        where.status = {
          in: [
            AutomationRunStatus.SKIPPED_NO_ASSETS,
            AutomationRunStatus.SKIPPED_COOLDOWN,
            AutomationRunStatus.SKIPPED_QUOTA,
          ],
        };
      } else {
        where.status = filter.status;
      }
    }

    const sortBy = filter?.sortBy || "startedAt";
    const sortOrder = filter?.sortOrder || "desc";
    const orderBy: Prisma.AutomationRunOrderByWithRelationInput = { [sortBy]: sortOrder };

    const include = {
      persona: { select: { id: true, name: true } },
      automation: { select: { id: true, name: true } },
      videoProject: { select: { id: true, type: true } },
      shortsClip: { select: { id: true, title: true, shortsProjectId: true } },
    };

    if (!pagination) {
      return await prisma.automationRun.findMany({
        where,
        orderBy,
        include,
      });
    }

    const [totalCount, items] = await Promise.all([
      prisma.automationRun.count({ where }),
      prisma.automationRun.findMany({
        where,
        skip: pagination.skip,
        take: pagination.take,
        orderBy,
        include,
      }),
    ]);

    return formatPaginatedResponse(items, totalCount, pagination);
  }

  /**
   * Helper to parse time window and compute cycle boundaries, supporting overnight ranges (e.g. 14:15 to 04:00).
   */
  getWindowInfo(
    timeRangeStart: string,
    timeRangeEnd: string,
    referenceDate: Date = new Date()
  ): {
    isOvernight: boolean;
    cycleStart: Date;
    cycleEnd: Date;
    windowDurationMs: number;
  } {
    const [startH, startM] = timeRangeStart.split(":").map((v) => parseInt(v, 10) || 0);
    const [endH, endM] = timeRangeEnd.split(":").map((v) => parseInt(v, 10) || 0);

    const startMinutes = startH * 60 + startM;
    const endMinutes = endH * 60 + endM;

    const isOvernight = startMinutes > endMinutes;

    const windowDurationMs = isOvernight
      ? (24 * 60 - startMinutes + endMinutes) * 60 * 1000
      : (endMinutes - startMinutes) * 60 * 1000;

    const refMinutes = referenceDate.getHours() * 60 + referenceDate.getMinutes();

    let cycleStart: Date;
    let cycleEnd: Date;

    if (!isOvernight) {
      cycleStart = new Date(referenceDate);
      cycleStart.setHours(startH, startM, 0, 0);

      cycleEnd = new Date(referenceDate);
      cycleEnd.setHours(endH, endM, 0, 0);

      // If referenceDate is past today's cycleEnd, cycle is tomorrow
      if (referenceDate.getTime() >= cycleEnd.getTime()) {
        cycleStart.setDate(cycleStart.getDate() + 1);
        cycleEnd.setDate(cycleEnd.getDate() + 1);
      }
    } else {
      // Overnight window (e.g. 14:15 to 04:00)
      if (refMinutes >= startMinutes) {
        // Evening portion: started today at startH:startM, ends tomorrow at endH:endM
        cycleStart = new Date(referenceDate);
        cycleStart.setHours(startH, startM, 0, 0);

        cycleEnd = new Date(referenceDate);
        cycleEnd.setDate(cycleEnd.getDate() + 1);
        cycleEnd.setHours(endH, endM, 0, 0);
      } else if (refMinutes < endMinutes) {
        // Morning portion: started yesterday at startH:startM, ends today at endH:endM
        cycleStart = new Date(referenceDate);
        cycleStart.setDate(cycleStart.getDate() - 1);
        cycleStart.setHours(startH, startM, 0, 0);

        cycleEnd = new Date(referenceDate);
        cycleEnd.setHours(endH, endM, 0, 0);
      } else {
        // Dormant hours (e.g. 04:00 to 14:15): upcoming cycle starts today at startH:startM
        cycleStart = new Date(referenceDate);
        cycleStart.setHours(startH, startM, 0, 0);

        cycleEnd = new Date(referenceDate);
        cycleEnd.setDate(cycleEnd.getDate() + 1);
        cycleEnd.setHours(endH, endM, 0, 0);
      }
    }

    return { isOvernight, cycleStart, cycleEnd, windowDurationMs };
  }

  /**
   * Generates a randomized Date within the HH:mm time window.
   * If postsPerPeriod is provided, targets the first eligible partitioned slot.
   */
  computeRandomScheduledTime(
    timeRangeStart?: string | null,
    timeRangeEnd?: string | null,
    targetDate: Date = new Date(),
    postsPerPeriod: number = 1
  ): Date {
    const scheduled = new Date(targetDate);

    if (!timeRangeStart || !timeRangeEnd) {
      // Default to targetDate if no window specified
      return scheduled;
    }

    const { cycleStart, windowDurationMs } = this.getWindowInfo(
      timeRangeStart,
      timeRangeEnd,
      targetDate
    );

    const numSlots = Math.max(1, postsPerPeriod || 1);
    const slotDurationMs = windowDurationMs / numSlots;

    // If targetDate is before cycleStart, schedule in Slot 0
    if (targetDate.getTime() < cycleStart.getTime()) {
      const slot0Start = cycleStart.getTime();
      const slot0End = slot0Start + slotDurationMs;
      const randomMs = slot0Start + Math.random() * (slot0End - slot0Start);
      return new Date(randomMs);
    }

    // TargetDate is within cycle. Find first slot where slotEnd > targetDate
    for (let i = 0; i < numSlots; i++) {
      const slotStart = cycleStart.getTime() + i * slotDurationMs;
      const slotEnd = slotStart + slotDurationMs;

      if (targetDate.getTime() < slotEnd) {
        const effectiveStart = Math.max(slotStart, targetDate.getTime());
        const randomMs = effectiveStart + Math.random() * (slotEnd - effectiveStart);
        return new Date(randomMs);
      }
    }

    // All slots in this cycle have passed -> advance to Slot 0 of next cycle (+24h)
    const nextCycleStart = new Date(cycleStart.getTime() + 24 * 3600 * 1000);
    const nextSlot0End = nextCycleStart.getTime() + slotDurationMs;
    const randomMs = nextCycleStart.getTime() + Math.random() * (nextSlot0End - nextCycleStart.getTime());
    return new Date(randomMs);
  }

  /**
   * Computes the next randomized schedule date taking into account frequency, time window,
   * cooldown hours, and partitioned daily slots.
   */
  computeNextSchedule(automation: Automation, baseDate: Date = new Date()): Date {
    const { timeRangeStart, timeRangeEnd, cooldownHours, frequency, postsPerPeriod } = automation;
    const cooldownMs = (cooldownHours || 0) * 3600 * 1000;

    // Earliest time allowed based on cooldown from baseDate
    const earliestTime = new Date(baseDate.getTime() + (cooldownHours ? cooldownMs : 0));

    if (!timeRangeStart || !timeRangeEnd) {
      if (
        frequency === ScheduleFrequency.MULTIPLE_TIMES_DAILY &&
        postsPerPeriod &&
        postsPerPeriod > 1
      ) {
        const slotDurationMs = (24 * 3600 * 1000) / postsPerPeriod;
        const randomSlack = Math.max(0, slotDurationMs - cooldownMs);
        const randomMs = earliestTime.getTime() + Math.random() * randomSlack;
        return new Date(randomMs);
      }
      return earliestTime;
    }

    const { cycleStart, cycleEnd, windowDurationMs } = this.getWindowInfo(
      timeRangeStart,
      timeRangeEnd,
      earliestTime
    );

    // If MULTIPLE_TIMES_DAILY, partition window into postsPerPeriod slots
    if (frequency === ScheduleFrequency.MULTIPLE_TIMES_DAILY) {
      const numSlots = Math.max(1, postsPerPeriod || 1);
      const slotDurationMs = windowDurationMs / numSlots;

      // Check slots in current cycle
      for (let i = 0; i < numSlots; i++) {
        const slotStart = cycleStart.getTime() + i * slotDurationMs;
        const slotEnd = slotStart + slotDurationMs;

        // Slot is eligible if earliestTime < slotEnd with at least 1 minute of headroom
        if (earliestTime.getTime() < slotEnd - 60000) {
          const effectiveStart = Math.max(slotStart, earliestTime.getTime());
          const randomMs = effectiveStart + Math.random() * (slotEnd - effectiveStart);
          return new Date(randomMs);
        }
      }

      // If all slots in current cycle are exhausted or cannot fit cooldown,
      // advance to Slot 0 of next cycle (+24h)
      const nextCycleStart = new Date(cycleStart.getTime() + 24 * 3600 * 1000);
      const nextSlot0End = nextCycleStart.getTime() + slotDurationMs;
      const effectiveStart = Math.max(nextCycleStart.getTime(), earliestTime.getTime());
      const effectiveEnd = Math.max(effectiveStart + 60000, nextSlot0End);
      const randomMs = effectiveStart + Math.random() * (effectiveEnd - effectiveStart);
      return new Date(randomMs);
    }

    // Default / Single Daily / Weekly: schedule in next available cycle window
    if (earliestTime.getTime() < cycleEnd.getTime() - 60000) {
      const effectiveStart = Math.max(cycleStart.getTime(), earliestTime.getTime());
      const randomMs = effectiveStart + Math.random() * (cycleEnd.getTime() - effectiveStart);
      return new Date(randomMs);
    }

    // Past cycleEnd -> advance to tomorrow's window (+24h)
    const nextCycleStart = new Date(cycleStart.getTime() + 24 * 3600 * 1000);
    const nextCycleEnd = new Date(cycleEnd.getTime() + 24 * 3600 * 1000);
    const effectiveStart = Math.max(nextCycleStart.getTime(), earliestTime.getTime());
    const randomMs = effectiveStart + Math.random() * (nextCycleEnd.getTime() - effectiveStart);
    return new Date(randomMs);
  }

  /**
   * Verifies database to ensure maximum post quota per period (daily/weekly) is not exceeded.
   */
  async checkQuota(
    automation: Automation
  ): Promise<{ canPost: boolean; count: number; limit: number }> {
    if (
      automation.frequency !== ScheduleFrequency.MULTIPLE_TIMES_DAILY &&
      automation.frequency !== ScheduleFrequency.MULTIPLE_TIMES_WEEKLY
    ) {
      return { canPost: true, count: 0, limit: 0 };
    }

    const limit = automation.postsPerPeriod && automation.postsPerPeriod > 0 ? automation.postsPerPeriod : 1;
    const isDaily = automation.frequency === ScheduleFrequency.MULTIPLE_TIMES_DAILY;

    let sinceDate: Date;

    if (isDaily) {
      if (automation.timeRangeStart && automation.timeRangeEnd) {
        const windowInfo = this.getWindowInfo(automation.timeRangeStart, automation.timeRangeEnd, new Date());
        if (Date.now() >= windowInfo.cycleStart.getTime()) {
          // Inside current cycle: count posts since cycleStart
          sinceDate = windowInfo.cycleStart;
        } else {
          // In dormant period before upcoming cycle: previous cycle started 24h prior
          sinceDate = new Date(windowInfo.cycleStart.getTime() - 24 * 3600 * 1000);
        }
      } else {
        // Without window: count since start of today (00:00:00 local)
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);
        sinceDate = todayStart;
      }
    } else {
      // Weekly: last 7 days
      sinceDate = new Date(Date.now() - 7 * 24 * 3600 * 1000);
    }

    let count = 0;

    if (automation.targetType === AutomationTarget.LONG_FORM_VIDEO && automation.platform === SocialPlatform.YOUTUBE) {
      count = await prisma.videoProject.count({
        where: {
          personaId: automation.personaId,
          teamId: automation.teamId,
          youtubeStatus: { in: [UploadStatus.DRAFT_UPLOADED, UploadStatus.PUBLISHED] },
          youtubeUploadedAt: { gte: sinceDate },
        },
      });
    } else if (automation.targetType === AutomationTarget.SHORTS_CLIP && automation.platform === SocialPlatform.YOUTUBE) {
      count = await prisma.shortsClip.count({
        where: {
          teamId: automation.teamId,
          shortsProject: { videoProject: { personaId: automation.personaId } },
          youtubeStatus: { in: [UploadStatus.PUBLISHED, UploadStatus.DRAFT_UPLOADED] },
          youtubeUploadedAt: { gte: sinceDate },
        },
      });
    } else if (automation.targetType === AutomationTarget.SHORTS_CLIP && automation.platform === SocialPlatform.INSTAGRAM) {
      count = await prisma.shortsClip.count({
        where: {
          teamId: automation.teamId,
          shortsProject: { videoProject: { personaId: automation.personaId } },
          instagramStatus: UploadStatus.PUBLISHED,
          instagramUploadedAt: { gte: sinceDate },
        },
      });
    }

    return {
      canPost: count < limit,
      count,
      limit,
    };
  }

  /**
   * Verifies database for the most recent post time for this persona, platform, and format.
   * Guarantees that automation will not post until cooldownHours have passed.
   */
  async checkCooldown(
    automation: Automation
  ): Promise<{ canPost: boolean; hoursRemaining: number; lastPostAt: Date | null }> {
    const cooldownHours = automation.cooldownHours || 0;
    if (cooldownHours <= 0) {
      return { canPost: true, hoursRemaining: 0, lastPostAt: null };
    }

    let lastPostAt: Date | null = null;

    if (automation.targetType === AutomationTarget.LONG_FORM_VIDEO && automation.platform === SocialPlatform.YOUTUBE) {
      const latestProject = await prisma.videoProject.findFirst({
        where: {
          personaId: automation.personaId,
          teamId: automation.teamId,
          youtubeStatus: { in: [UploadStatus.DRAFT_UPLOADED, UploadStatus.PUBLISHED] },
          youtubeUploadedAt: { not: null },
        },
        orderBy: { youtubeUploadedAt: "desc" },
        select: { youtubeUploadedAt: true },
      });
      lastPostAt = latestProject?.youtubeUploadedAt || null;
    } else if (automation.targetType === AutomationTarget.SHORTS_CLIP && automation.platform === SocialPlatform.YOUTUBE) {
      const latestClip = await prisma.shortsClip.findFirst({
        where: {
          teamId: automation.teamId,
          shortsProject: { videoProject: { personaId: automation.personaId } },
          youtubeStatus: { in: [UploadStatus.PUBLISHED, UploadStatus.DRAFT_UPLOADED] },
          youtubeUploadedAt: { not: null },
        },
        orderBy: { youtubeUploadedAt: "desc" },
        select: { youtubeUploadedAt: true },
      });
      lastPostAt = latestClip?.youtubeUploadedAt || null;
    } else if (automation.targetType === AutomationTarget.SHORTS_CLIP && automation.platform === SocialPlatform.INSTAGRAM) {
      const latestClip = await prisma.shortsClip.findFirst({
        where: {
          teamId: automation.teamId,
          shortsProject: { videoProject: { personaId: automation.personaId } },
          instagramStatus: UploadStatus.PUBLISHED,
          instagramUploadedAt: { not: null },
        },
        orderBy: { instagramUploadedAt: "desc" },
        select: { instagramUploadedAt: true },
      });
      lastPostAt = latestClip?.instagramUploadedAt || null;
    }

    if (!lastPostAt) {
      // No past posts in database yet -> eligible to post
      return { canPost: true, hoursRemaining: 0, lastPostAt: null };
    }

    const elapsedMs = Date.now() - lastPostAt.getTime();
    const elapsedHours = elapsedMs / (1000 * 60 * 60);

    if (elapsedHours < cooldownHours) {
      const hoursRemaining = parseFloat((cooldownHours - elapsedHours).toFixed(2));
      return { canPost: false, hoursRemaining, lastPostAt };
    }

    return { canPost: true, hoursRemaining: 0, lastPostAt };
  }

  /**
   * Creates a new automation rule with randomized initial schedule.
   */
  async createAutomation(input: CreateAutomationInput): Promise<Automation> {
    const persona = await prisma.persona.findFirst({
      where: { id: input.personaId, teamId: input.teamId },
    });
    if (!persona) {
      throw new Error(`Persona #${input.personaId} not found in team #${input.teamId}`);
    }

    const scheduledPostAt = this.computeRandomScheduledTime(
      input.timeRangeStart,
      input.timeRangeEnd,
      new Date(),
      input.postsPerPeriod ?? 1
    );

    return await prisma.automation.create({
      data: {
        name: input.name ?? null,
        teamId: input.teamId,
        personaId: input.personaId,
        platform: input.platform,
        targetType: input.targetType,
        uploadType: input.uploadType ?? UploadType.DRAFT,
        frequency: input.frequency ?? ScheduleFrequency.DAILY,
        timeRangeStart: input.timeRangeStart ?? null,
        timeRangeEnd: input.timeRangeEnd ?? null,
        scheduledPostAt,
        cooldownHours: input.cooldownHours ?? 24,
        postsPerPeriod: input.postsPerPeriod ?? 1,
        intervalHours: input.intervalHours ?? null,
        daysOfWeek: input.daysOfWeek ?? [],
        isEnabled: input.isEnabled ?? true,
        customConfig: input.customConfig ? (input.customConfig as object) : undefined,
      },
    });
  }

  /**
   * Lists automations with filters and pagination.
   */
  async listAutomations(
    teamId: number,
    filter?: {
      personaId?: number;
      platform?: SocialPlatform;
      targetType?: AutomationTarget;
      isEnabled?: boolean;
    },
    pagination?: PaginationParams
  ): Promise<Automation[] | PaginatedResponse<Automation>> {
    const where: Prisma.AutomationWhereInput = { teamId };

    if (filter?.personaId !== undefined) {
      where.personaId = filter.personaId;
    }
    if (filter?.platform !== undefined) {
      where.platform = filter.platform;
    }
    if (filter?.targetType !== undefined) {
      where.targetType = filter.targetType;
    }
    if (filter?.isEnabled !== undefined) {
      where.isEnabled = filter.isEnabled;
    }

    if (!pagination) {
      return await prisma.automation.findMany({
        where,
        orderBy: { createdAt: "desc" },
        include: { persona: { select: { id: true, name: true } } },
      });
    }

    const [totalCount, items] = await Promise.all([
      prisma.automation.count({ where }),
      prisma.automation.findMany({
        where,
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { createdAt: "desc" },
        include: { persona: { select: { id: true, name: true } } },
      }),
    ]);

    return formatPaginatedResponse(items, totalCount, pagination);
  }

  /**
   * Retrieves single automation by ID.
   */
  async getAutomationById(id: number, teamId: number): Promise<Automation | null> {
    return await prisma.automation.findFirst({
      where: { id, teamId },
      include: { persona: { select: { id: true, name: true } } },
    });
  }

  /**
   * Updates an automation configuration.
   */
  async updateAutomation(id: number, teamId: number, input: UpdateAutomationInput): Promise<Automation> {
    const existing = await prisma.automation.findFirst({ where: { id, teamId } });
    if (!existing) {
      throw new Error(`Automation #${id} not found in this team`);
    }

    let scheduledPostAt = existing.scheduledPostAt;
    if (
      (input.timeRangeStart !== undefined && input.timeRangeStart !== existing.timeRangeStart) ||
      (input.timeRangeEnd !== undefined && input.timeRangeEnd !== existing.timeRangeEnd) ||
      (input.postsPerPeriod !== undefined && input.postsPerPeriod !== existing.postsPerPeriod)
    ) {
      scheduledPostAt = this.computeRandomScheduledTime(
        input.timeRangeStart ?? existing.timeRangeStart,
        input.timeRangeEnd ?? existing.timeRangeEnd,
        new Date(),
        input.postsPerPeriod ?? existing.postsPerPeriod ?? 1
      );
    }

    return await prisma.automation.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.platform !== undefined ? { platform: input.platform } : {}),
        ...(input.targetType !== undefined ? { targetType: input.targetType } : {}),
        ...(input.uploadType !== undefined ? { uploadType: input.uploadType } : {}),
        ...(input.frequency !== undefined ? { frequency: input.frequency } : {}),
        ...(input.timeRangeStart !== undefined ? { timeRangeStart: input.timeRangeStart } : {}),
        ...(input.timeRangeEnd !== undefined ? { timeRangeEnd: input.timeRangeEnd } : {}),
        ...(scheduledPostAt !== existing.scheduledPostAt ? { scheduledPostAt } : {}),
        ...(input.cooldownHours !== undefined ? { cooldownHours: input.cooldownHours } : {}),
        ...(input.postsPerPeriod !== undefined ? { postsPerPeriod: input.postsPerPeriod } : {}),
        ...(input.intervalHours !== undefined ? { intervalHours: input.intervalHours } : {}),
        ...(input.daysOfWeek !== undefined ? { daysOfWeek: input.daysOfWeek } : {}),
        ...(input.isEnabled !== undefined ? { isEnabled: input.isEnabled } : {}),
        ...(input.customConfig !== undefined ? { customConfig: input.customConfig as object } : {}),
      },
    });
  }

  /**
   * Deletes an automation.
   */
  async deleteAutomation(id: number, teamId: number): Promise<void> {
    const existing = await prisma.automation.findFirst({ where: { id, teamId } });
    if (!existing) {
      throw new Error(`Automation #${id} not found in this team`);
    }
    await prisma.automation.delete({ where: { id } });
  }

  /**
   * Executes a single automation:
   * 1. Evaluates Cooldown
   * 2. Evaluates Schedule window
   * 3. Finds eligible COMPLETED asset
   * 4. Logs AutomationRun (IN_PROGRESS -> SUCCESS / FAILED / SKIPPED)
   * 5. Uploads to platform
   * 6. Recalculates next cycle schedule
   */
  async executeAutomation(automationId: number, isManualTrigger: boolean = false): Promise<boolean> {
    const automation = await prisma.automation.findUnique({
      where: { id: automationId },
      include: { persona: true },
    });

    if (!automation) {
      console.warn(`[AutomationService]: Automation #${automationId} not found`);
      return false;
    }

    if (!automation.isEnabled && !isManualTrigger) {
      console.log(`[AutomationService]: ⏸️ Automation #${automation.id} deferred: Disabled`);
      return false;
    }

    // 1. Cooldown verification
    const cooldownResult = await this.checkCooldown(automation);
    if (!cooldownResult.canPost && !isManualTrigger) {
      console.log(
        `[AutomationService]: ⏸️ Automation #${automation.id} deferred: Cooldown active (${cooldownResult.hoursRemaining}h remaining)`
      );
      await prisma.automationRun.create({
        data: {
          teamId: automation.teamId,
          automationId: automation.id,
          personaId: automation.personaId,
          platform: automation.platform,
          targetType: automation.targetType,
          uploadType: automation.uploadType,
          status: AutomationRunStatus.SKIPPED_COOLDOWN,
          startedAt: new Date(),
          completedAt: new Date(),
          isManualTrigger,
          errorMessage: `Cooldown active (${cooldownResult.hoursRemaining}h remaining)`,
        },
      });
      return false;
    }

    // 2. Quota verification for MULTIPLE_TIMES_DAILY / MULTIPLE_TIMES_WEEKLY
    const quotaResult = await this.checkQuota(automation);
    if (!quotaResult.canPost && !isManualTrigger) {
      console.log(
        `[AutomationService]: ⏸️ Automation #${automation.id} deferred: Quota reached (${quotaResult.count}/${quotaResult.limit} posts in period)`
      );
      await prisma.automationRun.create({
        data: {
          teamId: automation.teamId,
          automationId: automation.id,
          personaId: automation.personaId,
          platform: automation.platform,
          targetType: automation.targetType,
          uploadType: automation.uploadType,
          status: AutomationRunStatus.SKIPPED_QUOTA,
          startedAt: new Date(),
          completedAt: new Date(),
          isManualTrigger,
          errorMessage: `Quota reached (${quotaResult.count}/${quotaResult.limit} posts in period)`,
        },
      });
      return false;
    }

    // 3. Schedule window check (if not manual and not IMMEDIATE)
    if (!isManualTrigger && automation.frequency !== ScheduleFrequency.IMMEDIATE) {
      if (automation.scheduledPostAt && Date.now() < automation.scheduledPostAt.getTime()) {
        const diffMs = automation.scheduledPostAt.getTime() - Date.now();
        const hoursRemaining = (diffMs / (3600 * 1000)).toFixed(2);
        console.log(
          `[AutomationService]: ⏸️ Automation #${automation.id} deferred: Scheduled post time not reached yet (Scheduled: ${automation.scheduledPostAt.toISOString()}, ~${hoursRemaining}h remaining)`
        );
        return false;
      }
    }

    console.log(
      `[AutomationService]: 🎯 Executing Automation #${automation.id} (${automation.platform} ${automation.targetType}, Persona: ${automation.persona.name})...`
    );

    let didPost = false;

    // 4. Process Target
    if (automation.targetType === AutomationTarget.LONG_FORM_VIDEO && automation.platform === SocialPlatform.YOUTUBE) {
      // Find oldest COMPLETED video project not yet uploaded
      const project = await prisma.videoProject.findFirst({
        where: {
          personaId: automation.personaId,
          teamId: automation.teamId,
          status: VideoProjectStatus.COMPLETED,
          OR: [{ youtubeStatus: UploadStatus.NOT_UPLOADED }, { youtubeStatus: null }],
        },
        orderBy: { createdAt: "asc" },
      });

      if (!project) {
        console.log(`[AutomationService]: ⏸️ Automation #${automation.id} deferred: No eligible unuploaded COMPLETED VideoProject found for Persona #${automation.personaId}`);
        await prisma.automationRun.create({
          data: {
            teamId: automation.teamId,
            automationId: automation.id,
            personaId: automation.personaId,
            platform: automation.platform,
            targetType: automation.targetType,
            uploadType: automation.uploadType,
            status: AutomationRunStatus.SKIPPED_NO_ASSETS,
            startedAt: new Date(),
            completedAt: new Date(),
            isManualTrigger,
            errorMessage: "No eligible unuploaded COMPLETED VideoProject found",
          },
        });
        return false;
      }

      let title = `Project ${project.id}`;
      if (project.rawInputText) {
        title = project.rawInputText.slice(0, 100);
      } else if (project.generatedScript) {
        title = project.generatedScript.split("\n")[0].replace(/^#+\s*/, "").slice(0, 100);
      }

      const run = await prisma.automationRun.create({
        data: {
          teamId: automation.teamId,
          automationId: automation.id,
          personaId: automation.personaId,
          platform: automation.platform,
          targetType: automation.targetType,
          uploadType: automation.uploadType,
          videoProjectId: project.id,
          title,
          status: AutomationRunStatus.IN_PROGRESS,
          startedAt: new Date(),
          isManualTrigger,
        },
      });

      try {
        await youtubeUploadService.uploadProjectDraft(project, {
          uploadType: automation.uploadType,
        });

        const updatedProject = await prisma.videoProject.findUnique({ where: { id: project.id } });

        await prisma.automationRun.update({
          where: { id: run.id },
          data: {
            status: AutomationRunStatus.SUCCESS,
            completedAt: new Date(),
            postUrl: updatedProject?.youtubeUrl || updatedProject?.youtubeStudioUrl || null,
            mediaId: updatedProject?.youtubeVideoId || null,
          },
        });

        didPost = true;
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        await prisma.automationRun.update({
          where: { id: run.id },
          data: {
            status: AutomationRunStatus.FAILED,
            completedAt: new Date(),
            errorMessage: errMsg,
          },
        });
        throw err;
      }
    } else if (automation.targetType === AutomationTarget.SHORTS_CLIP && automation.platform === SocialPlatform.YOUTUBE) {
      // Find oldest COMPLETED shorts clip not uploaded to YouTube
      const clip = await prisma.shortsClip.findFirst({
        where: {
          teamId: automation.teamId,
          status: ShortsClipStatus.COMPLETED,
          shortsProject: { videoProject: { personaId: automation.personaId } },
          OR: [{ youtubeStatus: UploadStatus.NOT_UPLOADED }, { youtubeStatus: null }],
        },
        include: { shortsProject: { select: { videoProjectId: true } } },
        orderBy: { createdAt: "asc" },
      });

      if (!clip) {
        console.log(`[AutomationService]: ⏸️ Automation #${automation.id} deferred: No eligible unuploaded COMPLETED ShortsClip for YouTube found for Persona #${automation.personaId}`);
        await prisma.automationRun.create({
          data: {
            teamId: automation.teamId,
            automationId: automation.id,
            personaId: automation.personaId,
            platform: automation.platform,
            targetType: automation.targetType,
            uploadType: automation.uploadType,
            status: AutomationRunStatus.SKIPPED_NO_ASSETS,
            startedAt: new Date(),
            completedAt: new Date(),
            isManualTrigger,
            errorMessage: "No eligible unuploaded COMPLETED ShortsClip found for YouTube",
          },
        });
        return false;
      }

      const run = await prisma.automationRun.create({
        data: {
          teamId: automation.teamId,
          automationId: automation.id,
          personaId: automation.personaId,
          platform: automation.platform,
          targetType: automation.targetType,
          uploadType: automation.uploadType,
          shortsClipId: clip.id,
          videoProjectId: clip.shortsProject?.videoProjectId,
          title: clip.title,
          status: AutomationRunStatus.IN_PROGRESS,
          startedAt: new Date(),
          isManualTrigger,
        },
      });

      try {
        await youtubeUploadService.uploadShortsClip(clip, automation.personaId, {
          uploadType: automation.uploadType,
        });

        const updatedClip = await prisma.shortsClip.findUnique({ where: { id: clip.id } });

        await prisma.automationRun.update({
          where: { id: run.id },
          data: {
            status: AutomationRunStatus.SUCCESS,
            completedAt: new Date(),
            postUrl: updatedClip?.youtubeUrl || null,
            mediaId: updatedClip?.youtubeVideoId || null,
          },
        });

        didPost = true;
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        await prisma.automationRun.update({
          where: { id: run.id },
          data: {
            status: AutomationRunStatus.FAILED,
            completedAt: new Date(),
            errorMessage: errMsg,
          },
        });
        throw err;
      }
    } else if (automation.targetType === AutomationTarget.SHORTS_CLIP && automation.platform === SocialPlatform.INSTAGRAM) {
      // Find oldest COMPLETED shorts clip not uploaded to Instagram
      const clip = await prisma.shortsClip.findFirst({
        where: {
          teamId: automation.teamId,
          status: ShortsClipStatus.COMPLETED,
          shortsProject: { videoProject: { personaId: automation.personaId } },
          OR: [{ instagramStatus: UploadStatus.NOT_UPLOADED }, { instagramStatus: null }],
        },
        include: { shortsProject: { select: { videoProjectId: true } } },
        orderBy: { createdAt: "asc" },
      });

      if (!clip) {
        console.log(`[AutomationService]: ⏸️ Automation #${automation.id} deferred: No eligible unuploaded COMPLETED ShortsClip for Instagram found for Persona #${automation.personaId}`);
        await prisma.automationRun.create({
          data: {
            teamId: automation.teamId,
            automationId: automation.id,
            personaId: automation.personaId,
            platform: automation.platform,
            targetType: automation.targetType,
            uploadType: automation.uploadType,
            status: AutomationRunStatus.SKIPPED_NO_ASSETS,
            startedAt: new Date(),
            completedAt: new Date(),
            isManualTrigger,
            errorMessage: "No eligible unuploaded COMPLETED ShortsClip found for Instagram",
          },
        });
        return false;
      }

      const run = await prisma.automationRun.create({
        data: {
          teamId: automation.teamId,
          automationId: automation.id,
          personaId: automation.personaId,
          platform: automation.platform,
          targetType: automation.targetType,
          uploadType: automation.uploadType,
          shortsClipId: clip.id,
          videoProjectId: clip.shortsProject?.videoProjectId,
          title: clip.title,
          status: AutomationRunStatus.IN_PROGRESS,
          startedAt: new Date(),
          isManualTrigger,
        },
      });

      try {
        await instagramPublishService.publishReel(clip, automation.personaId);

        const updatedClip = await prisma.shortsClip.findUnique({ where: { id: clip.id } });

        await prisma.automationRun.update({
          where: { id: run.id },
          data: {
            status: AutomationRunStatus.SUCCESS,
            completedAt: new Date(),
            postUrl: updatedClip?.instagramUrl || null,
            mediaId: updatedClip?.instagramMediaId || null,
          },
        });

        didPost = true;
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        await prisma.automationRun.update({
          where: { id: run.id },
          data: {
            status: AutomationRunStatus.FAILED,
            completedAt: new Date(),
            errorMessage: errMsg,
          },
        });
        throw err;
      }
    } else {
      console.warn(
        `[AutomationService]: ⚠️ Automation #${automation.id} skipped: Unsupported target type '${automation.targetType}' for platform '${automation.platform}'`
      );
      return false;
    }

    if (didPost) {
      // 5. Update lastRunAt and generate next cycle's schedule using computeNextSchedule
      const nextSchedule = this.computeNextSchedule(automation);

      await prisma.automation.update({
        where: { id: automation.id },
        data: {
          lastRunAt: new Date(),
          scheduledPostAt: nextSchedule,
          nextRunAt: nextSchedule,
        },
      });

      console.log(
        `[AutomationService]: ✅ Automation #${automation.id} completed post! Next randomized schedule: ${nextSchedule.toISOString()}`
      );
    }

    return didPost;
  }
}

export const automationService = new AutomationService();
