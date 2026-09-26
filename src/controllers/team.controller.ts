import { Request, Response } from "express";
import { teamService } from "../services/team.service";
import { extractTeamId } from "../middlewares/team.middleware";

export class TeamController {
  async getCurrentTeam(req: Request, res: Response): Promise<void> {
    try {
      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        res.status(400).json({ error: "Missing or invalid required field: teamId (positive integer)" });
        return;
      }

      const team = await teamService.getTeamDetails(teamId);
      res.status(200).json({ team });
    } catch (error) {
      console.error("[TeamController.getCurrentTeam error]:", error);
      const message = error instanceof Error ? error.message : "Failed to retrieve team details";
      res.status(500).json({ error: message });
    }
  }

  async addMember(req: Request, res: Response): Promise<void> {
    try {
      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        res.status(400).json({ error: "Missing or invalid required field: teamId (positive integer)" });
        return;
      }

      const requestingUserId = req.user?.id || 1;
      const { email } = req.body as { email?: string };

      if (!email || typeof email !== "string" || email.trim() === "") {
        res.status(400).json({ error: "Missing required field: email (string)" });
        return;
      }

      const result = await teamService.addMemberToTeam(teamId, email, requestingUserId);
      res.status(200).json(result);
    } catch (error) {
      console.error("[TeamController.addMember error]:", error);
      const message = error instanceof Error ? error.message : "Failed to add member to team";
      res.status(400).json({ error: message });
    }
  }
}

export const teamController = new TeamController();
