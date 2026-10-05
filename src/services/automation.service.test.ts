import { automationService } from "./automation.service";
import { prisma } from "../config/db";
import {
  Automation,
  SocialPlatform,
  AutomationTarget,
  UploadType,
  ScheduleFrequency,
  UploadStatus,
} from "@prisma/client";

jest.mock("../config/db", () => ({
  prisma: {
    persona: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
    },
    automation: {
      create: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    videoProject: {
      findFirst: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
    },
    shortsClip: {
      findFirst: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
    },
    personaSocialAccount: {
      findUnique: jest.fn(),
    },
  },
}));

describe("AutomationService", () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  describe("computeRandomScheduledTime", () => {
    it("should compute a scheduled time within the specified HH:mm range", () => {
      const start = "14:00";
      const end = "18:00";
      const baseDate = new Date("2026-10-01T00:00:00Z");

      const scheduled = automationService.computeRandomScheduledTime(start, end, baseDate);
      const hours = scheduled.getHours();

      expect(hours).toBeGreaterThanOrEqual(14);
      expect(hours).toBeLessThanOrEqual(18);
    });

    it("should return the target date unchanged if no time range is provided", () => {
      const baseDate = new Date("2026-10-01T12:00:00Z");
      const scheduled = automationService.computeRandomScheduledTime(null, null, baseDate);
      expect(scheduled.getTime()).toBe(baseDate.getTime());
    });
  });

  describe("checkCooldown", () => {
    const mockAutomation: Automation = {
      id: 1,
      name: "Test Automation",
      teamId: 1,
      personaId: 10,
      platform: SocialPlatform.YOUTUBE,
      targetType: AutomationTarget.LONG_FORM_VIDEO,
      uploadType: UploadType.DRAFT,
      frequency: ScheduleFrequency.DAILY,
      timeRangeStart: "14:00",
      timeRangeEnd: "18:00",
      scheduledPostAt: new Date(),
      cooldownHours: 24,
      postsPerPeriod: 1,
      intervalHours: null,
      daysOfWeek: [],
      isEnabled: true,
      customConfig: null,
      lastRunAt: null,
      nextRunAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    it("should allow posting when no past posts exist in database", async () => {
      (prisma.videoProject.findFirst as jest.Mock).mockResolvedValue(null);

      const result = await automationService.checkCooldown(mockAutomation);
      expect(result.canPost).toBe(true);
      expect(result.hoursRemaining).toBe(0);
      expect(result.lastPostAt).toBeNull();
    });

    it("should block posting when elapsed time is less than cooldownHours", async () => {
      const recentPostDate = new Date(Date.now() - 5 * 3600 * 1000); // 5 hours ago (cooldown is 24)
      (prisma.videoProject.findFirst as jest.Mock).mockResolvedValue({
        youtubeUploadedAt: recentPostDate,
      });

      const result = await automationService.checkCooldown(mockAutomation);
      expect(result.canPost).toBe(false);
      expect(result.hoursRemaining).toBeGreaterThan(18);
      expect(result.lastPostAt).toEqual(recentPostDate);
    });

    it("should allow posting when elapsed time exceeds cooldownHours", async () => {
      const oldPostDate = new Date(Date.now() - 25 * 3600 * 1000); // 25 hours ago (cooldown is 24)
      (prisma.videoProject.findFirst as jest.Mock).mockResolvedValue({
        youtubeUploadedAt: oldPostDate,
      });

      const result = await automationService.checkCooldown(mockAutomation);
      expect(result.canPost).toBe(true);
      expect(result.hoursRemaining).toBe(0);
    });

    it("should check ShortsClip table for Instagram Reels cooldown", async () => {
      const igAutomation: Automation = {
        ...mockAutomation,
        platform: SocialPlatform.INSTAGRAM,
        targetType: AutomationTarget.SHORTS_CLIP,
        cooldownHours: 12,
      };

      const recentIgPost = new Date(Date.now() - 2 * 3600 * 1000); // 2 hours ago
      (prisma.shortsClip.findFirst as jest.Mock).mockResolvedValue({
        instagramUploadedAt: recentIgPost,
      });

      const result = await automationService.checkCooldown(igAutomation);
      expect(result.canPost).toBe(false);
      expect(result.hoursRemaining).toBeCloseTo(10, 0);
      expect(prisma.shortsClip.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            instagramStatus: UploadStatus.PUBLISHED,
          }),
        })
      );
    });
  });

  describe("checkQuota", () => {
    const mockMultiAutomation: Automation = {
      id: 1,
      name: "3x Daily Automation",
      teamId: 1,
      personaId: 10,
      platform: SocialPlatform.YOUTUBE,
      targetType: AutomationTarget.LONG_FORM_VIDEO,
      uploadType: UploadType.DRAFT,
      frequency: ScheduleFrequency.MULTIPLE_TIMES_DAILY,
      postsPerPeriod: 3,
      timeRangeStart: "14:00",
      timeRangeEnd: "18:00",
      scheduledPostAt: new Date(),
      cooldownHours: 4,
      intervalHours: null,
      daysOfWeek: [],
      isEnabled: true,
      customConfig: null,
      lastRunAt: null,
      nextRunAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    it("should allow posting when post count is less than postsPerPeriod", async () => {
      (prisma.videoProject.count as jest.Mock).mockResolvedValue(2);

      const result = await automationService.checkQuota(mockMultiAutomation);
      expect(result.canPost).toBe(true);
      expect(result.count).toBe(2);
      expect(result.limit).toBe(3);
    });

    it("should block posting when post count reaches postsPerPeriod", async () => {
      (prisma.videoProject.count as jest.Mock).mockResolvedValue(3);

      const result = await automationService.checkQuota(mockMultiAutomation);
      expect(result.canPost).toBe(false);
      expect(result.count).toBe(3);
      expect(result.limit).toBe(3);
    });
  });

  describe("createAutomation", () => {
    it("should validate persona and create an automation record with randomized schedule", async () => {
      (prisma.persona.findFirst as jest.Mock).mockResolvedValue({ id: 10, name: "Tech Persona" });
      (prisma.automation.create as jest.Mock).mockImplementation(({ data }) =>
        Promise.resolve({ id: 1, ...data })
      );

      const result = await automationService.createAutomation({
        teamId: 1,
        personaId: 10,
        platform: SocialPlatform.YOUTUBE,
        targetType: AutomationTarget.LONG_FORM_VIDEO,
        uploadType: UploadType.DRAFT,
        timeRangeStart: "14:00",
        timeRangeEnd: "18:00",
        cooldownHours: 24,
      });

      expect(result.id).toBe(1);
      expect(result.platform).toBe(SocialPlatform.YOUTUBE);
      expect(result.cooldownHours).toBe(24);
      expect(result.scheduledPostAt).toBeDefined();
    });

    it("should throw error if persona is not found in team", async () => {
      (prisma.persona.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(
        automationService.createAutomation({
          teamId: 1,
          personaId: 999,
          platform: SocialPlatform.YOUTUBE,
          targetType: AutomationTarget.LONG_FORM_VIDEO,
        })
      ).rejects.toThrow("Persona #999 not found in team #1");
    });
  });

  describe("getWindowInfo", () => {
    it("should correctly handle same-day window", () => {
      const ref = new Date("2026-10-01T10:00:00");
      const info = automationService.getWindowInfo("09:00", "21:00", ref);
      expect(info.isOvernight).toBe(false);
      expect(info.windowDurationMs).toBe(12 * 3600 * 1000);
      expect(info.cycleStart.getHours()).toBe(9);
      expect(info.cycleEnd.getHours()).toBe(21);
    });

    it("should correctly handle overnight window (e.g. 14:15 to 04:00)", () => {
      // 16:00 (evening)
      const refEvening = new Date("2026-10-01T16:00:00");
      const infoEvening = automationService.getWindowInfo("14:15", "04:00", refEvening);
      expect(infoEvening.isOvernight).toBe(true);
      expect(infoEvening.windowDurationMs).toBe(13.75 * 3600 * 1000);
      expect(infoEvening.cycleStart.getHours()).toBe(14);
      expect(infoEvening.cycleStart.getMinutes()).toBe(15);
      expect(infoEvening.cycleEnd.getHours()).toBe(4);
      expect(infoEvening.cycleEnd.getDate()).toBe(refEvening.getDate() + 1);

      // 02:00 (next day morning portion)
      const refMorning = new Date("2026-10-02T02:00:00");
      const infoMorning = automationService.getWindowInfo("14:15", "04:00", refMorning);
      expect(infoMorning.isOvernight).toBe(true);
      expect(infoMorning.cycleStart.getDate()).toBe(refMorning.getDate() - 1);
      expect(infoMorning.cycleEnd.getDate()).toBe(refMorning.getDate());
    });
  });

  describe("computeNextSchedule with partitioned slots", () => {
    const multiAutomation: Automation = {
      id: 2,
      name: "Daily 3 times EST",
      teamId: 1,
      personaId: 1,
      platform: SocialPlatform.YOUTUBE,
      targetType: AutomationTarget.SHORTS_CLIP,
      uploadType: UploadType.ACTUAL_POST,
      frequency: ScheduleFrequency.MULTIPLE_TIMES_DAILY,
      timeRangeStart: "14:15",
      timeRangeEnd: "04:00",
      scheduledPostAt: new Date(),
      cooldownHours: 4,
      postsPerPeriod: 3,
      intervalHours: null,
      daysOfWeek: [],
      isEnabled: true,
      customConfig: null,
      lastRunAt: null,
      nextRunAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    it("should schedule next post within subsequent slot in the same cycle when earliestTime allows", () => {
      // Post 1 finished at 15:00 on Day 1
      const baseDate = new Date("2026-10-01T15:00:00");
      const nextDate = automationService.computeNextSchedule(multiAutomation, baseDate);

      // Earliest time is 15:00 + 4h = 19:00
      // Slot 1 is 18:50 to 23:25
      const earliestExpected = new Date("2026-10-01T19:00:00").getTime();
      const slot1End = new Date("2026-10-01T23:25:00").getTime();
      expect(nextDate.getTime()).toBeGreaterThanOrEqual(earliestExpected);
      expect(nextDate.getTime()).toBeLessThanOrEqual(slot1End);
    });

    it("should advance to next cycle slot 0 when all slots in current cycle are exhausted", () => {
      // Post was at 03:00 (near end of overnight window 04:00)
      const baseDate = new Date("2026-10-02T03:00:00");
      const nextDate = automationService.computeNextSchedule(multiAutomation, baseDate);

      // Earliest time is 03:00 + 4h = 07:00, which exceeds 04:00 cycleEnd
      // Should advance to next cycle's Slot 0: 2026-10-02 14:15 to 18:50
      const nextSlot0Start = new Date("2026-10-02T14:15:00").getTime();
      const nextSlot0End = new Date("2026-10-02T18:50:00").getTime();
      expect(nextDate.getTime()).toBeGreaterThanOrEqual(nextSlot0Start);
      expect(nextDate.getTime()).toBeLessThanOrEqual(nextSlot0End);
    });
  });
});
