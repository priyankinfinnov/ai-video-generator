import { Request, Response } from "express";
import { socialAuthService } from "../services/socialAuth.service";
import { sendApiError } from "../utils/errors";
import { extractTeamId } from "../middlewares/team.middleware";
import { config } from "../config/env";
import { SocialPlatform } from "@prisma/client";

export class SocialAuthController {
  /**
   * Generates YouTube OAuth consent URL.
   */
  async getYouTubeAuthUrl(req: Request, res: Response): Promise<void> {
    try {
      const personaId = parseInt(req.query.personaId as string, 10);
      if (isNaN(personaId) || personaId <= 0) {
        sendApiError(res, 400, "Invalid personaId: must be a positive integer", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId", { error: "Bad Request" });
        return;
      }

      const userId = (req as Request & { user?: { id: number } }).user?.id || 1;
      const url = socialAuthService.generateYouTubeAuthUrl(personaId, teamId, userId);

      res.status(200).json({ url });
    } catch (error) {
      console.error("[SocialAuthController.getYouTubeAuthUrl error]:", error);
      sendApiError(res, 500, "Failed to generate YouTube authorization URL", { error: "Internal Server Error" });
    }
  }

  /**
   * Handles YouTube OAuth callback redirect.
   */
  async handleYouTubeCallback(req: Request, res: Response): Promise<void> {
    try {
      const code = req.query.code as string;
      const state = req.query.state as string;

      if (!code || !state) {
        sendApiError(res, 400, "Missing code or state in OAuth callback", { error: "Bad Request" });
        return;
      }

      const result = await socialAuthService.handleYouTubeCallback(code, state);

      // Redirect user to frontend
      const redirectUrl = `${config.FRONTEND_URL}/personas/${result.personaId}?tab=automations&connected=youtube&channel=${encodeURIComponent(
        result.channelTitle
      )}`;
      res.redirect(redirectUrl);
    } catch (error) {
      console.error("[SocialAuthController.handleYouTubeCallback error]:", error);
      const errMsg = error instanceof Error ? error.message : "Failed to handle YouTube OAuth callback";
      res.redirect(`${config.FRONTEND_URL}/personas?tab=automations&error=${encodeURIComponent(errMsg)}`);
    }
  }

  /**
   * Generates Instagram Reels OAuth consent URL.
   */
  async getInstagramAuthUrl(req: Request, res: Response): Promise<void> {
    try {
      const personaId = parseInt(req.query.personaId as string, 10);
      if (isNaN(personaId) || personaId <= 0) {
        sendApiError(res, 400, "Invalid personaId: must be a positive integer", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId", { error: "Bad Request" });
        return;
      }

      const userId = (req as Request & { user?: { id: number } }).user?.id || 1;
      const url = socialAuthService.generateInstagramAuthUrl(personaId, teamId, userId);

      res.status(200).json({ url });
    } catch (error) {
      console.error("[SocialAuthController.getInstagramAuthUrl error]:", error);
      sendApiError(res, 500, "Failed to generate Instagram authorization URL", { error: "Internal Server Error" });
    }
  }

  /**
   * Handles Instagram OAuth callback redirect.
   */
  async handleInstagramCallback(req: Request, res: Response): Promise<void> {
    try {
      const code = req.query.code as string;
      const state = req.query.state as string;

      if (!code || !state) {
        sendApiError(res, 400, "Missing code or state in OAuth callback", { error: "Bad Request" });
        return;
      }

      const result = await socialAuthService.handleInstagramCallback(code, state);

      const redirectUrl = `${config.FRONTEND_URL}/personas/${result.personaId}?tab=automations&connected=instagram&username=${encodeURIComponent(
        result.username
      )}`;
      res.redirect(redirectUrl);
    } catch (error) {
      console.error("[SocialAuthController.handleInstagramCallback error]:", error);
      const errMsg = error instanceof Error ? error.message : "Failed to handle Instagram OAuth callback";
      res.redirect(`${config.FRONTEND_URL}/personas?tab=automations&error=${encodeURIComponent(errMsg)}`);
    }
  }

  /**
   * Lists connected accounts for a persona.
   */
  async listPersonaSocialAccounts(req: Request, res: Response): Promise<void> {
    try {
      const personaId = parseInt(req.params.personaId as string, 10);
      if (isNaN(personaId) || personaId <= 0) {
        sendApiError(res, 400, "Invalid persona ID", { error: "Bad Request" });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId", { error: "Bad Request" });
        return;
      }

      const accounts = await socialAuthService.listPersonaSocialAccounts(personaId, teamId);
      res.status(200).json({ data: accounts });
    } catch (error) {
      console.error("[SocialAuthController.listPersonaSocialAccounts error]:", error);
      sendApiError(res, 500, "Failed to list persona social accounts", { error: "Internal Server Error" });
    }
  }

  /**
   * Disconnects a social account platform for a persona.
   */
  async disconnectSocialAccount(req: Request, res: Response): Promise<void> {
    try {
      const personaId = parseInt(req.params.personaId as string, 10);
      if (isNaN(personaId) || personaId <= 0) {
        sendApiError(res, 400, "Invalid persona ID", { error: "Bad Request" });
        return;
      }

      const platformParam = (req.params.platform as string).toUpperCase();
      if (!Object.values(SocialPlatform).includes(platformParam as SocialPlatform)) {
        sendApiError(res, 400, `Invalid platform: must be one of ${Object.values(SocialPlatform).join(", ")}`, {
          error: "Bad Request",
        });
        return;
      }

      const teamId = req.teamId ?? extractTeamId(req).teamId;
      if (!teamId) {
        sendApiError(res, 400, "Missing or invalid required field: teamId", { error: "Bad Request" });
        return;
      }

      await socialAuthService.disconnectSocialAccount(personaId, platformParam as SocialPlatform, teamId);
      res.status(200).json({ message: `${platformParam} account disconnected successfully` });
    } catch (error) {
      console.error("[SocialAuthController.disconnectSocialAccount error]:", error);
      const errMsg = error instanceof Error ? error.message : "Failed to disconnect social account";
      sendApiError(res, 500, errMsg, { error: "Internal Server Error" });
    }
  }
}

export const socialAuthController = new SocialAuthController();
