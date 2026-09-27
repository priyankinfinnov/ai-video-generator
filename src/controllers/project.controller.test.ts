import { Request, Response } from "express";
import { ProjectType } from "@prisma/client";
import { projectController } from "./project.controller";
import { pipelineService } from "../services/pipeline.service";

jest.mock("../services/pipeline.service");

describe("ProjectController", () => {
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

  describe("createProject", () => {
    it("should successfully create project with rawInputText", async () => {
      mockRequest.body = {
        personaId: 1,
        rawInputText: " AI and Future ",
        roughLengthInMins: 1.5,
      };

      const mockProject = {
        id: 10,
        personaId: 1,
        rawInputText: "AI and Future",
        generatedScript: null,
        roughLengthInMins: 1.5,
        status: "PENDING",
      };

      (pipelineService.createProject as jest.Mock).mockResolvedValue(mockProject);

      await projectController.createProject(mockRequest as Request, mockResponse as Response);

      expect(pipelineService.createProject).toHaveBeenCalledWith(1, "AI and Future", 1.5, undefined, undefined, undefined, undefined, undefined, 1);
      expect(responseStatus).toHaveBeenCalledWith(201);
      expect(responseJson).toHaveBeenCalledWith({ project: mockProject });
    });

    it("should successfully create project with generatedScript only (rawInputText optional)", async () => {
      mockRequest.body = {
        personaId: 1,
        generatedScript: " Custom pre-written script lines. ",
      };

      const mockProject = {
        id: 11,
        personaId: 1,
        rawInputText: null,
        generatedScript: "Custom pre-written script lines.",
        status: "PENDING",
        isPublished: false,
      };

      (pipelineService.createProject as jest.Mock).mockResolvedValue(mockProject);

      await projectController.createProject(mockRequest as Request, mockResponse as Response);

      expect(pipelineService.createProject).toHaveBeenCalledWith(1, undefined, undefined, "Custom pre-written script lines.", undefined, undefined, undefined, undefined, 1);
      expect(responseStatus).toHaveBeenCalledWith(201);
      expect(responseJson).toHaveBeenCalledWith({ project: mockProject });
    });

    it("should successfully create project with both rawInputText and generatedScript", async () => {
      mockRequest.body = {
        personaId: 1,
        rawInputText: " Topic summary ",
        generatedScript: " Pre-written script content. ",
        roughLengthInMins: 2,
      };

      const mockProject = {
        id: 12,
        personaId: 1,
        rawInputText: "Topic summary",
        generatedScript: "Pre-written script content.",
        roughLengthInMins: 2,
        status: "PENDING",
        isPublished: false,
      };

      (pipelineService.createProject as jest.Mock).mockResolvedValue(mockProject);

      await projectController.createProject(mockRequest as Request, mockResponse as Response);

      expect(pipelineService.createProject).toHaveBeenCalledWith(1, "Topic summary", 2, "Pre-written script content.", undefined, undefined, undefined, undefined, 1);
      expect(responseStatus).toHaveBeenCalledWith(201);
      expect(responseJson).toHaveBeenCalledWith({ project: mockProject });
    });

    it("should successfully create project with custom type and language", async () => {
      mockRequest.body = {
        personaId: 1,
        rawInputText: "Audiobook chapter idea",
        type: "AUDIOBOOK",
        language: "GERMAN",
      };

      const mockProject = {
        id: 13,
        personaId: 1,
        rawInputText: "Audiobook chapter idea",
        type: "AUDIOBOOK",
        language: "GERMAN",
        status: "PENDING",
        isPublished: false,
      };

      (pipelineService.createProject as jest.Mock).mockResolvedValue(mockProject);

      await projectController.createProject(mockRequest as Request, mockResponse as Response);

      expect(pipelineService.createProject).toHaveBeenCalledWith(1, "Audiobook chapter idea", undefined, undefined, "AUDIOBOOK", "GERMAN", undefined, undefined, 1);
      expect(responseStatus).toHaveBeenCalledWith(201);
      expect(responseJson).toHaveBeenCalledWith({ project: mockProject });
    });

    it("should successfully create project with custom type TALKING_HEAD_VIDEO", async () => {
      mockRequest.body = {
        personaId: 1,
        rawInputText: "Talking head intro",
        type: ProjectType.TALKING_HEAD_VIDEO,
      };

      const mockProject = {
        id: 14,
        personaId: 1,
        rawInputText: "Talking head intro",
        type: ProjectType.TALKING_HEAD_VIDEO,
        status: "PENDING",
        isPublished: false,
      };

      (pipelineService.createProject as jest.Mock).mockResolvedValue(mockProject);

      await projectController.createProject(mockRequest as Request, mockResponse as Response);

      expect(pipelineService.createProject).toHaveBeenCalledWith(1, "Talking head intro", undefined, undefined, ProjectType.TALKING_HEAD_VIDEO, undefined, undefined, undefined, 1);
      expect(responseStatus).toHaveBeenCalledWith(201);
      expect(responseJson).toHaveBeenCalledWith({ project: mockProject });
    });

    it("should successfully create project with isPublished and publishedLink", async () => {
      mockRequest.body = {
        personaId: 1,
        rawInputText: "Publish ready video",
        isPublished: true,
        publishedLink: " https://youtu.be/test1234 ",
      };

      const mockProject = {
        id: 15,
        personaId: 1,
        rawInputText: "Publish ready video",
        status: "PENDING",
        isPublished: true,
        publishedLink: "https://youtu.be/test1234",
      };

      (pipelineService.createProject as jest.Mock).mockResolvedValue(mockProject);

      await projectController.createProject(mockRequest as Request, mockResponse as Response);

      expect(pipelineService.createProject).toHaveBeenCalledWith(1, "Publish ready video", undefined, undefined, undefined, undefined, true, "https://youtu.be/test1234", 1);
      expect(responseStatus).toHaveBeenCalledWith(201);
      expect(responseJson).toHaveBeenCalledWith({ project: mockProject });
    });

    it("should return 400 if invalid publishedLink is provided in createProject", async () => {
      mockRequest.body = {
        personaId: 1,
        rawInputText: "Publish ready video",
        publishedLink: "   ",
      };

      await projectController.createProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Invalid field: publishedLink must be a non-empty string",
        statusCode: 400,
      });
    });

    it("should return 400 if invalid isPublished is provided", async () => {
      mockRequest.body = {
        personaId: 1,
        rawInputText: "AI video",
        isPublished: "yes",
      };

      await projectController.createProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Invalid field: isPublished must be a boolean",
        statusCode: 400,
      });
    });

    it("should return 400 if invalid type is provided", async () => {
      mockRequest.body = {
        personaId: 1,
        rawInputText: "AI video",
        type: "INVALID_TYPE",
      };

      await projectController.createProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: `Invalid field: type must be one of ${Object.values(ProjectType).join(", ")}`,
        statusCode: 400,
      });
    });

    it("should return 400 if invalid language is provided", async () => {
      mockRequest.body = {
        personaId: 1,
        rawInputText: "AI video",
        language: "FRENCH",
      };

      await projectController.createProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Invalid field: language must be one of ENGLISH, GERMAN, SPANISH",
        statusCode: 400,
      });
    });

    it("should return 400 if neither rawInputText nor generatedScript is provided", async () => {
      mockRequest.body = {
        personaId: 1,
      };

      await projectController.createProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Missing required field: either rawInputText or generatedScript must be provided",
        statusCode: 400,
      });
    });

    it("should return 400 if personaId is missing", async () => {
      mockRequest.body = {
        rawInputText: "AI revolution",
      };

      await projectController.createProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Missing or invalid required field: personaId (number)",
        statusCode: 400,
      });
    });

    it("should return 400 if roughLengthInMins is invalid", async () => {
      mockRequest.body = {
        personaId: 1,
        rawInputText: "AI revolution",
        roughLengthInMins: -1,
      };

      await projectController.createProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Invalid field: roughLengthInMins must be a positive number",
        statusCode: 400,
      });
    });
  });

  describe("updateProject", () => {
    it("should successfully update project with isPublished and publishedLink", async () => {
      mockRequest.params = { id: "10" };
      mockRequest.body = {
        isPublished: true,
        publishedLink: " https://youtu.be/updated123 ",
      };

      const mockUpdatedProject = {
        id: 10,
        isPublished: true,
        publishedLink: "https://youtu.be/updated123",
      };

      (pipelineService.updateProject as jest.Mock).mockResolvedValue(mockUpdatedProject);

      await projectController.updateProject(mockRequest as Request, mockResponse as Response);

      expect(pipelineService.updateProject).toHaveBeenCalledWith(10, 1, {
        isPublished: true,
        publishedLink: "https://youtu.be/updated123",
      });
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith({ project: mockUpdatedProject });
    });

    it("should successfully allow setting publishedLink to null", async () => {
      mockRequest.params = { id: "10" };
      mockRequest.body = {
        publishedLink: null,
      };

      const mockUpdatedProject = {
        id: 10,
        publishedLink: null,
      };

      (pipelineService.updateProject as jest.Mock).mockResolvedValue(mockUpdatedProject);

      await projectController.updateProject(mockRequest as Request, mockResponse as Response);

      expect(pipelineService.updateProject).toHaveBeenCalledWith(10, 1, {
        publishedLink: null,
      });
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith({ project: mockUpdatedProject });
    });

    it("should return 400 if invalid project ID is provided", async () => {
      mockRequest.params = { id: "abc" };
      mockRequest.body = { isPublished: true };

      await projectController.updateProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Invalid project ID",
        statusCode: 400,
      });
    });

    it("should return 400 if neither isPublished nor publishedLink is provided", async () => {
      mockRequest.params = { id: "10" };
      mockRequest.body = {};

      await projectController.updateProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "At least one field (isPublished or publishedLink) must be provided",
        statusCode: 400,
      });
    });

    it("should return 400 if invalid isPublished is provided", async () => {
      mockRequest.params = { id: "10" };
      mockRequest.body = { isPublished: "yes" };

      await projectController.updateProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Invalid field: isPublished must be a boolean",
        statusCode: 400,
      });
    });

    it("should return 400 if invalid publishedLink type is provided", async () => {
      mockRequest.params = { id: "10" };
      mockRequest.body = { publishedLink: 12345 };

      await projectController.updateProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Invalid field: publishedLink must be a string or null",
        statusCode: 400,
      });
    });

    it("should return 404 if project is not found", async () => {
      mockRequest.params = { id: "999" };
      mockRequest.body = { isPublished: true };

      (pipelineService.updateProject as jest.Mock).mockRejectedValue(new Error("Video project with ID 999 not found"));

      await projectController.updateProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(404);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Not Found",
        message: "Video project with ID 999 not found",
        statusCode: 404,
      });
    });
  });

  describe("deleteProject", () => {
    it("should successfully delete project and return 200 with deleted project", async () => {
      mockRequest.params = { id: "10" };
      const mockDeletedProject = { id: 10, personaId: 1 };
      (pipelineService.deleteProject as jest.Mock).mockResolvedValue(mockDeletedProject);

      await projectController.deleteProject(mockRequest as Request, mockResponse as Response);

      expect(pipelineService.deleteProject).toHaveBeenCalledWith(10, 1);
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith({ project: mockDeletedProject });
    });

    it("should return 400 for invalid project ID", async () => {
      mockRequest.params = { id: "abc" };

      await projectController.deleteProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Invalid project ID",
        statusCode: 400,
      });
    });

    it("should return 404 if project is not found", async () => {
      mockRequest.params = { id: "999" };
      (pipelineService.deleteProject as jest.Mock).mockRejectedValue(new Error("Video project with ID 999 not found"));

      await projectController.deleteProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(404);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Not Found",
        message: "Video project with ID 999 not found",
        statusCode: 404,
      });
    });
  });

  describe("listProjects", () => {
    it("should return 200 with paginated projects list", async () => {
      const mockResult = {
        data: [{ id: 1, rawInputText: "Sample", status: "COMPLETED" }],
        pagination: { page: 1, limit: 10, totalCount: 1, totalPages: 1, hasNextPage: false, hasPrevPage: false },
      };
      mockRequest.user = { id: 1, email: "admin@test.com", name: "Admin", teamId: 1, isEnabled: true, isVerified: true, phoneNumber: null };
      mockRequest.query = { page: "1", limit: "10" };

      (pipelineService.listProjects as jest.Mock).mockResolvedValue(mockResult);

      await projectController.listProjects(mockRequest as Request, mockResponse as Response);

      expect(pipelineService.listProjects).toHaveBeenCalledWith(1, expect.objectContaining({ page: 1, limit: 10 }));
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith(mockResult);
    });
  });

  describe("listVideoParts", () => {
    it("should return 200 with paginated video parts list", async () => {
      const mockResult = {
        data: [{ id: 10, projectId: 1, sequenceNumber: 1, partText: "Hello" }],
        pagination: { page: 1, limit: 10, totalCount: 1, totalPages: 1, hasNextPage: false, hasPrevPage: false },
      };
      mockRequest.query = { page: "1", limit: "10" };

      (pipelineService.listVideoParts as jest.Mock).mockResolvedValue(mockResult);

      await projectController.listVideoParts(mockRequest as Request, mockResponse as Response);

      expect(pipelineService.listVideoParts).toHaveBeenCalledWith(undefined, 1, expect.objectContaining({ page: 1, limit: 10 }));
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith(mockResult);
    });

    it("should pass videoProjectId filter if provided", async () => {
      mockRequest.query = { videoProjectId: "5" };
      const mockList = [{ id: 10, projectId: 5, sequenceNumber: 1 }];
      (pipelineService.listVideoParts as jest.Mock).mockResolvedValue(mockList);

      await projectController.listVideoParts(mockRequest as Request, mockResponse as Response);

      expect(pipelineService.listVideoParts).toHaveBeenCalledWith(5, 1, expect.objectContaining({ page: 1, limit: 10 }));
      expect(responseStatus).toHaveBeenCalledWith(200);
    });

    it("should return 400 for invalid videoProjectId", async () => {
      mockRequest.query = { videoProjectId: "abc" };

      await projectController.listVideoParts(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Bad Request", message: "Invalid videoProjectId: must be a positive integer" })
      );
    });

    it("should return 404 if project is not found in team", async () => {
      mockRequest.query = { videoProjectId: "99" };
      (pipelineService.listVideoParts as jest.Mock).mockRejectedValue(new Error("Video project with ID 99 not found in this team"));

      await projectController.listVideoParts(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(404);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Not Found", message: "Video project with ID 99 not found in this team" })
      );
    });
  });

  describe("getVideoPart", () => {
    it("should return 200 with video part on success", async () => {
      mockRequest.params = { id: "10" };
      const mockPart = { id: 10, projectId: 1, sequenceNumber: 1, partText: "Part 1" };
      (pipelineService.getVideoPart as jest.Mock).mockResolvedValue(mockPart);

      await projectController.getVideoPart(mockRequest as Request, mockResponse as Response);

      expect(pipelineService.getVideoPart).toHaveBeenCalledWith(10, 1);
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith({ videoPart: mockPart });
    });

    it("should return 400 for invalid video part ID", async () => {
      mockRequest.params = { id: "invalid" };

      await projectController.getVideoPart(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Bad Request", message: "Invalid video part ID" })
      );
    });

    it("should return 404 if video part is not found", async () => {
      mockRequest.params = { id: "999" };
      (pipelineService.getVideoPart as jest.Mock).mockResolvedValue(null);

      await projectController.getVideoPart(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(404);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Not Found", message: "Video part not found" })
      );
    });
  });

  describe("listVideoPartAssets", () => {
    it("should return 200 with paginated video part assets list", async () => {
      const mockResult = {
        data: [{ id: 1, projectId: 1, videoPartId: 10, assetType: "IMAGE" }],
        pagination: { page: 1, limit: 10, totalCount: 1, totalPages: 1, hasNextPage: false, hasPrevPage: false },
      };
      mockRequest.query = { page: "1", limit: "10" };

      (pipelineService.listVideoPartAssets as jest.Mock).mockResolvedValue(mockResult);

      await projectController.listVideoPartAssets(mockRequest as Request, mockResponse as Response);

      expect(pipelineService.listVideoPartAssets).toHaveBeenCalledWith(undefined, undefined, 1, expect.objectContaining({ page: 1, limit: 10 }));
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith(mockResult);
    });

    it("should pass videoProjectId and videoPartId filters if provided", async () => {
      mockRequest.query = { videoProjectId: "5", videoPartId: "12" };
      (pipelineService.listVideoPartAssets as jest.Mock).mockResolvedValue([]);

      await projectController.listVideoPartAssets(mockRequest as Request, mockResponse as Response);

      expect(pipelineService.listVideoPartAssets).toHaveBeenCalledWith(5, 12, 1, expect.objectContaining({ page: 1, limit: 10 }));
      expect(responseStatus).toHaveBeenCalledWith(200);
    });

    it("should return 400 for invalid videoPartId", async () => {
      mockRequest.query = { videoPartId: "invalid" };

      await projectController.listVideoPartAssets(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Bad Request", message: "Invalid videoPartId: must be a positive integer" })
      );
    });

    it("should return 404 if project/part not found", async () => {
      mockRequest.query = { videoProjectId: "99" };
      (pipelineService.listVideoPartAssets as jest.Mock).mockRejectedValue(new Error("Video project with ID 99 not found in this team"));

      await projectController.listVideoPartAssets(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(404);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Not Found" })
      );
    });
  });

  describe("getVideoPartAsset", () => {
    it("should return 200 with video part asset on success", async () => {
      mockRequest.params = { id: "25" };
      const mockAsset = { id: 25, projectId: 1, videoPartId: 10, assetType: "IMAGE" };
      (pipelineService.getVideoPartAsset as jest.Mock).mockResolvedValue(mockAsset);

      await projectController.getVideoPartAsset(mockRequest as Request, mockResponse as Response);

      expect(pipelineService.getVideoPartAsset).toHaveBeenCalledWith(25, 1);
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith({ videoPartAsset: mockAsset });
    });

    it("should return 400 for invalid video part asset ID", async () => {
      mockRequest.params = { id: "invalid" };

      await projectController.getVideoPartAsset(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Bad Request", message: "Invalid video part asset ID" })
      );
    });

    it("should return 404 if video part asset is not found", async () => {
      mockRequest.params = { id: "999" };
      (pipelineService.getVideoPartAsset as jest.Mock).mockResolvedValue(null);

      await projectController.getVideoPartAsset(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(404);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Not Found", message: "Video part asset not found" })
      );
    });
  });

  describe("listScriptIterationLogs", () => {
    it("should return 200 with paginated script iteration logs list", async () => {
      const mockResult = {
        data: [{ id: 1, projectId: 1, attemptNumber: 1, verdict: "PASS" }],
        pagination: { page: 1, limit: 10, totalCount: 1, totalPages: 1, hasNextPage: false, hasPrevPage: false },
      };
      mockRequest.query = { page: "1", limit: "10" };

      (pipelineService.listScriptIterationLogs as jest.Mock).mockResolvedValue(mockResult);

      await projectController.listScriptIterationLogs(mockRequest as Request, mockResponse as Response);

      expect(pipelineService.listScriptIterationLogs).toHaveBeenCalledWith(undefined, 1, expect.objectContaining({ page: 1, limit: 10 }));
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith(mockResult);
    });

    it("should pass videoProjectId filter if provided", async () => {
      mockRequest.query = { videoProjectId: "5" };
      (pipelineService.listScriptIterationLogs as jest.Mock).mockResolvedValue([]);

      await projectController.listScriptIterationLogs(mockRequest as Request, mockResponse as Response);

      expect(pipelineService.listScriptIterationLogs).toHaveBeenCalledWith(5, 1, expect.objectContaining({ page: 1, limit: 10 }));
      expect(responseStatus).toHaveBeenCalledWith(200);
    });

    it("should return 404 if project is not found in team", async () => {
      mockRequest.query = { videoProjectId: "99" };
      (pipelineService.listScriptIterationLogs as jest.Mock).mockRejectedValue(new Error("Video project with ID 99 not found in this team"));

      await projectController.listScriptIterationLogs(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(404);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Not Found" })
      );
    });
  });

  describe("getScriptIterationLog", () => {
    it("should return 200 with script iteration log on success", async () => {
      mockRequest.params = { id: "1" };
      const mockLog = { id: 1, projectId: 1, attemptNumber: 1, verdict: "PASS" };
      (pipelineService.getScriptIterationLog as jest.Mock).mockResolvedValue(mockLog);

      await projectController.getScriptIterationLog(mockRequest as Request, mockResponse as Response);

      expect(pipelineService.getScriptIterationLog).toHaveBeenCalledWith(1, 1);
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith({ scriptIterationLog: mockLog });
    });

    it("should return 400 for invalid script iteration log ID", async () => {
      mockRequest.params = { id: "invalid" };

      await projectController.getScriptIterationLog(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Bad Request", message: "Invalid script iteration log ID" })
      );
    });

    it("should return 404 if script iteration log is not found", async () => {
      mockRequest.params = { id: "999" };
      (pipelineService.getScriptIterationLog as jest.Mock).mockResolvedValue(null);

      await projectController.getScriptIterationLog(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(404);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Not Found", message: "Script iteration log not found" })
      );
    });
  });

  describe("uploadProject", () => {
    it("should return 200 with upload result on success", async () => {
      mockRequest.params = { id: "10" };
      mockRequest.body = {
        platform: "YOUTUBE",
        uploadType: "DRAFT",
        customTitle: "My Project Video",
      };

      const mockResult = {
        videoId: "yt_123",
        youtubeUrl: "https://youtu.be/yt_123",
        youtubeStudioUrl: "https://studio.youtube.com/video/yt_123/edit",
        privacyStatus: "private",
      };

      (pipelineService.uploadProject as jest.Mock).mockResolvedValue(mockResult);

      await projectController.uploadProject(mockRequest as Request, mockResponse as Response);

      expect(pipelineService.uploadProject).toHaveBeenCalledWith(10, 1, mockRequest.body);
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith({
        message: "Project uploaded successfully",
        result: mockResult,
      });
    });

    it("should return 400 for invalid project ID", async () => {
      mockRequest.params = { id: "invalid" };

      await projectController.uploadProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Bad Request", message: "Invalid project ID: must be a positive integer" })
      );
    });

    it("should return 404 if project is not found", async () => {
      mockRequest.params = { id: "99" };
      (pipelineService.uploadProject as jest.Mock).mockRejectedValue(new Error("Video project #99 not found in this team"));

      await projectController.uploadProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(404);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Not Found", message: "Video project #99 not found in this team" })
      );
    });

    it("should return 400 if project is not COMPLETED", async () => {
      mockRequest.params = { id: "10" };
      (pipelineService.uploadProject as jest.Mock).mockRejectedValue(new Error("Project #10 is currently in 'PENDING' status. Only COMPLETED projects can be uploaded."));

      await projectController.uploadProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Bad Request" })
      );
    });

    it("should return 409 if project is currently being uploaded", async () => {
      mockRequest.params = { id: "10" };
      (pipelineService.uploadProject as jest.Mock).mockRejectedValue(new Error("Project #10 is currently being uploaded."));

      await projectController.uploadProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(409);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Conflict" })
      );
    });
  });
});

