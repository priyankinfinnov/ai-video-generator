import { Request, Response } from "express";
import { ProjectType, ProjectLanguage } from "@prisma/client";
import { pipelineService } from "../services/pipeline.service";
import { parsePagination, formatPaginatedResponse } from "../utils/pagination";
import { extractTeamId } from "../middlewares/team.middleware";

export class ProjectController {
  async createProject(req: Request, res: Response): Promise<void> {
    try {
      const { personaId, rawInputText, generatedScript, roughLengthInMins, type, language, isPublished, publishedLink } = req.body as {
        personaId?: number;
        rawInputText?: string;
        generatedScript?: string;
        roughLengthInMins?: number;
        type?: ProjectType;
        language?: ProjectLanguage;
        isPublished?: boolean;
        publishedLink?: string;
      };

      if (personaId === undefined || typeof personaId !== "number" || isNaN(personaId)) {
        res.status(400).json({ error: "Missing or invalid required field: personaId (number)" });
        return;
      }

      const hasRawInput = typeof rawInputText === "string" && rawInputText.trim() !== "";
      const hasGeneratedScript = typeof generatedScript === "string" && generatedScript.trim() !== "";

      if (!hasRawInput && !hasGeneratedScript) {
        res.status(400).json({ error: "Missing required field: either rawInputText or generatedScript must be provided" });
        return;
      }

      if (roughLengthInMins !== undefined && (typeof roughLengthInMins !== "number" || isNaN(roughLengthInMins) || roughLengthInMins <= 0)) {
        res.status(400).json({ error: "Invalid field: roughLengthInMins must be a positive number" });
        return;
      }

      if (type !== undefined && !Object.values(ProjectType).includes(type as ProjectType)) {
        res.status(400).json({ error: `Invalid field: type must be one of ${Object.values(ProjectType).join(", ")}` });
        return;
      }

      if (language !== undefined && !Object.values(ProjectLanguage).includes(language as ProjectLanguage)) {
        res.status(400).json({ error: `Invalid field: language must be one of ${Object.values(ProjectLanguage).join(", ")}` });
        return;
      }

      if (isPublished !== undefined && typeof isPublished !== "boolean") {
        res.status(400).json({ error: "Invalid field: isPublished must be a boolean" });
        return;
      }

      if (publishedLink !== undefined && (typeof publishedLink !== "string" || publishedLink.trim() === "")) {
        res.status(400).json({ error: "Invalid field: publishedLink must be a non-empty string" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        res.status(400).json({ error: "Missing or invalid required field: teamId (positive integer)" });
        return;
      }

      const project = await pipelineService.createProject(
        personaId,
        hasRawInput ? rawInputText.trim() : undefined,
        roughLengthInMins,
        hasGeneratedScript ? generatedScript.trim() : undefined,
        type,
        language,
        isPublished,
        publishedLink ? publishedLink.trim() : undefined,
        teamId
      );
      res.status(201).json({ project });
    } catch (error) {
      console.error("[ProjectController.createProject error]:", error);
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      if (errorMessage.includes("not found")) {
        res.status(404).json({ error: errorMessage });
        return;
      }
      res.status(500).json({
        error: "Failed to create video project",
        message: errorMessage
      });
    }
  }

  async listProjects(req: Request, res: Response): Promise<void> {
    try {
      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        res.status(400).json({ error: "Missing or invalid required field: teamId (positive integer)" });
        return;
      }

      const pagination = parsePagination(req.query as Record<string, unknown>);
      const result = await pipelineService.listProjects(teamId, pagination);

      if (Array.isArray(result)) {
        res.status(200).json(formatPaginatedResponse(result, result.length, pagination));
      } else {
        res.status(200).json(result);
      }
    } catch (error) {
      console.error("[ProjectController.listProjects error]:", error);
      res.status(500).json({ error: "Failed to list video projects" });
    }
  }

  async getProjectDetails(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id)) {
        res.status(400).json({ error: "Invalid project ID" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        res.status(400).json({ error: "Missing or invalid required field: teamId (positive integer)" });
        return;
      }

      const result = await pipelineService.getProjectDetails(id, teamId);
      if (!result.project) {
        res.status(404).json({ error: "Project not found" });
        return;
      }

      res.status(200).json(result);
    } catch (error) {
      console.error("[ProjectController.getProjectDetails error]:", error);
      res.status(500).json({ error: "Failed to retrieve project details" });
    }
  }

  async updateProject(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id)) {
        res.status(400).json({ error: "Invalid project ID" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        res.status(400).json({ error: "Missing or invalid required field: teamId (positive integer)" });
        return;
      }

      const { isPublished, publishedLink } = req.body as {
        isPublished?: boolean;
        publishedLink?: string | null;
      };

      if (isPublished === undefined && publishedLink === undefined) {
        res.status(400).json({ error: "At least one field (isPublished or publishedLink) must be provided" });
        return;
      }

      if (isPublished !== undefined && typeof isPublished !== "boolean") {
        res.status(400).json({ error: "Invalid field: isPublished must be a boolean" });
        return;
      }

      if (publishedLink !== undefined && publishedLink !== null && typeof publishedLink !== "string") {
        res.status(400).json({ error: "Invalid field: publishedLink must be a string or null" });
        return;
      }

      const updatedProject = await pipelineService.updateProject(id, teamId, {
        ...(isPublished !== undefined ? { isPublished } : {}),
        ...(publishedLink !== undefined ? { publishedLink: publishedLink === null ? null : publishedLink.trim() } : {}),
      });

      res.status(200).json({ project: updatedProject });
    } catch (error) {
      console.error("[ProjectController.updateProject error]:", error);
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      if (errorMessage.includes("not found")) {
        res.status(404).json({ error: errorMessage });
        return;
      }
      res.status(500).json({
        error: "Failed to update video project",
        message: errorMessage,
      });
    }
  }

  async deleteProject(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        res.status(400).json({ error: "Invalid project ID" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        res.status(400).json({ error: "Missing or invalid required field: teamId (positive integer)" });
        return;
      }

      const deleted = await pipelineService.deleteProject(id, teamId);
      res.status(200).json({ project: deleted });
    } catch (error) {
      console.error("[ProjectController.deleteProject error]:", error);
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      if (errorMessage.includes("not found")) {
        res.status(404).json({ error: errorMessage });
        return;
      }
      res.status(500).json({
        error: "Failed to delete video project",
        message: errorMessage,
      });
    }
  }
}

export const projectController = new ProjectController();
