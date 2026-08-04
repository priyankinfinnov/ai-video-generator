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
    it("should create a persona with writingDnaPath and visualDnaPath", async () => {
      const mockCreatedPersona = {
        id: 1,
        name: "Creator One",
        topics: ["AI", "Tech"],
        referenceImages: ["/path/img1.png"],
        referenceAudioPath: "/path/audio.mp3",
        writingDnaPath: "/path/writing_dna.md",
        visualDnaPath: "/path/visual_dna.md",
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      (prisma.persona.create as jest.Mock).mockResolvedValue(mockCreatedPersona);

      const result = await personaService.createPersona(
        "Creator One",
        ["AI", "Tech"],
        ["/path/img1.png"],
        "/path/audio.mp3",
        "/path/writing_dna.md",
        "/path/visual_dna.md"
      );

      expect(prisma.persona.create).toHaveBeenCalledWith({
        data: {
          name: "Creator One",
          topics: ["AI", "Tech"],
          referenceImages: ["/path/img1.png"],
          referenceAudioPath: "/path/audio.mp3",
          writingDnaPath: "/path/writing_dna.md",
          visualDnaPath: "/path/visual_dna.md",
        },
      });

      expect(result).toEqual(mockCreatedPersona);
    });

    it("should default writingDnaPath and visualDnaPath to null when omitted", async () => {
      const mockCreatedPersona = {
        id: 2,
        name: "Creator Two",
        topics: ["Coding"],
        referenceImages: [],
        referenceAudioPath: null,
        writingDnaPath: null,
        visualDnaPath: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      (prisma.persona.create as jest.Mock).mockResolvedValue(mockCreatedPersona);

      const result = await personaService.createPersona(
        "Creator Two",
        ["Coding"],
        []
      );

      expect(prisma.persona.create).toHaveBeenCalledWith({
        data: {
          name: "Creator Two",
          topics: ["Coding"],
          referenceImages: [],
          referenceAudioPath: null,
          writingDnaPath: null,
          visualDnaPath: null,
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
        referenceImages: [],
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
          referenceImages: [],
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
