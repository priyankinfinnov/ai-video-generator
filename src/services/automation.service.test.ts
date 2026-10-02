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
});
