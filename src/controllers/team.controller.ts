import { Request, Response } from "express";
import { teamService } from "../services/team.service";
import { extractTeamId } from "../middlewares/team.middleware";
import { sendApiError } from "../utils/errors";

export class TeamController {
  async getCurrentTeam(req: Request, res: Response): Promise<void> {
    try {
      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", {
          error: "Bad Request",
        });
        return;
      }

      const team = await teamService.getTeamDetails(teamId);
      res.status(200).json({ team });
    } catch (error) {
      console.error("[TeamController.getCurrentTeam error]:", error);
      const message = error instanceof Error ? error.message : "Failed to retrieve team details";
      sendApiError(res, 500, message, { error: "Internal Server Error" });
    }
  }

  async addMember(req: Request, res: Response): Promise<void> {
    try {
      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId (positive integer)", {
          error: "Bad Request",
        });
        return;
      }

      const requestingUserId = req.user?.id || 1;
      const { email } = req.body as { email?: string };

      if (!email || typeof email !== "string" || email.trim() === "") {
        sendApiError(res, 400, "Missing required field: email (string)", {
          error: "Bad Request",
        });
        return;
      }

      const result = await teamService.addMemberToTeam(teamId, email, requestingUserId);
      res.status(200).json(result);
    } catch (error) {
      console.error("[TeamController.addMember error]:", error);
      const message = error instanceof Error ? error.message : "Failed to add member to team";
      sendApiError(res, 400, message, { error: "Bad Request" });
    }
  }
}

export const teamController = new TeamController();
