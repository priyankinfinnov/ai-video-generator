import { Request, Response } from "express";
import { automationController } from "./automation.controller";
import { automationService } from "../services/automation.service";
import { SocialPlatform, AutomationTarget, UploadType, ScheduleFrequency, AutomationRunStatus } from "@prisma/client";

jest.mock("../services/automation.service");

describe("AutomationController", () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let responseStatus: jest.Mock;
  let responseJson: jest.Mock;

  beforeEach(() => {
    responseJson = jest.fn();
    responseStatus = jest.fn().mockReturnValue({ json: responseJson });
    mockResponse = {
      status: responseStatus,
      json: responseJson,
    };
    mockRequest = {
      teamId: 1,
      body: {},
      params: {},
      query: {},
    };
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe("createAutomation", () => {
    it("should return 201 on successful automation creation", async () => {
      mockRequest.body = {
        personaId: 5,
        platform: SocialPlatform.YOUTUBE,
        targetType: AutomationTarget.LONG_FORM_VIDEO,
        uploadType: UploadType.DRAFT,
        frequency: ScheduleFrequency.DAILY,
        timeRangeStart: "14:00",
        timeRangeEnd: "18:00",
        cooldownHours: 24,
      };

      const mockCreated = { id: 1, ...mockRequest.body, teamId: 1 };
      (automationService.createAutomation as jest.Mock).mockResolvedValue(mockCreated);

      await automationController.createAutomation(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(201);
      expect(responseJson).toHaveBeenCalledWith({ automation: mockCreated });
    });
  });

  describe("listAutomations", () => {
    it("should return 200 with paginated automations", async () => {
      mockRequest.query = { page: "1", limit: "10" };
      const mockResult = {
        data: [{ id: 1, platform: SocialPlatform.YOUTUBE }],
        pagination: { page: 1, limit: 10, totalCount: 1, totalPages: 1 },
      };

      (automationService.listAutomations as jest.Mock).mockResolvedValue(mockResult);

      await automationController.listAutomations(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith(mockResult);
    });
  });

  describe("triggerAutomation", () => {
    it("should trigger immediate execution and return 200", async () => {
      mockRequest.params = { id: "1" };
      (automationService.getAutomationById as jest.Mock).mockResolvedValue({ id: 1, teamId: 1 });
      (automationService.executeAutomation as jest.Mock).mockResolvedValue(true);

      await automationController.triggerAutomation(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({
          didPost: true,
        })
      );
    });
  });

  describe("listAutomationRuns", () => {
    it("should return 200 with paginated automation runs", async () => {
      mockRequest.query = { page: "1", pageSize: "10", status: "SUCCESS" };
      const mockRuns = {
        items: [
          {
            id: 1,
            teamId: 1,
            automationId: 2,
            platform: SocialPlatform.YOUTUBE,
            targetType: AutomationTarget.LONG_FORM_VIDEO,
            status: "SUCCESS",
            title: "Test Run",
          },
        ],
        totalCount: 1,
        page: 1,
        pageSize: 10,
        totalPages: 1,
      };

      (automationService.listAutomationRuns as jest.Mock).mockResolvedValue(mockRuns);

      await automationController.listAutomationRuns(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith(mockRuns);
    });

    it("should normalize status PENDING to IN_PROGRESS", async () => {
      mockRequest.query = { status: "PENDING" };
      (automationService.listAutomationRuns as jest.Mock).mockResolvedValue({ items: [], totalCount: 0 });

      await automationController.listAutomationRuns(mockRequest as Request, mockResponse as Response);

      expect(automationService.listAutomationRuns).toHaveBeenCalledWith(
        expect.any(Number),
        expect.objectContaining({ status: AutomationRunStatus.IN_PROGRESS }),
        expect.anything()
      );
    });

    it("should accept SKIPPED status filter", async () => {
      mockRequest.query = { status: "SKIPPED" };
      (automationService.listAutomationRuns as jest.Mock).mockResolvedValue({ items: [], totalCount: 0 });

      await automationController.listAutomationRuns(mockRequest as Request, mockResponse as Response);

      expect(automationService.listAutomationRuns).toHaveBeenCalledWith(
        expect.any(Number),
        expect.objectContaining({ status: "SKIPPED" }),
        expect.anything()
      );
    });
  });
});

