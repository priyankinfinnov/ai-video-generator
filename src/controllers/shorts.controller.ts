import { Request, Response } from "express";
import { UploadStatus, ShortsProjectStatus } from "@prisma/client";
import { shortsService } from "../services/shorts.service";
import { parsePagination, formatPaginatedResponse } from "../utils/pagination";
import { extractTeamId } from "../middlewares/team.middleware";
import { sendApiError } from "../utils/errors";

export class ShortsController {
  async createShortsProject(req: Request, res: Response): Promise<void> {
    try {
      const { videoProjectId } = req.body as { videoProjectId?: number };

      if (videoProjectId === undefined || typeof videoProjectId !== "number" || isNaN(videoProjectId) || videoProjectId <= 0) {
        sendApiError(res, 400, "Missing or invalid required field: videoProjectId (positive number)", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
        return;
      }

      const shortsProject = await shortsService.createShortsProject(videoProjectId, teamId);
      res.status(201).json({ shortsProject });
    } catch (error) {
      console.error("[ShortsController.createShortsProject error]:", error);
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      if (errorMessage.includes("not found")) {
        sendApiError(res, 404, errorMessage, { error: "Not Found" });
        return;
      }
      sendApiError(res, 500, errorMessage, {
        error: "Internal Server Error",
      });
    }
  }

  async getShortsProject(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        sendApiError(res, 400, "Invalid shorts project ID", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
        return;
      }

      const shortsProject = await shortsService.getShortsProject(id, teamId);
      if (!shortsProject) {
        sendApiError(res, 404, "Shorts project not found", { error: "Not Found" });
        return;
      }

      res.status(200).json({ shortsProject });
    } catch (error) {
      console.error("[ShortsController.getShortsProject error]:", error);
      sendApiError(res, 500, "Failed to retrieve shorts project details", { error: "Internal Server Error" });
    }
  }

  async listShortsProjects(req: Request, res: Response): Promise<void> {
    try {
      let videoProjectId: number | undefined = undefined;
      if (req.query.videoProjectId) {
        const parsed = parseInt(req.query.videoProjectId as string, 10);
        if (!isNaN(parsed) && parsed > 0) {
          videoProjectId = parsed;
        }
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
        return;
      }

      const pagination = parsePagination(req.query as Record<string, unknown>);
      const result = await shortsService.listShortsProjects(videoProjectId, teamId, pagination);

      if (Array.isArray(result)) {
        res.status(200).json(formatPaginatedResponse(result, result.length, pagination));
      } else {
        res.status(200).json(result);
      }
    } catch (error) {
      console.error("[ShortsController.listShortsProjects error]:", error);
      const errorMessage = error instanceof Error ? error.message : "Failed to list shorts projects";
      if (errorMessage.includes("not found")) {
        sendApiError(res, 404, errorMessage, { error: "Not Found" });
        return;
      }
      sendApiError(res, 500, "Failed to list shorts projects", { error: "Internal Server Error" });
    }
  }

