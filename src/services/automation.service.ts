import { prisma } from "../config/db";
import {
  Automation,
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
  intervalHours?: number | null;
  daysOfWeek?: number[];
  isEnabled?: boolean;
  customConfig?: Record<string, unknown> | null;
}

export class AutomationService {
  /**
   * Generates a randomized Date within the HH:mm time window.
   */
  computeRandomScheduledTime(
    timeRangeStart?: string | null,
    timeRangeEnd?: string | null,
    targetDate: Date = new Date()
  ): Date {
    const scheduled = new Date(targetDate);

    if (!timeRangeStart || !timeRangeEnd) {
      // Default to targetDate if no window specified
      return scheduled;
    }

    const [startH, startM] = timeRangeStart.split(":").map((v) => parseInt(v, 10) || 0);
    const [endH, endM] = timeRangeEnd.split(":").map((v) => parseInt(v, 10) || 0);

    const startTotal = startH * 60 + startM;
    const endTotal = endH * 60 + endM;

    const minMinutes = Math.min(startTotal, endTotal);
    const maxMinutes = Math.max(startTotal, endTotal);

    const randomMinuteOfDay = Math.floor(minMinutes + Math.random() * (maxMinutes - minMinutes));
    const hours = Math.floor(randomMinuteOfDay / 60);
    const minutes = randomMinuteOfDay % 60;

    scheduled.setHours(hours, minutes, 0, 0);

    // If scheduled time in target date has already passed, schedule for tomorrow
    if (scheduled.getTime() < Date.now()) {
      scheduled.setDate(scheduled.getDate() + 1);
    }

    return scheduled;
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

    const scheduledPostAt = this.computeRandomScheduledTime(input.timeRangeStart, input.timeRangeEnd);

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
      (input.timeRangeEnd !== undefined && input.timeRangeEnd !== existing.timeRangeEnd)
    ) {
      scheduledPostAt = this.computeRandomScheduledTime(
        input.timeRangeStart ?? existing.timeRangeStart,
        input.timeRangeEnd ?? existing.timeRangeEnd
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
   * 4. Uploads to platform
   * 5. Recalculates next cycle schedule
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
      return false;
    }

    // 1. Cooldown verification
    const cooldownResult = await this.checkCooldown(automation);
    if (!cooldownResult.canPost && !isManualTrigger) {
      console.log(
        `[AutomationService]: ⏸️ Automation #${automation.id} deferred: Cooldown active (${cooldownResult.hoursRemaining}h remaining)`
      );
      return false;
    }

    // 2. Schedule window check (if not manual and not IMMEDIATE)
    if (!isManualTrigger && automation.frequency !== ScheduleFrequency.IMMEDIATE) {
      if (automation.scheduledPostAt && Date.now() < automation.scheduledPostAt.getTime()) {
        // Scheduled time has not arrived yet
        return false;
      }
    }

    console.log(
      `[AutomationService]: 🎯 Executing Automation #${automation.id} (${automation.platform} ${automation.targetType}, Persona: ${automation.persona.name})...`
    );

    let didPost = false;

    // 3. Process Target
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
        console.log(`[AutomationService]: No eligible unuploaded VideoProject found for Persona #${automation.personaId}`);
        return false;
      }

      await youtubeUploadService.uploadProjectDraft(project, {
        uploadType: automation.uploadType,
      });
      didPost = true;
    } else if (automation.targetType === AutomationTarget.SHORTS_CLIP && automation.platform === SocialPlatform.YOUTUBE) {
      // Find oldest COMPLETED shorts clip not uploaded to YouTube
      const clip = await prisma.shortsClip.findFirst({
        where: {
          teamId: automation.teamId,
          status: ShortsClipStatus.COMPLETED,
          shortsProject: { videoProject: { personaId: automation.personaId } },
          OR: [{ youtubeStatus: UploadStatus.NOT_UPLOADED }, { youtubeStatus: null }],
        },
        orderBy: { createdAt: "asc" },
      });

      if (!clip) {
        console.log(`[AutomationService]: No eligible unuploaded ShortsClip for YouTube found for Persona #${automation.personaId}`);
        return false;
      }

      await youtubeUploadService.uploadShortsClip(clip, automation.personaId, {
        uploadType: automation.uploadType,
      });
      didPost = true;
    } else if (automation.targetType === AutomationTarget.SHORTS_CLIP && automation.platform === SocialPlatform.INSTAGRAM) {
      // Find oldest COMPLETED shorts clip not uploaded to Instagram
      const clip = await prisma.shortsClip.findFirst({
        where: {
          teamId: automation.teamId,
          status: ShortsClipStatus.COMPLETED,
          shortsProject: { videoProject: { personaId: automation.personaId } },
          OR: [{ instagramStatus: UploadStatus.NOT_UPLOADED }, { instagramStatus: null }],
        },
        orderBy: { createdAt: "asc" },
      });

      if (!clip) {
        console.log(`[AutomationService]: No eligible unuploaded ShortsClip for Instagram found for Persona #${automation.personaId}`);
        return false;
      }

      await instagramPublishService.publishReel(clip, automation.personaId);
      didPost = true;
    }

    if (didPost) {
      // 4. Update lastRunAt and generate next cycle's randomized scheduledPostAt
      const nextSchedule = this.computeRandomScheduledTime(
        automation.timeRangeStart,
        automation.timeRangeEnd,
        new Date(Date.now() + 24 * 3600 * 1000) // Tomorrow
      );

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
