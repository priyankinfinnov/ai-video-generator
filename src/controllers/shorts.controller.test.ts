import { Request, Response } from "express";
import { shortsController } from "./shorts.controller";
import { shortsService } from "../services/shorts.service";
import { ShortsProjectStatus, ShortsClipStatus } from "@prisma/client";

jest.mock("../services/shorts.service");

describe("ShortsController", () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let responseJson: jest.Mock;
  let responseStatus: jest.Mock;

  beforeEach(() => {
    responseJson = jest.fn();
    responseStatus = jest.fn().mockReturnValue({ json: responseJson });
    mockRequest = {
      teamId: 1,
      headers: {},
      user: {
        id: 1,
        email: "admin@test.com",
        name: "Admin",
        isEnabled: true,
        isVerified: true,
        phoneNumber: null,
        teamId: 1,
      },
    };
    mockResponse = {
      status: responseStatus,
      json: responseJson,
    };
    jest.clearAllMocks();
  });

  describe("createShortsProject", () => {
    it("should return 400 if videoProjectId is missing or invalid", async () => {
      mockRequest.body = {};
      await shortsController.createShortsProject(mockRequest as Request, mockResponse as Response);
      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Missing or invalid required field: videoProjectId (positive number)",
        statusCode: 400,
      });

      mockRequest.body = { videoProjectId: "abc" };
      await shortsController.createShortsProject(mockRequest as Request, mockResponse as Response);
      expect(responseStatus).toHaveBeenCalledWith(400);

      mockRequest.body = { videoProjectId: -5 };
      await shortsController.createShortsProject(mockRequest as Request, mockResponse as Response);
      expect(responseStatus).toHaveBeenCalledWith(400);
    });

    it("should return 201 on successful shorts project creation", async () => {
      mockRequest.body = { videoProjectId: 42 };
      const mockProject = {
        id: 1,
        videoProjectId: 42,
        status: ShortsProjectStatus.PENDING,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      (shortsService.createShortsProject as jest.Mock).mockResolvedValue(mockProject);

      await shortsController.createShortsProject(mockRequest as Request, mockResponse as Response);

      expect(shortsService.createShortsProject).toHaveBeenCalledWith(42, 1);
      expect(responseStatus).toHaveBeenCalledWith(201);
      expect(responseJson).toHaveBeenCalledWith({ shortsProject: mockProject });
    });

    it("should return 404 if video project is not found", async () => {
      mockRequest.body = { videoProjectId: 999 };
      (shortsService.createShortsProject as jest.Mock).mockRejectedValue(new Error("Video project with ID 999 not found"));

      await shortsController.createShortsProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(404);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Not Found",
        message: "Video project with ID 999 not found",
        statusCode: 404,
      });
    });

    it("should return 500 on unexpected errors", async () => {
      mockRequest.body = { videoProjectId: 42 };
      (shortsService.createShortsProject as jest.Mock).mockRejectedValue(new Error("Database connection lost"));

      await shortsController.createShortsProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(500);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Internal Server Error",
        message: "Database connection lost",
        statusCode: 500,
      });
    });
  });

  describe("getShortsProject", () => {
    it("should return 400 if ID is invalid", async () => {
      mockRequest.params = { id: "invalid" };
      await shortsController.getShortsProject(mockRequest as Request, mockResponse as Response);
      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Invalid shorts project ID",
        statusCode: 400,
      });
    });

    it("should return 404 if shorts project is not found", async () => {
      mockRequest.params = { id: "99" };
      (shortsService.getShortsProject as jest.Mock).mockResolvedValue(null);

      await shortsController.getShortsProject(mockRequest as Request, mockResponse as Response);

      expect(shortsService.getShortsProject).toHaveBeenCalledWith(99, 1);
      expect(responseStatus).toHaveBeenCalledWith(404);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Not Found",
        message: "Shorts project not found",
        statusCode: 404,
      });
    });

    it("should return 200 with shorts project details on success", async () => {
      mockRequest.params = { id: "1" };
      const mockProject = {
        id: 1,
        videoProjectId: 42,
        status: ShortsProjectStatus.COMPLETED,
        clips: [],
      };
      (shortsService.getShortsProject as jest.Mock).mockResolvedValue(mockProject);

      await shortsController.getShortsProject(mockRequest as Request, mockResponse as Response);

      expect(shortsService.getShortsProject).toHaveBeenCalledWith(1, 1);
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith({ shortsProject: mockProject });
    });
  });

  describe("listShortsProjects", () => {
    it("should return 200 with list of shorts projects", async () => {
      mockRequest.query = {};
      const mockList = [{ id: 1, videoProjectId: 10 }];
      (shortsService.listShortsProjects as jest.Mock).mockResolvedValue(mockList);

      await shortsController.listShortsProjects(mockRequest as Request, mockResponse as Response);

      expect(shortsService.listShortsProjects).toHaveBeenCalledWith(undefined, 1, expect.objectContaining({ page: 1, limit: 10 }));
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({
          data: mockList,
          pagination: expect.objectContaining({ page: 1, limit: 10, totalCount: 1 }),
        })
      );
    });

    it("should pass videoProjectId filter if provided", async () => {
      mockRequest.query = { videoProjectId: "15" };
      (shortsService.listShortsProjects as jest.Mock).mockResolvedValue([]);

      await shortsController.listShortsProjects(mockRequest as Request, mockResponse as Response);

      expect(shortsService.listShortsProjects).toHaveBeenCalledWith(15, 1, expect.objectContaining({ page: 1, limit: 10 }));
      expect(responseStatus).toHaveBeenCalledWith(200);
    });
  });

  describe("getShortsClip", () => {
    it("should return 400 if clip ID is invalid", async () => {
      mockRequest.params = { id: "abc" };
      await shortsController.getShortsClip(mockRequest as Request, mockResponse as Response);
      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Invalid shorts clip ID",
        statusCode: 400,
      });
    });

    it("should return 404 if clip is not found", async () => {
      mockRequest.params = { id: "10" };
      (shortsService.getShortsClip as jest.Mock).mockResolvedValue(null);

      await shortsController.getShortsClip(mockRequest as Request, mockResponse as Response);

      expect(shortsService.getShortsClip).toHaveBeenCalledWith(10, 1);
      expect(responseStatus).toHaveBeenCalledWith(404);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Not Found",
        message: "Shorts clip not found",
        statusCode: 404,
      });
    });

    it("should return 200 with clip details on success", async () => {
      mockRequest.params = { id: "5" };
      const mockClip = {
        id: 5,
        shortsProjectId: 1,
        title: "Test Hook",
        status: ShortsClipStatus.COMPLETED,
      };
      (shortsService.getShortsClip as jest.Mock).mockResolvedValue(mockClip);

      await shortsController.getShortsClip(mockRequest as Request, mockResponse as Response);

      expect(shortsService.getShortsClip).toHaveBeenCalledWith(5, 1);
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith({ shortsClip: mockClip });
    });
  });

  describe("listShortsClips", () => {
    it("should return 200 with paginated shorts clips list", async () => {
      const mockResult = {
        data: [{ id: 1, shortsProjectId: 2, title: "Viral Moment" }],
        pagination: { page: 1, limit: 10, totalCount: 1, totalPages: 1, hasNextPage: false, hasPrevPage: false },
      };
      mockRequest.query = { page: "1", limit: "10" };

      (shortsService.listShortsClips as jest.Mock).mockResolvedValue(mockResult);

      await shortsController.listShortsClips(mockRequest as Request, mockResponse as Response);

      expect(shortsService.listShortsClips).toHaveBeenCalledWith(undefined, undefined, 1, expect.objectContaining({ page: 1, limit: 10 }));
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith(mockResult);
    });

    it("should pass videoProjectId and shortsProjectId filters if provided", async () => {
      mockRequest.query = { videoProjectId: "15", shortsProjectId: "3" };
      (shortsService.listShortsClips as jest.Mock).mockResolvedValue([]);

      await shortsController.listShortsClips(mockRequest as Request, mockResponse as Response);

      expect(shortsService.listShortsClips).toHaveBeenCalledWith(15, 3, 1, expect.objectContaining({ page: 1, limit: 10 }));
      expect(responseStatus).toHaveBeenCalledWith(200);
    });

    it("should return 400 for invalid videoProjectId", async () => {
      mockRequest.query = { videoProjectId: "abc" };

      await shortsController.listShortsClips(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Bad Request", message: "Invalid videoProjectId: must be a positive integer" })
      );
    });

    it("should return 400 for invalid shortsProjectId", async () => {
      mockRequest.query = { shortsProjectId: "xyz" };

      await shortsController.listShortsClips(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Bad Request", message: "Invalid shortsProjectId: must be a positive integer" })
      );
    });

    it("should return 404 if project is not found", async () => {
      mockRequest.query = { videoProjectId: "99" };
      (shortsService.listShortsClips as jest.Mock).mockRejectedValue(new Error("Video project with ID 99 not found in this team"));

      await shortsController.listShortsClips(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(404);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Not Found", message: "Video project with ID 99 not found in this team" })
      );
    });
  });

  describe("deleteShortsProject", () => {
    it("should return 200 with deleted shorts project on success", async () => {
      mockRequest.params = { id: "3" };
      const mockDeleted = { id: 3, videoProjectId: 10 };
      (shortsService.deleteShortsProject as jest.Mock).mockResolvedValue(mockDeleted);

      await shortsController.deleteShortsProject(mockRequest as Request, mockResponse as Response);

      expect(shortsService.deleteShortsProject).toHaveBeenCalledWith(3, 1);
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith({ shortsProject: mockDeleted });
    });

    it("should return 400 for invalid shorts project ID", async () => {
      mockRequest.params = { id: "invalid" };

      await shortsController.deleteShortsProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Invalid shorts project ID",
        statusCode: 400,
      });
    });

    it("should return 404 if shorts project not found", async () => {
      mockRequest.params = { id: "99" };
      (shortsService.deleteShortsProject as jest.Mock).mockRejectedValue(new Error("Shorts project with ID 99 not found"));

      await shortsController.deleteShortsProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(404);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Not Found",
        message: "Shorts project with ID 99 not found",
        statusCode: 404,
      });
    });
  });

  describe("uploadShortsClip", () => {
    it("should return 200 with upload result on successful YouTube upload", async () => {
      mockRequest.params = { id: "5" };
      mockRequest.body = {
        platform: "YOUTUBE",
        uploadType: "ACTUAL_POST",
        customTitle: "Epic Short",
      };

      const mockResult = {
        platform: "YOUTUBE",
        videoId: "yt_short_123",
        youtubeUrl: "https://youtube.com/shorts/yt_short_123",
        youtubeStudioUrl: "https://studio.youtube.com/video/yt_short_123/edit",
        privacyStatus: "public",
      };

      (shortsService.uploadShortsClip as jest.Mock).mockResolvedValue(mockResult);

      await shortsController.uploadShortsClip(mockRequest as Request, mockResponse as Response);

      expect(shortsService.uploadShortsClip).toHaveBeenCalledWith(5, 1, mockRequest.body);
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith({
        message: "Shorts clip uploaded to YOUTUBE successfully",
        result: mockResult,
      });
    });

    it("should return 200 with upload result on successful Instagram upload", async () => {
      mockRequest.params = { id: "5" };
      mockRequest.body = {
        platform: "INSTAGRAM",
        customCaption: "Epic Reel #Viral",
      };

      const mockResult = {
        platform: "INSTAGRAM",
        mediaId: "ig_reel_123",
        instagramUrl: "https://www.instagram.com/reel/C_123/",
      };

      (shortsService.uploadShortsClip as jest.Mock).mockResolvedValue(mockResult);

      await shortsController.uploadShortsClip(mockRequest as Request, mockResponse as Response);

      expect(shortsService.uploadShortsClip).toHaveBeenCalledWith(5, 1, mockRequest.body);
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith({
        message: "Shorts clip uploaded to INSTAGRAM successfully",
        result: mockResult,
      });
    });

    it("should return 400 for invalid shorts clip ID", async () => {
      mockRequest.params = { id: "invalid" };

      await shortsController.uploadShortsClip(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Bad Request", message: "Invalid shorts clip ID: must be a positive integer" })
      );
    });

    it("should return 404 if shorts clip is not found", async () => {
      mockRequest.params = { id: "99" };
      (shortsService.uploadShortsClip as jest.Mock).mockRejectedValue(new Error("Shorts clip #99 not found in this team"));

      await shortsController.uploadShortsClip(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(404);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Not Found", message: "Shorts clip #99 not found in this team" })
      );
    });

    it("should return 400 if shorts clip is not COMPLETED", async () => {
      mockRequest.params = { id: "5" };
      (shortsService.uploadShortsClip as jest.Mock).mockRejectedValue(new Error("Shorts clip #5 is currently in 'PENDING' status. Only COMPLETED clips can be uploaded."));

      await shortsController.uploadShortsClip(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Bad Request" })
      );
    });

    it("should return 409 if shorts clip is currently being uploaded", async () => {
      mockRequest.params = { id: "5" };
      (shortsService.uploadShortsClip as jest.Mock).mockRejectedValue(new Error("Shorts clip #5 is currently being uploaded to YouTube."));

      await shortsController.uploadShortsClip(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(409);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Conflict" })
      );
    });
  });
});
