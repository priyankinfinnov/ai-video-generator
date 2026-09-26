import { prisma } from "../config/db";
import { Persona } from "@prisma/client";
import { formatPaginatedResponse, PaginationParams, PaginatedResponse } from "../utils/pagination";

export class PersonaService {
  /**
   * Creates a new creator persona for a specific team.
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
    scriptJudgePath?: string,
    teamId: number = 1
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
        teamId,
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
   * Lists all available personas, optionally scoped to a team and paginated.
   */
  async listPersonas(
    teamId?: number,
    pagination?: PaginationParams
  ): Promise<Persona[] | PaginatedResponse<Persona>> {
    if (!pagination) {
      if (teamId) {
        return prisma.persona.findMany({
          where: { teamId },
          orderBy: { createdAt: "desc" },
        });
      }
      return prisma.persona.findMany({
        orderBy: { createdAt: "desc" },
      });
    }

    const [totalCount, personas] = await Promise.all([
      teamId ? prisma.persona.count({ where: { teamId } }) : prisma.persona.count(),
      teamId
        ? prisma.persona.findMany({
            where: { teamId },
            skip: pagination.skip,
            take: pagination.take,
            orderBy: { createdAt: "desc" },
          })
        : prisma.persona.findMany({
            skip: pagination.skip,
            take: pagination.take,
            orderBy: { createdAt: "desc" },
          }),
    ]);

    return formatPaginatedResponse(personas, totalCount, pagination);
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
