import { Request, Response } from "express";
import { VideoProjectStatus } from "@prisma/client";
import { ProjectType, ProjectLanguage, UploadStatus } from "@prisma/client";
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

      let youtubeStatus: UploadStatus | undefined;
      if (req.query.youtubeStatus) {
        const upper = (req.query.youtubeStatus as string).toUpperCase();
        if (Object.values(UploadStatus).includes(upper as UploadStatus)) {
          youtubeStatus = upper as UploadStatus;
        }
      }

      let personaId: number | undefined;
      if (req.query.personaId) {
        const parsed = parseInt(req.query.personaId as string, 10);
        if (!isNaN(parsed) && parsed > 0) {
          personaId = parsed;
        }
      }

      const sortBy = typeof req.query.sortBy === "string" ? req.query.sortBy : undefined;
      const sortOrder = req.query.sortOrder === "asc" ? "asc" : "desc";

      const hasFilters = youtubeStatus !== undefined || personaId !== undefined;
      const hasSorting = sortBy !== undefined || req.query.sortOrder !== undefined;

      const pagination = parsePagination(req.query as Record<string, unknown>);
      const result = hasFilters || hasSorting
        ? await pipelineService.listProjects(
            teamId,
            pagination,
            hasFilters ? { youtubeStatus, personaId } : undefined,
            hasSorting ? { sortBy, sortOrder } : undefined
          )
        : await pipelineService.listProjects(teamId, pagination);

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

      const {
        isPublished,
        publishedLink,
        youtubeStatus,
        youtubeVideoId,
        youtubeUrl,
        youtubeStudioUrl,
        status,
      } = req.body as {
        isPublished?: boolean;
        publishedLink?: string | null;
        youtubeStatus?: UploadStatus | null;
        youtubeVideoId?: string | null;
        youtubeUrl?: string | null;
        youtubeStudioUrl?: string | null;
        status?: VideoProjectStatus;
      };

      if (
        isPublished === undefined &&
        publishedLink === undefined &&
        youtubeStatus === undefined &&
        youtubeVideoId === undefined &&
        youtubeUrl === undefined &&
        youtubeStudioUrl === undefined &&
        status === undefined
      ) {
        sendApiError(res, 400, "At least one mutable field must be provided", { error: "Bad Request" });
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
        ...(youtubeStatus !== undefined ? { youtubeStatus } : {}),
        ...(youtubeVideoId !== undefined ? { youtubeVideoId } : {}),
        ...(youtubeUrl !== undefined ? { youtubeUrl } : {}),
        ...(youtubeStudioUrl !== undefined ? { youtubeStudioUrl } : {}),
        ...(status !== undefined ? { status } : {}),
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

  async listVideoParts(req: Request, res: Response): Promise<void> {
    try {
      let videoProjectId: number | undefined = undefined;
      const rawVideoProjectId = req.query.videoProjectId ?? req.query.projectId;
      if (rawVideoProjectId !== undefined && rawVideoProjectId !== null && rawVideoProjectId !== "") {
        const parsed = parseInt(String(rawVideoProjectId), 10);
        if (isNaN(parsed) || parsed <= 0) {
          sendApiError(res, 400, "Invalid videoProjectId: must be a positive integer", { error: "Bad Request" });
          return;
        }
        videoProjectId = parsed;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
        return;
      }

      const pagination = parsePagination(req.query as Record<string, unknown>);
      const result = await pipelineService.listVideoParts(videoProjectId, teamId, pagination);

      if (Array.isArray(result)) {
        res.status(200).json(formatPaginatedResponse(result, result.length, pagination));
      } else {
        res.status(200).json(result);
      }
    } catch (error) {
      console.error("[ProjectController.listVideoParts error]:", error);
      const errorMessage = error instanceof Error ? error.message : "Failed to list video parts";
      if (errorMessage.includes("not found")) {
        sendApiError(res, 404, errorMessage, { error: "Not Found" });
        return;
      }
      sendApiError(res, 500, "Failed to list video parts", { error: "Internal Server Error" });
    }
  }

  async getVideoPart(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        sendApiError(res, 400, "Invalid video part ID", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
        return;
      }

      const videoPart = await pipelineService.getVideoPart(id, teamId);
      if (!videoPart) {
        sendApiError(res, 404, "Video part not found", { error: "Not Found" });
        return;
      }

      res.status(200).json({ videoPart });
    } catch (error) {
      console.error("[ProjectController.getVideoPart error]:", error);
      sendApiError(res, 500, "Failed to retrieve video part details", { error: "Internal Server Error" });
    }
  }

  async listVideoPartAssets(req: Request, res: Response): Promise<void> {
    try {
      let videoProjectId: number | undefined = undefined;
      const rawVideoProjectId = req.query.videoProjectId ?? req.query.projectId;
      if (rawVideoProjectId !== undefined && rawVideoProjectId !== null && rawVideoProjectId !== "") {
        const parsed = parseInt(String(rawVideoProjectId), 10);
        if (isNaN(parsed) || parsed <= 0) {
          sendApiError(res, 400, "Invalid videoProjectId: must be a positive integer", { error: "Bad Request" });
          return;
        }
        videoProjectId = parsed;
      }

      let videoPartId: number | undefined = undefined;
      if (req.query.videoPartId !== undefined && req.query.videoPartId !== null && req.query.videoPartId !== "") {
        const parsed = parseInt(String(req.query.videoPartId), 10);
        if (isNaN(parsed) || parsed <= 0) {
          sendApiError(res, 400, "Invalid videoPartId: must be a positive integer", { error: "Bad Request" });
          return;
        }
        videoPartId = parsed;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
        return;
      }

      const pagination = parsePagination(req.query as Record<string, unknown>);
      const result = await pipelineService.listVideoPartAssets(videoProjectId, videoPartId, teamId, pagination);

      if (Array.isArray(result)) {
        res.status(200).json(formatPaginatedResponse(result, result.length, pagination));
      } else {
        res.status(200).json(result);
      }
    } catch (error) {
      console.error("[ProjectController.listVideoPartAssets error]:", error);
      const errorMessage = error instanceof Error ? error.message : "Failed to list video part assets";
      if (errorMessage.includes("not found")) {
        sendApiError(res, 404, errorMessage, { error: "Not Found" });
        return;
      }
      sendApiError(res, 500, "Failed to list video part assets", { error: "Internal Server Error" });
    }
  }

  async getVideoPartAsset(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        sendApiError(res, 400, "Invalid video part asset ID", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
        return;
      }

      const videoPartAsset = await pipelineService.getVideoPartAsset(id, teamId);
      if (!videoPartAsset) {
        sendApiError(res, 404, "Video part asset not found", { error: "Not Found" });
        return;
      }

      res.status(200).json({ videoPartAsset });
    } catch (error) {
      console.error("[ProjectController.getVideoPartAsset error]:", error);
      sendApiError(res, 500, "Failed to retrieve video part asset details", { error: "Internal Server Error" });
    }
  }

  async listScriptIterationLogs(req: Request, res: Response): Promise<void> {
    try {
      let videoProjectId: number | undefined = undefined;
      const rawVideoProjectId = req.query.videoProjectId ?? req.query.projectId;
      if (rawVideoProjectId !== undefined && rawVideoProjectId !== null && rawVideoProjectId !== "") {
        const parsed = parseInt(String(rawVideoProjectId), 10);
        if (isNaN(parsed) || parsed <= 0) {
          sendApiError(res, 400, "Invalid videoProjectId: must be a positive integer", { error: "Bad Request" });
          return;
        }
        videoProjectId = parsed;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
        return;
      }

      const pagination = parsePagination(req.query as Record<string, unknown>);
      const result = await pipelineService.listScriptIterationLogs(videoProjectId, teamId, pagination);

      if (Array.isArray(result)) {
        res.status(200).json(formatPaginatedResponse(result, result.length, pagination));
      } else {
        res.status(200).json(result);
      }
    } catch (error) {
      console.error("[ProjectController.listScriptIterationLogs error]:", error);
      const errorMessage = error instanceof Error ? error.message : "Failed to list script iteration logs";
      if (errorMessage.includes("not found")) {
        sendApiError(res, 404, errorMessage, { error: "Not Found" });
        return;
      }
      sendApiError(res, 500, "Failed to list script iteration logs", { error: "Internal Server Error" });
    }
  }

  async getScriptIterationLog(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        sendApiError(res, 400, "Invalid script iteration log ID", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
        return;
      }

      const scriptIterationLog = await pipelineService.getScriptIterationLog(id, teamId);
      if (!scriptIterationLog) {
        sendApiError(res, 404, "Script iteration log not found", { error: "Not Found" });
        return;
      }

      res.status(200).json({ scriptIterationLog });
    } catch (error) {
      console.error("[ProjectController.getScriptIterationLog error]:", error);
      sendApiError(res, 500, "Failed to retrieve script iteration log details", { error: "Internal Server Error" });
    }
  }

  async uploadProject(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        sendApiError(res, 400, "Invalid project ID: must be a positive integer", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
        return;
      }

      const result = await pipelineService.uploadProject(id, teamId, req.body);
      res.status(200).json({
        message: "Project uploaded successfully",
        result,
      });
    } catch (error) {
      console.error("[ProjectController.uploadProject error]:", error);
      const errMsg = error instanceof Error ? error.message : "Failed to upload project";
      if (errMsg.includes("not found")) {
        sendApiError(res, 404, errMsg, { error: "Not Found" });
        return;
      }
      if (errMsg.includes("currently being uploaded")) {
        sendApiError(res, 409, errMsg, { error: "Conflict" });
        return;
      }
      if (
        errMsg.includes("Only COMPLETED") ||
        errMsg.includes("No connected") ||
        errMsg.includes("Platform") ||
        errMsg.includes("Invalid") ||
        errMsg.includes("No stitched")
      ) {
        sendApiError(res, 400, errMsg, { error: "Bad Request" });
        return;
      }
      sendApiError(res, 500, errMsg, { error: "Internal Server Error" });
    }
  }
}

export const projectController = new ProjectController();
