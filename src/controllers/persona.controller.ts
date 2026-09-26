import { Request, Response } from "express";
import { personaService } from "../services/persona.service";
import { parsePagination, formatPaginatedResponse } from "../utils/pagination";
import { extractTeamId } from "../middlewares/team.middleware";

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
        res.status(400).json({ error: "Missing or invalid required field: name (string)" });
        return;
      }

      if (!topics || !Array.isArray(topics) || !topics.every((t) => typeof t === "string")) {
        res.status(400).json({ error: "Missing or invalid required field: topics (array of strings)" });
        return;
      }

      if (characterSheetPath !== undefined && typeof characterSheetPath !== "string") {
        res.status(400).json({ error: "Invalid field: characterSheetPath must be a string if provided" });
        return;
      }

      if (headPicturePath !== undefined && typeof headPicturePath !== "string") {
        res.status(400).json({ error: "Invalid field: headPicturePath must be a string if provided" });
        return;
      }

      if (referenceAudioPath !== undefined && typeof referenceAudioPath !== "string") {
        res.status(400).json({ error: "Invalid field: referenceAudioPath must be a string if provided" });
        return;
      }

      if (writingDnaPath !== undefined && typeof writingDnaPath !== "string") {
        res.status(400).json({ error: "Invalid field: writingDnaPath must be a string if provided" });
        return;
      }

      if (visualDnaPath !== undefined && typeof visualDnaPath !== "string") {
        res.status(400).json({ error: "Invalid field: visualDnaPath must be a string if provided" });
        return;
      }

      if (scriptPromptPath !== undefined && typeof scriptPromptPath !== "string") {
        res.status(400).json({ error: "Invalid field: scriptPromptPath must be a string if provided" });
        return;
      }

      if (videoPromptPath !== undefined && typeof videoPromptPath !== "string") {
        res.status(400).json({ error: "Invalid field: videoPromptPath must be a string if provided" });
        return;
      }

      if (scriptJudgePath !== undefined && typeof scriptJudgePath !== "string") {
        res.status(400).json({ error: "Invalid field: scriptJudgePath must be a string if provided" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        res.status(400).json({ error: "Missing or invalid required field: teamId (positive integer)" });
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
      res.status(500).json({ error: "Failed to create persona" });
    }
  }

  async getPersonaById(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id)) {
        res.status(400).json({ error: "Invalid persona ID" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        res.status(400).json({ error: "Missing or invalid required field: teamId (positive integer)" });
        return;
      }

      const persona = await personaService.getPersonaById(id, teamId);
      if (!persona) {
        res.status(404).json({ error: "Persona not found" });
        return;
      }

      res.status(200).json(persona);
    } catch (error) {
      console.error("[PersonaController.getPersonaById error]:", error);
      res.status(500).json({ error: "Failed to retrieve persona" });
    }
  }

  async listPersonas(req: Request, res: Response): Promise<void> {
    try {
      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        res.status(400).json({ error: "Missing or invalid required field: teamId (positive integer)" });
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
      res.status(500).json({ error: "Failed to list personas" });
    }
  }

  async updatePersona(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        res.status(400).json({ error: "Invalid persona ID" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        res.status(400).json({ error: "Missing or invalid required field: teamId (positive integer)" });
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
        res.status(400).json({ error: "At least one field must be provided to update" });
        return;
      }

      if (name !== undefined && (typeof name !== "string" || name.trim() === "")) {
        res.status(400).json({ error: "Invalid field: name must be a non-empty string if provided" });
        return;
      }

      if (
        topics !== undefined &&
        (!Array.isArray(topics) || topics.length === 0 || !topics.every((t) => typeof t === "string"))
      ) {
        res.status(400).json({ error: "Invalid field: topics must be a non-empty array of strings if provided" });
        return;
      }

      if (characterSheetPath !== undefined && characterSheetPath !== null && typeof characterSheetPath !== "string") {
        res.status(400).json({ error: "Invalid field: characterSheetPath must be a string or null if provided" });
        return;
      }

      if (headPicturePath !== undefined && headPicturePath !== null && typeof headPicturePath !== "string") {
        res.status(400).json({ error: "Invalid field: headPicturePath must be a string or null if provided" });
        return;
      }

      if (referenceAudioPath !== undefined && referenceAudioPath !== null && typeof referenceAudioPath !== "string") {
        res.status(400).json({ error: "Invalid field: referenceAudioPath must be a string or null if provided" });
        return;
      }

      if (writingDnaPath !== undefined && writingDnaPath !== null && typeof writingDnaPath !== "string") {
        res.status(400).json({ error: "Invalid field: writingDnaPath must be a string or null if provided" });
        return;
      }

      if (visualDnaPath !== undefined && visualDnaPath !== null && typeof visualDnaPath !== "string") {
        res.status(400).json({ error: "Invalid field: visualDnaPath must be a string or null if provided" });
        return;
      }

      if (scriptPromptPath !== undefined && scriptPromptPath !== null && typeof scriptPromptPath !== "string") {
        res.status(400).json({ error: "Invalid field: scriptPromptPath must be a string or null if provided" });
        return;
      }

      if (videoPromptPath !== undefined && videoPromptPath !== null && typeof videoPromptPath !== "string") {
        res.status(400).json({ error: "Invalid field: videoPromptPath must be a string or null if provided" });
        return;
      }

      if (scriptJudgePath !== undefined && scriptJudgePath !== null && typeof scriptJudgePath !== "string") {
        res.status(400).json({ error: "Invalid field: scriptJudgePath must be a string or null if provided" });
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
        res.status(404).json({ error: errorMessage });
        return;
      }
      res.status(500).json({ error: "Failed to update persona", message: errorMessage });
    }
  }

  async deletePersona(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id)) {
        res.status(400).json({ error: "Invalid persona ID" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        res.status(400).json({ error: "Missing or invalid required field: teamId (positive integer)" });
        return;
      }

      const deleted = await personaService.deletePersona(id, teamId);
      res.status(200).json({ persona: deleted });
    } catch (error) {
      console.error("[PersonaController.deletePersona error]:", error);
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      if (errorMessage.includes("not found")) {
        res.status(404).json({ error: errorMessage });
        return;
      }
      res.status(500).json({ error: "Failed to delete persona", message: errorMessage });
    }
  }
}

export const personaController = new PersonaController();
