import { Request, Response } from "express";
import { userService } from "../services/user.service";
import { parsePagination } from "../utils/pagination";
import { sendApiError } from "../utils/errors";

export class UserController {
  async listUsers(req: Request, res: Response): Promise<void> {
    try {
      const teamId = req.user?.teamId || 1;
      const pagination = parsePagination(req.query as Record<string, unknown>);
      const result = await userService.listUsers(teamId, pagination);
      res.status(200).json(result);
    } catch (error) {
      console.error("[UserController.listUsers error]:", error);
      sendApiError(res, 500, "Failed to list users", { error: "Internal Server Error" });
    }
  }

  async getUserById(req: Request, res: Response): Promise<void> {
    try {
      const teamId = req.user?.teamId || 1;
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        sendApiError(res, 400, "Invalid user ID", { error: "Bad Request" });
        return;
      }

      const user = await userService.getUserById(id, teamId);
      if (!user) {
        sendApiError(res, 404, "User not found", { error: "Not Found" });
        return;
      }

      res.status(200).json({ user });
    } catch (error) {
      console.error("[UserController.getUserById error]:", error);
      sendApiError(res, 500, "Failed to retrieve user", { error: "Internal Server Error" });
    }
  }

  async setUserStatus(req: Request, res: Response): Promise<void> {
    try {
      const teamId = req.user?.teamId || 1;
      const requestingUserId = req.user?.id || 1;
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        sendApiError(res, 400, "Invalid user ID", { error: "Bad Request" });
        return;
      }

      const { isEnabled } = req.body as { isEnabled?: boolean };
      if (typeof isEnabled !== "boolean") {
        sendApiError(res, 400, "isEnabled must be a boolean", { error: "Bad Request" });
        return;
      }

      const updated = await userService.setUserStatus(id, isEnabled, requestingUserId, teamId);
      res.status(200).json({ user: updated });
    } catch (error) {
      console.error("[UserController.setUserStatus error]:", error);
      const message = error instanceof Error ? error.message : "Failed to update user status";
      sendApiError(res, 400, message, { error: "Bad Request" });
    }
  }
}

export const userController = new UserController();
