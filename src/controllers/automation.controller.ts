import { Request, Response } from "express";
import { automationService } from "../services/automation.service";
import { sendApiError } from "../utils/errors";
import { extractTeamId } from "../middlewares/team.middleware";
import { parsePagination, formatPaginatedResponse } from "../utils/pagination";
import { SocialPlatform, AutomationTarget, AutomationRunStatus } from "@prisma/client";

export class AutomationController {
  /**
   * Creates a new automation rule.
   */
  async createAutomation(req: Request, res: Response): Promise<void> {
    try {
      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId", { error: "Bad Request" });
        return;
      }

      const input = { ...req.body, teamId };
      const automation = await automationService.createAutomation(input);

      res.status(201).json({ automation });
    } catch (error) {
      console.error("[AutomationController.createAutomation error]:", error);
      const errMsg = error instanceof Error ? error.message : "Failed to create automation";
      sendApiError(res, 400, errMsg, { error: "Bad Request" });
    }
  }

  /**
   * Lists automations with filters and pagination.
   */
  async listAutomations(req: Request, res: Response): Promise<void> {
    try {
      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId", { error: "Bad Request" });
        return;
      }

      let personaId: number | undefined;
      if (req.query.personaId) {
        const parsed = parseInt(req.query.personaId as string, 10);
        if (!isNaN(parsed) && parsed > 0) {
          personaId = parsed;
        }
      }

      let platform: SocialPlatform | undefined;
      if (req.query.platform) {
        const upper = (req.query.platform as string).toUpperCase();
        if (Object.values(SocialPlatform).includes(upper as SocialPlatform)) {
          platform = upper as SocialPlatform;
        }
      }

      let targetType: AutomationTarget | undefined;
      if (req.query.targetType) {
        const upper = (req.query.targetType as string).toUpperCase();
        if (Object.values(AutomationTarget).includes(upper as AutomationTarget)) {
          targetType = upper as AutomationTarget;
        }
      }

      let isEnabled: boolean | undefined;
      if (req.query.isEnabled !== undefined) {
        isEnabled = req.query.isEnabled === "true" || req.query.isEnabled === "1";
      }

      const pagination = parsePagination(req.query as Record<string, unknown>);
      const result = await automationService.listAutomations(
        teamId,
        { personaId, platform, targetType, isEnabled },
        pagination
      );

      if (Array.isArray(result)) {
        res.status(200).json(formatPaginatedResponse(result, result.length, pagination));
      } else {
        res.status(200).json(result);
      }
    } catch (error) {
      console.error("[AutomationController.listAutomations error]:", error);
      sendApiError(res, 500, "Failed to list automations", { error: "Internal Server Error" });
    }
  }

  /**
   * Retrieves single automation by ID.
   */
  async getAutomationById(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        sendApiError(res, 400, "Invalid automation ID", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId", { error: "Bad Request" });
        return;
      }

      const automation = await automationService.getAutomationById(id, teamId);
      if (!automation) {
        sendApiError(res, 404, "Automation not found", { error: "Not Found" });
        return;
      }

      // Check current cooldown status
      const cooldownStatus = await automationService.checkCooldown(automation);

      res.status(200).json({ automation, cooldownStatus });
    } catch (error) {
      console.error("[AutomationController.getAutomationById error]:", error);
      sendApiError(res, 500, "Failed to retrieve automation", { error: "Internal Server Error" });
    }
  }

  /**
   * Updates an existing automation configuration.
   */
  async updateAutomation(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        sendApiError(res, 400, "Invalid automation ID", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId", { error: "Bad Request" });
        return;
      }

      const updated = await automationService.updateAutomation(id, teamId, req.body);
      res.status(200).json({ automation: updated });
    } catch (error) {
      console.error("[AutomationController.updateAutomation error]:", error);
      const errMsg = error instanceof Error ? error.message : "Failed to update automation";
      sendApiError(res, 400, errMsg, { error: "Bad Request" });
    }
  }

  /**
   * Deletes an automation.
   */
  async deleteAutomation(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        sendApiError(res, 400, "Invalid automation ID", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId", { error: "Bad Request" });
        return;
      }

      await automationService.deleteAutomation(id, teamId);
      res.status(200).json({ message: `Automation #${id} deleted successfully` });
    } catch (error) {
      console.error("[AutomationController.deleteAutomation error]:", error);
      const errMsg = error instanceof Error ? error.message : "Failed to delete automation";
      sendApiError(res, 400, errMsg, { error: "Bad Request" });
    }
  }

  /**
   * Triggers an immediate execution of an automation (manual post).
   */
  async triggerAutomation(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        sendApiError(res, 400, "Invalid automation ID", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId", { error: "Bad Request" });
        return;
      }

      const automation = await automationService.getAutomationById(id, teamId);
      if (!automation) {
        sendApiError(res, 404, "Automation not found", { error: "Not Found" });
        return;
      }

      const didPost = await automationService.executeAutomation(id, true);
      res.status(200).json({
        message: didPost
          ? "Automation triggered and video upload completed successfully"
          : "Automation triggered but no eligible unuploaded video assets were found",
        didPost,
      });
    } catch (error) {
      console.error("[AutomationController.triggerAutomation error]:", error);
      const errMsg = error instanceof Error ? error.message : "Failed to trigger automation";
      sendApiError(res, 500, errMsg, { error: "Internal Server Error" });
    }
  }

  /**
   * Lists execution runs for automations with filtering, sorting, and pagination.
   */
  async listAutomationRuns(req: Request, res: Response): Promise<void> {
    try {
      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId", { error: "Bad Request" });
        return;
      }

      let automationId: number | undefined;
      if (req.query.automationId) {
        const parsed = parseInt(req.query.automationId as string, 10);
        if (!isNaN(parsed) && parsed > 0) {
          automationId = parsed;
        }
      }

      let personaId: number | undefined;
      if (req.query.personaId) {
        const parsed = parseInt(req.query.personaId as string, 10);
        if (!isNaN(parsed) && parsed > 0) {
          personaId = parsed;
        }
      }

      let platform: SocialPlatform | undefined;
      if (req.query.platform) {
        const upper = (req.query.platform as string).toUpperCase();
        if (Object.values(SocialPlatform).includes(upper as SocialPlatform)) {
          platform = upper as SocialPlatform;
        }
      }

      let targetType: AutomationTarget | undefined;
      if (req.query.targetType) {
        const upper = (req.query.targetType as string).toUpperCase();
        if (Object.values(AutomationTarget).includes(upper as AutomationTarget)) {
          targetType = upper as AutomationTarget;
        }
      }

      let status: AutomationRunStatus | "SKIPPED" | undefined;
      if (req.query.status) {
        const upper = (req.query.status as string).toUpperCase();
        if (upper === "PENDING" || upper === "IN_PROGRESS") {
          status = AutomationRunStatus.IN_PROGRESS;
        } else if (upper === "SKIPPED") {
          status = "SKIPPED";
        } else if (Object.values(AutomationRunStatus).includes(upper as AutomationRunStatus)) {
          status = upper as AutomationRunStatus;
        }
      }

      let sortBy: "startedAt" | "completedAt" | "createdAt" | undefined;
      if (req.query.sortBy && ["startedAt", "completedAt", "createdAt"].includes(req.query.sortBy as string)) {
        sortBy = req.query.sortBy as "startedAt" | "completedAt" | "createdAt";
      }

      let sortOrder: "asc" | "desc" | undefined;
      if (req.query.sortOrder && ["asc", "desc"].includes((req.query.sortOrder as string).toLowerCase())) {
        sortOrder = (req.query.sortOrder as string).toLowerCase() as "asc" | "desc";
      }

      const pagination = parsePagination(req.query as Record<string, unknown>);
      const result = await automationService.listAutomationRuns(
        teamId,
        { automationId, personaId, platform, targetType, status, sortBy, sortOrder },
        pagination
      );

      if (Array.isArray(result)) {
        res.status(200).json(formatPaginatedResponse(result, result.length, pagination));
      } else {
        res.status(200).json(result);
      }
    } catch (error) {
      console.error("[AutomationController.listAutomationRuns error]:", error);
      sendApiError(res, 500, "Failed to list automation runs", { error: "Internal Server Error" });
    }
  }
}

export const automationController = new AutomationController();

