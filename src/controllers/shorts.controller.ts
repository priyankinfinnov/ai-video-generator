import { Request, Response } from "express";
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

      const pagination = parsePagination(req.query as Record<string, unknown>);
      const result = await shortsService.listShortsClips(videoProjectId, shortsProjectId, teamId, pagination);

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
}

export const shortsController = new ShortsController();
