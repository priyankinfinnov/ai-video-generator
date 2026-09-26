import { Request, Response } from "express";
import { shortsService } from "../services/shorts.service";
import { parsePagination, formatPaginatedResponse } from "../utils/pagination";
import { extractTeamId } from "../middlewares/team.middleware";

export class ShortsController {
  async createShortsProject(req: Request, res: Response): Promise<void> {
    try {
      const { videoProjectId } = req.body as { videoProjectId?: number };

      if (videoProjectId === undefined || typeof videoProjectId !== "number" || isNaN(videoProjectId) || videoProjectId <= 0) {
        res.status(400).json({ error: "Missing or invalid required field: videoProjectId (positive number)" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        res.status(400).json({ error: "Missing or invalid required field: teamId (positive integer)" });
        return;
      }

      const shortsProject = await shortsService.createShortsProject(videoProjectId, teamId);
      res.status(201).json({ shortsProject });
    } catch (error) {
      console.error("[ShortsController.createShortsProject error]:", error);
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      if (errorMessage.includes("not found")) {
        res.status(404).json({ error: errorMessage });
        return;
      }
      res.status(500).json({
        error: "Failed to create shorts project",
        message: errorMessage,
      });
    }
  }

  async getShortsProject(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        res.status(400).json({ error: "Invalid shorts project ID" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        res.status(400).json({ error: "Missing or invalid required field: teamId (positive integer)" });
        return;
      }

      const shortsProject = await shortsService.getShortsProject(id, teamId);
      if (!shortsProject) {
        res.status(404).json({ error: "Shorts project not found" });
        return;
      }

      res.status(200).json({ shortsProject });
    } catch (error) {
      console.error("[ShortsController.getShortsProject error]:", error);
      res.status(500).json({ error: "Failed to retrieve shorts project details" });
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
        res.status(400).json({ error: "Missing or invalid required field: teamId (positive integer)" });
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
        res.status(404).json({ error: errorMessage });
        return;
      }
      res.status(500).json({ error: "Failed to list shorts projects" });
    }
  }

  async getShortsClip(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        res.status(400).json({ error: "Invalid shorts clip ID" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        res.status(400).json({ error: "Missing or invalid required field: teamId (positive integer)" });
        return;
      }

      const shortsClip = await shortsService.getShortsClip(id, teamId);
      if (!shortsClip) {
        res.status(404).json({ error: "Shorts clip not found" });
        return;
      }

      res.status(200).json({ shortsClip });
    } catch (error) {
      console.error("[ShortsController.getShortsClip error]:", error);
      res.status(500).json({ error: "Failed to retrieve shorts clip details" });
    }
  }

  async deleteShortsProject(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        res.status(400).json({ error: "Invalid shorts project ID" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        res.status(400).json({ error: "Missing or invalid required field: teamId (positive integer)" });
        return;
      }

      const deleted = await shortsService.deleteShortsProject(id, teamId);
      res.status(200).json({ shortsProject: deleted });
    } catch (error) {
      console.error("[ShortsController.deleteShortsProject error]:", error);
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      if (errorMessage.includes("not found")) {
        res.status(404).json({ error: errorMessage });
        return;
      }
      res.status(500).json({
        error: "Failed to delete shorts project",
        message: errorMessage,
      });
    }
  }
}

export const shortsController = new ShortsController();
