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
   * Retrieves a persona by its database ID, optionally scoped to a specific team.
   */
  async getPersonaById(id: number, teamId?: number): Promise<Persona | null> {
    if (teamId !== undefined) {
      return prisma.persona.findFirst({
        where: { id, teamId },
      });
    }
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
      if (teamId !== undefined) {
        return prisma.persona.findMany({
          where: { teamId },
          orderBy: { createdAt: "desc" },
        });
      }
      return prisma.persona.findMany({
        orderBy: { createdAt: "desc" },
      });
    }

    const where = teamId !== undefined ? { teamId } : undefined;

    const [totalCount, personas] = await Promise.all([
      prisma.persona.count({ where }),
      prisma.persona.findMany({
        where,
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return formatPaginatedResponse(personas, totalCount, pagination);
  }

  /**
   * Deletes a persona by its database ID, scoped to a specific team when provided.
   */
  async deletePersona(id: number, teamId?: number): Promise<Persona> {
    const persona = teamId !== undefined
      ? await prisma.persona.findFirst({ where: { id, teamId } })
      : await prisma.persona.findUnique({ where: { id } });

    if (!persona) {
      throw new Error(
        teamId !== undefined
          ? `Persona with ID ${id} not found in this team`
          : `Persona with ID ${id} not found`
      );
    }
    return prisma.persona.delete({
      where: { id },
    });
  }

  /**
   * Updates an existing creator persona by its database ID, scoped to a specific team when provided.
   */
  async updatePersona(
    id: number,
    teamId: number | undefined,
    data: UpdatePersonaInput
  ): Promise<Persona> {
    const persona = teamId !== undefined
      ? await prisma.persona.findFirst({ where: { id, teamId } })
      : await prisma.persona.findUnique({ where: { id } });

    if (!persona) {
      throw new Error(
        teamId !== undefined
          ? `Persona with ID ${id} not found in this team`
          : `Persona with ID ${id} not found`
      );
    }

    return prisma.persona.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name.trim() } : {}),
        ...(data.topics !== undefined ? { topics: data.topics } : {}),
        ...(data.characterSheetPath !== undefined
          ? {
              characterSheetPath:
                data.characterSheetPath === null || data.characterSheetPath.trim() === ""
                  ? null
                  : data.characterSheetPath.trim(),
            }
          : {}),
        ...(data.headPicturePath !== undefined
          ? {
              headPicturePath:
                data.headPicturePath === null || data.headPicturePath.trim() === ""
                  ? null
                  : data.headPicturePath.trim(),
            }
          : {}),
        ...(data.referenceAudioPath !== undefined
          ? {
              referenceAudioPath:
                data.referenceAudioPath === null || data.referenceAudioPath.trim() === ""
                  ? null
                  : data.referenceAudioPath.trim(),
            }
          : {}),
        ...(data.writingDnaPath !== undefined
          ? {
              writingDnaPath:
                data.writingDnaPath === null || data.writingDnaPath.trim() === ""
                  ? null
                  : data.writingDnaPath.trim(),
            }
          : {}),
        ...(data.visualDnaPath !== undefined
          ? {
              visualDnaPath:
                data.visualDnaPath === null || data.visualDnaPath.trim() === ""
                  ? null
                  : data.visualDnaPath.trim(),
            }
          : {}),
        ...(data.scriptPromptPath !== undefined
          ? {
              scriptPromptPath:
                data.scriptPromptPath === null || data.scriptPromptPath.trim() === ""
                  ? null
                  : data.scriptPromptPath.trim(),
            }
          : {}),
        ...(data.videoPromptPath !== undefined
          ? {
              videoPromptPath:
                data.videoPromptPath === null || data.videoPromptPath.trim() === ""
                  ? null
                  : data.videoPromptPath.trim(),
            }
          : {}),
        ...(data.scriptJudgePath !== undefined
          ? {
              scriptJudgePath:
                data.scriptJudgePath === null || data.scriptJudgePath.trim() === ""
                  ? null
                  : data.scriptJudgePath.trim(),
            }
          : {}),
      },
    });
  }
}

export interface UpdatePersonaInput {
  name?: string;
  topics?: string[];
  characterSheetPath?: string | null;
  headPicturePath?: string | null;
  referenceAudioPath?: string | null;
  writingDnaPath?: string | null;
  visualDnaPath?: string | null;
  scriptPromptPath?: string | null;
  videoPromptPath?: string | null;
  scriptJudgePath?: string | null;
}

export const personaService = new PersonaService();
