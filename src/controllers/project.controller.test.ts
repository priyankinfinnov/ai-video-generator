import { Request, Response } from "express";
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
    mockRequest = {};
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

      expect(pipelineService.createProject).toHaveBeenCalledWith(1, "AI and Future", 1.5, undefined);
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
      };

      (pipelineService.createProject as jest.Mock).mockResolvedValue(mockProject);

      await projectController.createProject(mockRequest as Request, mockResponse as Response);

      expect(pipelineService.createProject).toHaveBeenCalledWith(1, undefined, undefined, "Custom pre-written script lines.");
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
      };

      (pipelineService.createProject as jest.Mock).mockResolvedValue(mockProject);

      await projectController.createProject(mockRequest as Request, mockResponse as Response);

      expect(pipelineService.createProject).toHaveBeenCalledWith(1, "Topic summary", 2, "Pre-written script content.");
      expect(responseStatus).toHaveBeenCalledWith(201);
      expect(responseJson).toHaveBeenCalledWith({ project: mockProject });
    });

    it("should return 400 if neither rawInputText nor generatedScript is provided", async () => {
      mockRequest.body = {
        personaId: 1,
      };

      await projectController.createProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Missing required field: either rawInputText or generatedScript must be provided",
      });
    });

    it("should return 400 if personaId is missing", async () => {
      mockRequest.body = {
        rawInputText: "AI revolution",
      };

      await projectController.createProject(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Missing or invalid required field: personaId (number)",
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
        error: "Invalid field: roughLengthInMins must be a positive number",
      });
    });
  });
});
