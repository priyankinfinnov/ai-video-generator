import { Request, Response } from "express";
import { userService } from "../services/user.service";
import { parsePagination } from "../utils/pagination";

export class UserController {
  async listUsers(req: Request, res: Response): Promise<void> {
    try {
      const teamId = req.user?.teamId || 1;
      const pagination = parsePagination(req.query as Record<string, unknown>);
      const result = await userService.listUsers(teamId, pagination);
      res.status(200).json(result);
    } catch (error) {
      console.error("[UserController.listUsers error]:", error);
      res.status(500).json({ error: "Failed to list users" });
    }
  }

  async getUserById(req: Request, res: Response): Promise<void> {
    try {
      const teamId = req.user?.teamId || 1;
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        res.status(400).json({ error: "Invalid user ID" });
        return;
      }

      const user = await userService.getUserById(id, teamId);
      if (!user) {
        res.status(404).json({ error: "User not found" });
        return;
      }

      res.status(200).json({ user });
    } catch (error) {
      console.error("[UserController.getUserById error]:", error);
      res.status(500).json({ error: "Failed to retrieve user" });
    }
  }

  async setUserStatus(req: Request, res: Response): Promise<void> {
    try {
      const teamId = req.user?.teamId || 1;
      const requestingUserId = req.user?.id || 1;
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        res.status(400).json({ error: "Invalid user ID" });
        return;
      }

      const { isEnabled } = req.body as { isEnabled?: boolean };
      if (typeof isEnabled !== "boolean") {
        res.status(400).json({ error: "isEnabled must be a boolean" });
        return;
      }

      const updated = await userService.setUserStatus(id, isEnabled, requestingUserId, teamId);
      res.status(200).json({ user: updated });
    } catch (error) {
      console.error("[UserController.setUserStatus error]:", error);
      const message = error instanceof Error ? error.message : "Failed to update user status";
      res.status(400).json({ error: message });
    }
  }
}

export const userController = new UserController();
