import { Request, Response } from "express";
import { personaController } from "./persona.controller";
import { personaService } from "../services/persona.service";

jest.mock("../services/persona.service");

describe("PersonaController", () => {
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

  describe("createPersona", () => {
    it("should successfully create persona with writingDnaPath, visualDnaPath, scriptPromptPath, and videoPromptPath", async () => {
      mockRequest.body = {
        name: " Test Creator ",
        topics: ["AI", "Tech"],
        characterSheetPath: " /img.png ",
        headPicturePath: " /head.png ",
        referenceAudioPath: " /aud.mp3 ",
        writingDnaPath: " /writing_dna.md ",
        visualDnaPath: " /visual_dna.md ",
        scriptPromptPath: " /script_prompt.md ",
        videoPromptPath: " /video_prompt.md ",
        scriptJudgePath: " /script_judge.md ",
      };

      const mockPersona = {
        id: 1,
        name: "Test Creator",
        topics: ["AI", "Tech"],
        characterSheetPath: "/img.png",
        headPicturePath: "/head.png",
        referenceAudioPath: "/aud.mp3",
        writingDnaPath: "/writing_dna.md",
        visualDnaPath: "/visual_dna.md",
        scriptPromptPath: "/script_prompt.md",
        videoPromptPath: "/video_prompt.md",
        scriptJudgePath: "/script_judge.md",
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      (personaService.createPersona as jest.Mock).mockResolvedValue(mockPersona);

      await personaController.createPersona(mockRequest as Request, mockResponse as Response);

      expect(personaService.createPersona).toHaveBeenCalledWith(
        "Test Creator",
        ["AI", "Tech"],
        "/img.png",
        "/head.png",
        "/aud.mp3",
        "/writing_dna.md",
        "/visual_dna.md",
        "/script_prompt.md",
        "/video_prompt.md",
        "/script_judge.md",
        1
      );
      expect(responseStatus).toHaveBeenCalledWith(201);
      expect(responseJson).toHaveBeenCalledWith(mockPersona);
    });

    it("should return 400 if characterSheetPath is not a string", async () => {
      mockRequest.body = {
        name: "Test Creator",
        topics: ["AI"],
        characterSheetPath: 12345,
      };

      await personaController.createPersona(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Invalid field: characterSheetPath must be a string if provided",
        statusCode: 400,
      });
    });

    it("should return 400 if headPicturePath is not a string", async () => {
      mockRequest.body = {
        name: "Test Creator",
        topics: ["AI"],
        headPicturePath: 12345,
      };

      await personaController.createPersona(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Invalid field: headPicturePath must be a string if provided",
        statusCode: 400,
      });
    });

    it("should return 400 if writingDnaPath is not a string", async () => {
      mockRequest.body = {
        name: "Test Creator",
        topics: ["AI"],
        writingDnaPath: 12345,
      };

      await personaController.createPersona(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Invalid field: writingDnaPath must be a string if provided",
        statusCode: 400,
      });
    });

    it("should return 400 if visualDnaPath is not a string", async () => {
      mockRequest.body = {
        name: "Test Creator",
        topics: ["AI"],
        visualDnaPath: true,
      };

      await personaController.createPersona(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Invalid field: visualDnaPath must be a string if provided",
        statusCode: 400,
      });
    });

    it("should return 400 if scriptPromptPath is not a string", async () => {
      mockRequest.body = {
        name: "Test Creator",
        topics: ["AI"],
        scriptPromptPath: 999,
      };

      await personaController.createPersona(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Invalid field: scriptPromptPath must be a string if provided",
        statusCode: 400,
      });
    });

    it("should return 400 if videoPromptPath is not a string", async () => {
      mockRequest.body = {
        name: "Test Creator",
        topics: ["AI"],
        videoPromptPath: 888,
      };

      await personaController.createPersona(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Invalid field: videoPromptPath must be a string if provided",
        statusCode: 400,
      });
    });

    it("should return 400 if scriptJudgePath is not a string", async () => {
      mockRequest.body = {
        name: "Test Creator",
        topics: ["AI"],
        scriptJudgePath: 777,
      };

      await personaController.createPersona(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Invalid field: scriptJudgePath must be a string if provided",
        statusCode: 400,
      });
    });
  });

  describe("getPersonaById", () => {
    it("should return 200 with persona when found", async () => {
      mockRequest.params = { id: "1" };
      const mockPersona = { id: 1, name: "Test Creator", topics: [], characterSheetPath: null, headPicturePath: null };
      (personaService.getPersonaById as jest.Mock).mockResolvedValue(mockPersona);

      await personaController.getPersonaById(mockRequest as Request, mockResponse as Response);

      expect(personaService.getPersonaById).toHaveBeenCalledWith(1, 1);
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith(mockPersona);
    });
  });

  describe("listPersonas", () => {
    it("should return 200 with persona list", async () => {
      const mockPersonas = [{ id: 1, name: "Test Creator" }];
      (personaService.listPersonas as jest.Mock).mockResolvedValue(mockPersonas);

      await personaController.listPersonas(mockRequest as Request, mockResponse as Response);

      expect(personaService.listPersonas).toHaveBeenCalledWith(1, expect.objectContaining({ page: 1, limit: 10 }));
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({
          data: mockPersonas,
          pagination: expect.objectContaining({ page: 1, limit: 10, totalCount: 1 }),
        })
      );
    });
  });

  describe("deletePersona", () => {
    it("should return 200 with deleted persona on success", async () => {
      mockRequest.params = { id: "1" };
      const mockPersona = { id: 1, name: "Test Creator", topics: [] };
      (personaService.deletePersona as jest.Mock).mockResolvedValue(mockPersona);

      await personaController.deletePersona(mockRequest as Request, mockResponse as Response);

      expect(personaService.deletePersona).toHaveBeenCalledWith(1, 1);
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith({ persona: mockPersona });
    });

    it("should return 400 for invalid persona ID", async () => {
      mockRequest.params = { id: "invalid" };

      await personaController.deletePersona(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Invalid persona ID",
        statusCode: 400,
      });
    });

    it("should return 404 if persona not found", async () => {
      mockRequest.params = { id: "99" };
      (personaService.deletePersona as jest.Mock).mockRejectedValue(new Error("Persona with ID 99 not found"));

      await personaController.deletePersona(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(404);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Not Found",
        message: "Persona with ID 99 not found",
        statusCode: 404,
      });
    });
  });

  describe("updatePersona", () => {
    it("should successfully update persona with provided fields", async () => {
      mockRequest.params = { id: "1" };
      mockRequest.body = {
        name: " Updated Persona ",
        topics: ["AI", "Tech"],
        characterSheetPath: " /sheet.png ",
        headPicturePath: " /head.png ",
        referenceAudioPath: " /ref.mp3 ",
        writingDnaPath: " /dna.md ",
        visualDnaPath: " /vis.md ",
        scriptPromptPath: " /prompt.md ",
        videoPromptPath: " /vid.md ",
        scriptJudgePath: " /judge.md ",
      };

      const mockUpdated = {
        id: 1,
        teamId: 1,
        name: "Updated Persona",
        topics: ["AI", "Tech"],
        characterSheetPath: "/sheet.png",
        headPicturePath: "/head.png",
        referenceAudioPath: "/ref.mp3",
        writingDnaPath: "/dna.md",
        visualDnaPath: "/vis.md",
        scriptPromptPath: "/prompt.md",
        videoPromptPath: "/vid.md",
        scriptJudgePath: "/judge.md",
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      (personaService.updatePersona as jest.Mock).mockResolvedValue(mockUpdated);

      await personaController.updatePersona(mockRequest as Request, mockResponse as Response);

      expect(personaService.updatePersona).toHaveBeenCalledWith(1, 1, {
        name: "Updated Persona",
        topics: ["AI", "Tech"],
        characterSheetPath: "/sheet.png",
        headPicturePath: "/head.png",
        referenceAudioPath: "/ref.mp3",
        writingDnaPath: "/dna.md",
        visualDnaPath: "/vis.md",
        scriptPromptPath: "/prompt.md",
        videoPromptPath: "/vid.md",
        scriptJudgePath: "/judge.md",
      });
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 1,
          name: "Updated Persona",
          persona: mockUpdated,
        })
      );
    });

    it("should return 400 for invalid persona ID", async () => {
      mockRequest.params = { id: "not-a-number" };
      mockRequest.body = { name: "New Name" };

      await personaController.updatePersona(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Invalid persona ID",
        statusCode: 400,
      });
    });

    it("should return 400 when teamId is missing", async () => {
      mockRequest.params = { id: "1" };
      mockRequest.teamId = undefined;
      mockRequest.headers = {};
      mockRequest.body = { name: "New Name" };

      await personaController.updatePersona(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({
          error: "Bad Request",
          message: expect.stringContaining("teamId"),
          statusCode: 400,
        })
      );
    });

    it("should return 400 when no fields to update are provided", async () => {
      mockRequest.params = { id: "1" };
      mockRequest.body = {};

      await personaController.updatePersona(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "At least one field must be provided to update",
        statusCode: 400,
      });
    });

    it("should return 400 if name is empty string", async () => {
      mockRequest.params = { id: "1" };
      mockRequest.body = { name: "   " };

      await personaController.updatePersona(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Invalid field: name must be a non-empty string if provided",
        statusCode: 400,
      });
    });

    it("should return 400 if topics is empty array or invalid", async () => {
      mockRequest.params = { id: "1" };
      mockRequest.body = { topics: [] };

      await personaController.updatePersona(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Invalid field: topics must be a non-empty array of strings if provided",
        statusCode: 400,
      });
    });

    it("should return 400 if path field is not string or null", async () => {
      mockRequest.params = { id: "1" };
      mockRequest.body = { characterSheetPath: 12345 };

      await personaController.updatePersona(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Invalid field: characterSheetPath must be a string or null if provided",
        statusCode: 400,
      });
    });

    it("should return 404 when persona to update is not found", async () => {
      mockRequest.params = { id: "99" };
      mockRequest.body = { name: "New Name" };
      (personaService.updatePersona as jest.Mock).mockRejectedValue(
        new Error("Persona with ID 99 not found in this team")
      );

      await personaController.updatePersona(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(404);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Not Found",
        message: "Persona with ID 99 not found in this team",
        statusCode: 404,
      });
    });

    it("should return 500 when service throws unexpected error", async () => {
      mockRequest.params = { id: "1" };
      mockRequest.body = { name: "New Name" };
      (personaService.updatePersona as jest.Mock).mockRejectedValue(
        new Error("Database connection failure")
      );

      await personaController.updatePersona(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(500);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Internal Server Error",
        message: "Database connection failure",
        statusCode: 500,
      });
    });
  });
});
