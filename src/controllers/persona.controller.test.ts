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
        error: "Invalid field: characterSheetPath must be a string if provided",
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
        error: "Invalid field: headPicturePath must be a string if provided",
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
        error: "Invalid field: writingDnaPath must be a string if provided",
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
        error: "Invalid field: visualDnaPath must be a string if provided",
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
        error: "Invalid field: scriptPromptPath must be a string if provided",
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
        error: "Invalid field: videoPromptPath must be a string if provided",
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
        error: "Invalid field: scriptJudgePath must be a string if provided",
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
      expect(responseJson).toHaveBeenCalledWith({ error: "Invalid persona ID" });
    });

    it("should return 404 if persona not found", async () => {
      mockRequest.params = { id: "99" };
      (personaService.deletePersona as jest.Mock).mockRejectedValue(new Error("Persona with ID 99 not found"));

      await personaController.deletePersona(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(404);
      expect(responseJson).toHaveBeenCalledWith({ error: "Persona with ID 99 not found" });
    });
  });
});
