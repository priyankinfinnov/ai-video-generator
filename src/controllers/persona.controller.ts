import { Request, Response } from "express";
import { personaService } from "../services/persona.service";
import { parsePagination, formatPaginatedResponse } from "../utils/pagination";
import { extractTeamId } from "../middlewares/team.middleware";
import { sendApiError } from "../utils/errors";

export class PersonaController {
  async createPersona(req: Request, res: Response): Promise<void> {
    try {
      const { name, topics, characterSheetPath, headPicturePath, referenceAudioPath, writingDnaPath, visualDnaPath, scriptPromptPath, videoPromptPath, scriptJudgePath } = req.body as {
        name?: string;
        topics?: string[];
        characterSheetPath?: string;
        headPicturePath?: string;
        referenceAudioPath?: string;
        writingDnaPath?: string;
        visualDnaPath?: string;
        scriptPromptPath?: string;
        videoPromptPath?: string;
        scriptJudgePath?: string;
      };

      if (!name || typeof name !== "string" || name.trim() === "") {
        sendApiError(res, 400, "Missing or invalid required field: name (string)", { error: "Bad Request" });
        return;
      }

      if (!topics || !Array.isArray(topics) || !topics.every((t) => typeof t === "string")) {
        sendApiError(res, 400, "Missing or invalid required field: topics (array of strings)", { error: "Bad Request" });
        return;
      }

      if (characterSheetPath !== undefined && typeof characterSheetPath !== "string") {
        sendApiError(res, 400, "Invalid field: characterSheetPath must be a string if provided", { error: "Bad Request" });
        return;
      }

      if (headPicturePath !== undefined && typeof headPicturePath !== "string") {
        sendApiError(res, 400, "Invalid field: headPicturePath must be a string if provided", { error: "Bad Request" });
        return;
      }

      if (referenceAudioPath !== undefined && typeof referenceAudioPath !== "string") {
        sendApiError(res, 400, "Invalid field: referenceAudioPath must be a string if provided", { error: "Bad Request" });
        return;
      }

      if (writingDnaPath !== undefined && typeof writingDnaPath !== "string") {
        sendApiError(res, 400, "Invalid field: writingDnaPath must be a string if provided", { error: "Bad Request" });
        return;
      }

      if (visualDnaPath !== undefined && typeof visualDnaPath !== "string") {
        sendApiError(res, 400, "Invalid field: visualDnaPath must be a string if provided", { error: "Bad Request" });
        return;
      }

      if (scriptPromptPath !== undefined && typeof scriptPromptPath !== "string") {
        sendApiError(res, 400, "Invalid field: scriptPromptPath must be a string if provided", { error: "Bad Request" });
        return;
      }

      if (videoPromptPath !== undefined && typeof videoPromptPath !== "string") {
        sendApiError(res, 400, "Invalid field: videoPromptPath must be a string if provided", { error: "Bad Request" });
        return;
      }

      if (scriptJudgePath !== undefined && typeof scriptJudgePath !== "string") {
        sendApiError(res, 400, "Invalid field: scriptJudgePath must be a string if provided", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
        return;
      }

      const persona = await personaService.createPersona(
        name.trim(),
        topics,
        characterSheetPath ? characterSheetPath.trim() : undefined,
        headPicturePath ? headPicturePath.trim() : undefined,
        referenceAudioPath ? referenceAudioPath.trim() : undefined,
        writingDnaPath ? writingDnaPath.trim() : undefined,
        visualDnaPath ? visualDnaPath.trim() : undefined,
        scriptPromptPath ? scriptPromptPath.trim() : undefined,
        videoPromptPath ? videoPromptPath.trim() : undefined,
        scriptJudgePath ? scriptJudgePath.trim() : undefined,
        teamId
      );
      res.status(201).json(persona);
    } catch (error) {
      console.error("[PersonaController.createPersona error]:", error);
      sendApiError(res, 500, "Failed to create persona", { error: "Internal Server Error" });
    }
  }

  async getPersonaById(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id)) {
        sendApiError(res, 400, "Invalid persona ID", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
        return;
      }

      const persona = await personaService.getPersonaById(id, teamId);
      if (!persona) {
        sendApiError(res, 404, "Persona not found", { error: "Not Found" });
        return;
      }

      res.status(200).json(persona);
    } catch (error) {
      console.error("[PersonaController.getPersonaById error]:", error);
      sendApiError(res, 500, "Failed to retrieve persona", { error: "Internal Server Error" });
    }
  }

  async listPersonas(req: Request, res: Response): Promise<void> {
    try {
      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
        return;
      }

      const pagination = parsePagination(req.query as Record<string, unknown>);
      const result = await personaService.listPersonas(teamId, pagination);

      if (Array.isArray(result)) {
        res.status(200).json(formatPaginatedResponse(result, result.length, pagination));
      } else {
        res.status(200).json(result);
      }
    } catch (error) {
      console.error("[PersonaController.listPersonas error]:", error);
      sendApiError(res, 500, "Failed to list personas", { error: "Internal Server Error" });
    }
  }

  async updatePersona(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        sendApiError(res, 400, "Invalid persona ID", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
        return;
      }

      const {
        name,
        topics,
        characterSheetPath,
        headPicturePath,
        referenceAudioPath,
        writingDnaPath,
        visualDnaPath,
        scriptPromptPath,
        videoPromptPath,
        scriptJudgePath,
      } = (req.body || {}) as {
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
      };

      if (
        name === undefined &&
        topics === undefined &&
        characterSheetPath === undefined &&
        headPicturePath === undefined &&
        referenceAudioPath === undefined &&
        writingDnaPath === undefined &&
        visualDnaPath === undefined &&
        scriptPromptPath === undefined &&
        videoPromptPath === undefined &&
        scriptJudgePath === undefined
      ) {
        sendApiError(res, 400, "At least one field must be provided to update", { error: "Bad Request" });
        return;
      }

      if (name !== undefined && (typeof name !== "string" || name.trim() === "")) {
        sendApiError(res, 400, "Invalid field: name must be a non-empty string if provided", { error: "Bad Request" });
        return;
      }

      if (
        topics !== undefined &&
        (!Array.isArray(topics) || topics.length === 0 || !topics.every((t) => typeof t === "string"))
      ) {
        sendApiError(res, 400, "Invalid field: topics must be a non-empty array of strings if provided", { error: "Bad Request" });
        return;
      }

      if (characterSheetPath !== undefined && characterSheetPath !== null && typeof characterSheetPath !== "string") {
        sendApiError(res, 400, "Invalid field: characterSheetPath must be a string or null if provided", { error: "Bad Request" });
        return;
      }

      if (headPicturePath !== undefined && headPicturePath !== null && typeof headPicturePath !== "string") {
        sendApiError(res, 400, "Invalid field: headPicturePath must be a string or null if provided", { error: "Bad Request" });
        return;
      }

      if (referenceAudioPath !== undefined && referenceAudioPath !== null && typeof referenceAudioPath !== "string") {
        sendApiError(res, 400, "Invalid field: referenceAudioPath must be a string or null if provided", { error: "Bad Request" });
        return;
      }

      if (writingDnaPath !== undefined && writingDnaPath !== null && typeof writingDnaPath !== "string") {
        sendApiError(res, 400, "Invalid field: writingDnaPath must be a string or null if provided", { error: "Bad Request" });
        return;
      }

      if (visualDnaPath !== undefined && visualDnaPath !== null && typeof visualDnaPath !== "string") {
        sendApiError(res, 400, "Invalid field: visualDnaPath must be a string or null if provided", { error: "Bad Request" });
        return;
      }

      if (scriptPromptPath !== undefined && scriptPromptPath !== null && typeof scriptPromptPath !== "string") {
        sendApiError(res, 400, "Invalid field: scriptPromptPath must be a string or null if provided", { error: "Bad Request" });
        return;
      }

      if (videoPromptPath !== undefined && videoPromptPath !== null && typeof videoPromptPath !== "string") {
        sendApiError(res, 400, "Invalid field: videoPromptPath must be a string or null if provided", { error: "Bad Request" });
        return;
      }

      if (scriptJudgePath !== undefined && scriptJudgePath !== null && typeof scriptJudgePath !== "string") {
        sendApiError(res, 400, "Invalid field: scriptJudgePath must be a string or null if provided", { error: "Bad Request" });
        return;
      }

      const sanitizeNullable = (val?: string | null) => {
        if (val === undefined) return undefined;
        if (val === null || val.trim() === "") return null;
        return val.trim();
      };

      const updatedPersona = await personaService.updatePersona(id, teamId, {
        ...(name !== undefined ? { name: name.trim() } : {}),
        ...(topics !== undefined ? { topics: topics.map((t) => t.trim()) } : {}),
        ...(characterSheetPath !== undefined ? { characterSheetPath: sanitizeNullable(characterSheetPath) } : {}),
        ...(headPicturePath !== undefined ? { headPicturePath: sanitizeNullable(headPicturePath) } : {}),
        ...(referenceAudioPath !== undefined ? { referenceAudioPath: sanitizeNullable(referenceAudioPath) } : {}),
        ...(writingDnaPath !== undefined ? { writingDnaPath: sanitizeNullable(writingDnaPath) } : {}),
        ...(visualDnaPath !== undefined ? { visualDnaPath: sanitizeNullable(visualDnaPath) } : {}),
        ...(scriptPromptPath !== undefined ? { scriptPromptPath: sanitizeNullable(scriptPromptPath) } : {}),
        ...(videoPromptPath !== undefined ? { videoPromptPath: sanitizeNullable(videoPromptPath) } : {}),
        ...(scriptJudgePath !== undefined ? { scriptJudgePath: sanitizeNullable(scriptJudgePath) } : {}),
      });

      res.status(200).json({ ...updatedPersona, persona: updatedPersona });
    } catch (error) {
      console.error("[PersonaController.updatePersona error]:", error);
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      if (errorMessage.includes("not found")) {
        sendApiError(res, 404, errorMessage, { error: "Not Found" });
        return;
      }
      sendApiError(res, 500, errorMessage, { error: "Internal Server Error" });
    }
  }

  async deletePersona(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id)) {
        sendApiError(res, 400, "Invalid persona ID", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
        return;
      }

      const deleted = await personaService.deletePersona(id, teamId);
      res.status(200).json({ persona: deleted });
    } catch (error) {
      console.error("[PersonaController.deletePersona error]:", error);
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      if (errorMessage.includes("not found")) {
        sendApiError(res, 404, errorMessage, { error: "Not Found" });
        return;
      }
      sendApiError(res, 500, errorMessage, { error: "Internal Server Error" });
    }
  }
}

export const personaController = new PersonaController();
