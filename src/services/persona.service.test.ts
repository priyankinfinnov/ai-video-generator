import { personaService } from "./persona.service";
import { prisma } from "../config/db";

jest.mock("../config/db", () => ({
  prisma: {
    persona: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      count: jest.fn(),
    },
  },
}));

describe("PersonaService", () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  describe("createPersona", () => {
    it("should create a persona with writingDnaPath, visualDnaPath, scriptPromptPath, videoPromptPath, and scriptJudgePath", async () => {
      const mockCreatedPersona = {
        id: 1,
        name: "Creator One",
        topics: ["AI", "Tech"],
        characterSheetPath: "/path/img1.png",
        headPicturePath: "/path/head.png",
        referenceAudioPath: "/path/audio.mp3",
        writingDnaPath: "/path/writing_dna.md",
        visualDnaPath: "/path/visual_dna.md",
        scriptPromptPath: "/path/script_prompt.md",
        videoPromptPath: "/path/video_prompt.md",
        scriptJudgePath: "/path/script_judge.md",
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      (prisma.persona.create as jest.Mock).mockResolvedValue(mockCreatedPersona);

      const result = await personaService.createPersona(
        "Creator One",
        ["AI", "Tech"],
        "/path/img1.png",
        "/path/head.png",
        "/path/audio.mp3",
        "/path/writing_dna.md",
        "/path/visual_dna.md",
        "/path/script_prompt.md",
        "/path/video_prompt.md",
        "/path/script_judge.md"
      );

      expect(prisma.persona.create).toHaveBeenCalledWith({
        data: {
          name: "Creator One",
          topics: ["AI", "Tech"],
          characterSheetPath: "/path/img1.png",
          headPicturePath: "/path/head.png",
          referenceAudioPath: "/path/audio.mp3",
          writingDnaPath: "/path/writing_dna.md",
          visualDnaPath: "/path/visual_dna.md",
          scriptPromptPath: "/path/script_prompt.md",
          videoPromptPath: "/path/video_prompt.md",
          scriptJudgePath: "/path/script_judge.md",
          teamId: 1,
        },
      });

      expect(result).toEqual(mockCreatedPersona);
    });

    it("should default characterSheetPath, headPicturePath, writingDnaPath, visualDnaPath, scriptPromptPath, videoPromptPath, and scriptJudgePath to null when omitted", async () => {
      const mockCreatedPersona = {
        id: 2,
        name: "Creator Two",
        topics: ["Coding"],
        characterSheetPath: null,
        headPicturePath: null,
        referenceAudioPath: null,
        writingDnaPath: null,
        visualDnaPath: null,
        scriptPromptPath: null,
        videoPromptPath: null,
        scriptJudgePath: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      (prisma.persona.create as jest.Mock).mockResolvedValue(mockCreatedPersona);

      const result = await personaService.createPersona(
        "Creator Two",
        ["Coding"]
      );

      expect(prisma.persona.create).toHaveBeenCalledWith({
        data: {
          name: "Creator Two",
          topics: ["Coding"],
          characterSheetPath: null,
          headPicturePath: null,
          referenceAudioPath: null,
          writingDnaPath: null,
          visualDnaPath: null,
          scriptPromptPath: null,
          videoPromptPath: null,
          scriptJudgePath: null,
          teamId: 1,
        },
      });

      expect(result).toEqual(mockCreatedPersona);
    });
  });

  describe("getPersonaById", () => {
    it("should return persona by ID", async () => {
      const mockPersona = {
        id: 1,
        name: "Creator One",
        topics: ["AI"],
        characterSheetPath: null,
        headPicturePath: null,
        referenceAudioPath: null,
        writingDnaPath: "/path/writing.md",
        visualDnaPath: "/path/visual.md",
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      (prisma.persona.findUnique as jest.Mock).mockResolvedValue(mockPersona);

      const result = await personaService.getPersonaById(1);

      expect(prisma.persona.findUnique).toHaveBeenCalledWith({ where: { id: 1 } });
      expect(result).toEqual(mockPersona);
    });
  });

  describe("listPersonas", () => {
    it("should list all personas ordered by createdAt desc", async () => {
      const mockPersonas = [
        {
          id: 1,
          name: "Creator One",
          topics: ["AI"],
          characterSheetPath: null,
          headPicturePath: null,
          referenceAudioPath: null,
          writingDnaPath: "/path/writing.md",
          visualDnaPath: "/path/visual.md",
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ];

      (prisma.persona.findMany as jest.Mock).mockResolvedValue(mockPersonas);

      const result = await personaService.listPersonas();

      expect(prisma.persona.findMany).toHaveBeenCalledWith({
        orderBy: { createdAt: "desc" },
      });
      expect(result).toEqual(mockPersonas);
    });
  });

  describe("deletePersona", () => {
    it("should delete a persona when found in team", async () => {
      const mockPersona = { id: 1, name: "To Delete", teamId: 1 };
      (prisma.persona.findFirst as jest.Mock).mockResolvedValue(mockPersona);
      (prisma.persona.delete as jest.Mock).mockResolvedValue(mockPersona);

      const result = await personaService.deletePersona(1, 1);

      expect(prisma.persona.findFirst).toHaveBeenCalledWith({ where: { id: 1, teamId: 1 } });
      expect(prisma.persona.delete).toHaveBeenCalledWith({ where: { id: 1 } });
      expect(result).toEqual(mockPersona);
    });

    it("should throw error if persona to delete is not found", async () => {
      (prisma.persona.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(personaService.deletePersona(999, 1)).rejects.toThrow(
        "Persona with ID 999 not found in this team"
      );
    });
  });

  describe("updatePersona", () => {
    it("should successfully update persona fields scoped to team", async () => {
      const existingPersona = {
        id: 1,
        teamId: 1,
        name: "Old Name",
        topics: ["Old"],
        characterSheetPath: "/old_sheet.png",
        headPicturePath: "/old_head.png",
        referenceAudioPath: "/old_audio.mp3",
        writingDnaPath: "/old_writing.md",
        visualDnaPath: "/old_visual.md",
        scriptPromptPath: "/old_prompt.md",
        videoPromptPath: "/old_vid_prompt.md",
        scriptJudgePath: "/old_judge.md",
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const updatedPersona = {
        ...existingPersona,
        name: "Updated Name",
        topics: ["AI", "NextGen"],
        characterSheetPath: "/new_sheet.png",
      };

      (prisma.persona.findFirst as jest.Mock).mockResolvedValue(existingPersona);
      (prisma.persona.update as jest.Mock).mockResolvedValue(updatedPersona);

      const result = await personaService.updatePersona(1, 1, {
        name: " Updated Name ",
        topics: ["AI", "NextGen"],
        characterSheetPath: " /new_sheet.png ",
      });

      expect(prisma.persona.findFirst).toHaveBeenCalledWith({ where: { id: 1, teamId: 1 } });
      expect(prisma.persona.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: {
          name: "Updated Name",
          topics: ["AI", "NextGen"],
          characterSheetPath: "/new_sheet.png",
        },
      });
      expect(result).toEqual(updatedPersona);
    });

    it("should set path fields to null when null or empty string is provided", async () => {
      const existingPersona = { id: 2, teamId: 1, name: "Creator Two" };
      (prisma.persona.findFirst as jest.Mock).mockResolvedValue(existingPersona);
      (prisma.persona.update as jest.Mock).mockResolvedValue({
        ...existingPersona,
        headPicturePath: null,
        referenceAudioPath: null,
      });

      const result = await personaService.updatePersona(2, 1, {
        headPicturePath: null,
        referenceAudioPath: "   ",
      });

      expect(prisma.persona.update).toHaveBeenCalledWith({
        where: { id: 2 },
        data: {
          headPicturePath: null,
          referenceAudioPath: null,
        },
      });
      expect(result.headPicturePath).toBeNull();
    });

    it("should throw error if persona to update is not found", async () => {
      (prisma.persona.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(
        personaService.updatePersona(999, 1, { name: "Non-existent" })
      ).rejects.toThrow("Persona with ID 999 not found in this team");
    });

    it("should update persona when teamId is omitted", async () => {
      const existingPersona = { id: 3, name: "Unscoped Creator" };
      (prisma.persona.findUnique as jest.Mock).mockResolvedValue(existingPersona);
      (prisma.persona.update as jest.Mock).mockResolvedValue({
        ...existingPersona,
        name: "New Unscoped",
      });

      const result = await personaService.updatePersona(3, undefined, {
        name: "New Unscoped",
      });

      expect(prisma.persona.findUnique).toHaveBeenCalledWith({ where: { id: 3 } });
      expect(result.name).toBe("New Unscoped");
    });
  });
});
