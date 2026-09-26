import { Request, Response } from "express";
import { ProjectType, ProjectLanguage } from "@prisma/client";
import { pipelineService } from "../services/pipeline.service";
import { parsePagination, formatPaginatedResponse } from "../utils/pagination";
import { extractTeamId } from "../middlewares/team.middleware";
import { sendApiError } from "../utils/errors";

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
        sendApiError(res, 400, "Missing or invalid required field: personaId (number)", { error: "Bad Request" });
        return;
      }

      const hasRawInput = typeof rawInputText === "string" && rawInputText.trim() !== "";
      const hasGeneratedScript = typeof generatedScript === "string" && generatedScript.trim() !== "";

      if (!hasRawInput && !hasGeneratedScript) {
        sendApiError(res, 400, "Missing required field: either rawInputText or generatedScript must be provided", { error: "Bad Request" });
        return;
      }

      if (roughLengthInMins !== undefined && (typeof roughLengthInMins !== "number" || isNaN(roughLengthInMins) || roughLengthInMins <= 0)) {
        sendApiError(res, 400, "Invalid field: roughLengthInMins must be a positive number", { error: "Bad Request" });
        return;
      }

      if (type !== undefined && !Object.values(ProjectType).includes(type as ProjectType)) {
        sendApiError(res, 400, `Invalid field: type must be one of ${Object.values(ProjectType).join(", ")}`, { error: "Bad Request" });
        return;
      }

      if (language !== undefined && !Object.values(ProjectLanguage).includes(language as ProjectLanguage)) {
        sendApiError(res, 400, `Invalid field: language must be one of ${Object.values(ProjectLanguage).join(", ")}`, { error: "Bad Request" });
        return;
      }

      if (isPublished !== undefined && typeof isPublished !== "boolean") {
        sendApiError(res, 400, "Invalid field: isPublished must be a boolean", { error: "Bad Request" });
        return;
      }

      if (publishedLink !== undefined && (typeof publishedLink !== "string" || publishedLink.trim() === "")) {
        sendApiError(res, 400, "Invalid field: publishedLink must be a non-empty string", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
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
        sendApiError(res, 404, errorMessage, { error: "Not Found" });
        return;
      }
      sendApiError(res, 500, errorMessage, {
        error: "Failed to create video project",
      });
    }
  }

  async listProjects(req: Request, res: Response): Promise<void> {
    try {
      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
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
      sendApiError(res, 500, "Failed to list video projects", { error: "Internal Server Error" });
    }
  }

  async getProjectDetails(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id)) {
        sendApiError(res, 400, "Invalid project ID", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
        return;
      }

      const result = await pipelineService.getProjectDetails(id, teamId);
      if (!result.project) {
        sendApiError(res, 404, "Project not found", { error: "Not Found" });
        return;
      }

      res.status(200).json(result);
    } catch (error) {
      console.error("[ProjectController.getProjectDetails error]:", error);
      sendApiError(res, 500, "Failed to retrieve project details", { error: "Internal Server Error" });
    }
  }

  async updateProject(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id)) {
        sendApiError(res, 400, "Invalid project ID", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
        return;
      }

      const { isPublished, publishedLink } = req.body as {
        isPublished?: boolean;
        publishedLink?: string | null;
      };

      if (isPublished === undefined && publishedLink === undefined) {
        sendApiError(res, 400, "At least one field (isPublished or publishedLink) must be provided", { error: "Bad Request" });
        return;
      }

      if (isPublished !== undefined && typeof isPublished !== "boolean") {
        sendApiError(res, 400, "Invalid field: isPublished must be a boolean", { error: "Bad Request" });
        return;
      }

      if (publishedLink !== undefined && publishedLink !== null && typeof publishedLink !== "string") {
        sendApiError(res, 400, "Invalid field: publishedLink must be a string or null", { error: "Bad Request" });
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
        sendApiError(res, 404, errorMessage, { error: "Not Found" });
        return;
      }
      sendApiError(res, 500, errorMessage, {
        error: "Failed to update video project",
      });
    }
  }

  async deleteProject(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        sendApiError(res, 400, "Invalid project ID", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
        return;
      }

      const deleted = await pipelineService.deleteProject(id, teamId);
      res.status(200).json({ project: deleted });
    } catch (error) {
      console.error("[ProjectController.deleteProject error]:", error);
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      if (errorMessage.includes("not found")) {
        sendApiError(res, 404, errorMessage, { error: "Not Found" });
        return;
      }
      sendApiError(res, 500, errorMessage, {
        error: "Failed to delete video project",
      });
    }
  }
}

export const projectController = new ProjectController();