  async listShortsClips(req: Request, res: Response): Promise<void> {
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

      let shortsProjectId: number | undefined = undefined;
      if (req.query.shortsProjectId !== undefined && req.query.shortsProjectId !== null && req.query.shortsProjectId !== "") {
        const parsed = parseInt(String(req.query.shortsProjectId), 10);
        if (isNaN(parsed) || parsed <= 0) {
          sendApiError(res, 400, "Invalid shortsProjectId: must be a positive integer", { error: "Bad Request" });
          return;
        }
        shortsProjectId = parsed;
      }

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

      let instagramStatus: UploadStatus | undefined;
      if (req.query.instagramStatus) {
        const upper = (req.query.instagramStatus as string).toUpperCase();
        if (Object.values(UploadStatus).includes(upper as UploadStatus)) {
          instagramStatus = upper as UploadStatus;
        }
      }

      const sortBy = typeof req.query.sortBy === "string" ? req.query.sortBy : undefined;
      const sortOrder = req.query.sortOrder === "desc" ? "desc" : "asc";

      const hasFilters = youtubeStatus !== undefined || instagramStatus !== undefined;
      const hasSorting = sortBy !== undefined || req.query.sortOrder !== undefined;

      const pagination = parsePagination(req.query as Record<string, unknown>);
      const result = hasFilters || hasSorting
        ? await shortsService.listShortsClips(
            videoProjectId,
            shortsProjectId,
            teamId,
            pagination,
            hasFilters ? { youtubeStatus, instagramStatus } : undefined,
            hasSorting ? { sortBy, sortOrder } : undefined
          )
        : await shortsService.listShortsClips(videoProjectId, shortsProjectId, teamId, pagination);

      if (Array.isArray(result)) {
        res.status(200).json(formatPaginatedResponse(result, result.length, pagination));
      } else {
        res.status(200).json(result);
      }
    } catch (error) {
      console.error("[ShortsController.listShortsClips error]:", error);
      const errorMessage = error instanceof Error ? error.message : "Failed to list shorts clips";
      if (errorMessage.includes("not found")) {
        sendApiError(res, 404, errorMessage, { error: "Not Found" });
        return;
      }
      sendApiError(res, 500, "Failed to list shorts clips", { error: "Internal Server Error" });
    }
  }

  async getShortsClip(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        sendApiError(res, 400, "Invalid shorts clip ID", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
        return;
      }

      const shortsClip = await shortsService.getShortsClip(id, teamId);
      if (!shortsClip) {
        sendApiError(res, 404, "Shorts clip not found", { error: "Not Found" });
        return;
      }

      res.status(200).json({ shortsClip });
    } catch (error) {
      console.error("[ShortsController.getShortsClip error]:", error);
      sendApiError(res, 500, "Failed to retrieve shorts clip details", { error: "Internal Server Error" });
    }
  }

  async updateShortsClip(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        sendApiError(res, 400, "Invalid shorts clip ID", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
        return;
      }

      const {
        youtubeStatus,
        youtubeVideoId,
        youtubeUrl,
        instagramStatus,
        instagramMediaId,
        instagramUrl,
      } = req.body as {
        youtubeStatus?: UploadStatus | null;
        youtubeVideoId?: string | null;
        youtubeUrl?: string | null;
        instagramStatus?: UploadStatus | null;
        instagramMediaId?: string | null;
        instagramUrl?: string | null;
      };

      if (
        youtubeStatus === undefined &&
        youtubeVideoId === undefined &&
        youtubeUrl === undefined &&
        instagramStatus === undefined &&
        instagramMediaId === undefined &&
        instagramUrl === undefined
      ) {
        sendApiError(res, 400, "At least one field to update must be provided", { error: "Bad Request" });
        return;
      }

      const updated = await shortsService.updateShortsClip(id, teamId, {
        ...(youtubeStatus !== undefined ? { youtubeStatus } : {}),
        ...(youtubeVideoId !== undefined ? { youtubeVideoId } : {}),
        ...(youtubeUrl !== undefined ? { youtubeUrl } : {}),
        ...(instagramStatus !== undefined ? { instagramStatus } : {}),
        ...(instagramMediaId !== undefined ? { instagramMediaId } : {}),
        ...(instagramUrl !== undefined ? { instagramUrl } : {}),
      });

      res.status(200).json({ shortsClip: updated });
    } catch (error) {
      console.error("[ShortsController.updateShortsClip error]:", error);
      const errorMessage = error instanceof Error ? error.message : "Failed to update shorts clip";
      if (errorMessage.includes("not found")) {
        sendApiError(res, 404, errorMessage, { error: "Not Found" });
        return;
      }
      sendApiError(res, 500, errorMessage, { error: "Internal Server Error" });
    }
  }

  
  async updateShortsProject(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        sendApiError(res, 400, "Invalid shorts project ID", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
        return;
      }

      const { status, errorMessage } = req.body as {
        status?: ShortsProjectStatus;
        errorMessage?: string | null;
      };

      if (status === undefined && errorMessage === undefined) {
        sendApiError(res, 400, "At least one mutable field must be provided", { error: "Bad Request" });
        return;
      }

      const updated = await shortsService.updateShortsProject(id, teamId, {
        ...(status !== undefined ? { status } : {}),
        ...(errorMessage !== undefined ? { errorMessage } : {}),
      });

      res.status(200).json({ shortsProject: updated });
    } catch (error) {
      console.error("[ShortsController.updateShortsProject error]:", error);
      const errMessage = error instanceof Error ? error.message : "Failed to update shorts project";
      if (errMessage.includes("not found")) {
        sendApiError(res, 404, errMessage, { error: "Not Found" });
        return;
      }
      sendApiError(res, 500, errMessage, { error: "Internal Server Error" });
    }
  }

  async deleteShortsProject(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        sendApiError(res, 400, "Invalid shorts project ID", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
        return;
      }

      const deleted = await shortsService.deleteShortsProject(id, teamId);
      res.status(200).json({ shortsProject: deleted });
    } catch (error) {
      console.error("[ShortsController.deleteShortsProject error]:", error);
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      if (errorMessage.includes("not found")) {
        sendApiError(res, 404, errorMessage, { error: "Not Found" });
        return;
      }
      sendApiError(res, 500, errorMessage, {
        error: "Internal Server Error",
      });
    }
  }

  async uploadShortsClip(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        sendApiError(res, 400, "Invalid shorts clip ID: must be a positive integer", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", { error: "Bad Request" });
        return;
      }

      const result = await shortsService.uploadShortsClip(id, teamId, req.body);
      res.status(200).json({
        message: `Shorts clip uploaded to ${result.platform} successfully`,
        result,
      });
    } catch (error) {
      console.error("[ShortsController.uploadShortsClip error]:", error);
      const errMsg = error instanceof Error ? error.message : "Failed to upload shorts clip";
      if (errMsg.includes("not found")) {
        sendApiError(res, 404, errMsg, { error: "Not Found" });
        return;
      }
      if (errMsg.includes("currently being uploaded") || errMsg.includes("currently being published")) {
        sendApiError(res, 409, errMsg, { error: "Conflict" });
        return;
      }
      if (
        errMsg.includes("Only COMPLETED") ||
        errMsg.includes("No connected") ||
        errMsg.includes("Unsupported platform") ||
        errMsg.includes("Invalid") ||
        errMsg.includes("not found at") ||
        errMsg.includes("expired") ||
        errMsg.includes("re-authenticate")
      ) {
        sendApiError(res, 400, errMsg, { error: "Bad Request" });
        return;
      }
      sendApiError(res, 500, errMsg, { error: "Internal Server Error" });
    }
  }
}

export const shortsController = new ShortsController();
