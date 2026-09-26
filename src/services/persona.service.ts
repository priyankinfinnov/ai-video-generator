import { prisma } from "../config/db";
import { Persona } from "@prisma/client";

export class PersonaService {
  /**
   * Creates a new creator persona.
   */
  async createPersona(
    name: string,
    topics: string[],
    characterSheetPath?: string,
    headPicturePath?: string,
    referenceAudioPath?: string,
    writingDnaPath?: string,
    visualDnaPath?: string,
    scriptPromptPath?: string,
    videoPromptPath?: string,
    scriptJudgePath?: string
  ): Promise<Persona> {
    return prisma.persona.create({
      data: {
        name,
        topics,
        characterSheetPath: characterSheetPath ?? null,
        headPicturePath: headPicturePath ?? null,
        referenceAudioPath: referenceAudioPath ?? null,
        writingDnaPath: writingDnaPath ?? null,
        visualDnaPath: visualDnaPath ?? null,
        scriptPromptPath: scriptPromptPath ?? null,
        videoPromptPath: videoPromptPath ?? null,
        scriptJudgePath: scriptJudgePath ?? null,
      },
    });
  }

  /**
   * Retrieves a persona by its database ID.
   */
  async getPersonaById(id: number): Promise<Persona | null> {
    return prisma.persona.findUnique({
      where: { id },
    });
  }

  /**
   * Lists all available personas.
   */
  async listPersonas(): Promise<Persona[]> {
    return prisma.persona.findMany({
      orderBy: { createdAt: "desc" },
    });
  }

  /**
   * Deletes a persona by its database ID.
   */
  async deletePersona(id: number): Promise<Persona> {
    const persona = await prisma.persona.findUnique({
      where: { id },
    });
    if (!persona) {
      throw new Error(`Persona with ID ${id} not found`);
    }
    return prisma.persona.delete({
      where: { id },
    });
  }
}

export const personaService = new PersonaService();
