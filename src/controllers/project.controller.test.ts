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
});

