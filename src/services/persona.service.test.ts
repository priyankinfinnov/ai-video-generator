import { personaService } from "./persona.service";
import { prisma } from "../config/db";

jest.mock("../config/db", () => ({
  prisma: {
    persona: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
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
});
