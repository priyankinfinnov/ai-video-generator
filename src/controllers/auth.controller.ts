import { Request, Response } from "express";
import { authService } from "../services/auth.service";
import { sendApiError } from "../utils/errors";

export class AuthController {
  async signup(req: Request, res: Response): Promise<void> {
    try {
      const result = await authService.signup(req.body);
      res.status(201).json({
        message: "User registered successfully. A verification link has been sent (logged to console).",
        user: result.user,
        team: result.team,
        verificationToken: result.verificationToken,
        verificationUrl: result.verificationUrl,
      });
    } catch (error) {
      console.error("[AuthController.signup error]:", error);
      const message = error instanceof Error ? error.message : "Signup failed";
      if (message.includes("already exists")) {
        sendApiError(res, 409, message, { error: "Conflict" });
        return;
      }
      sendApiError(res, 500, message, { error: "Failed to sign up" });
    }
  }

  async verifyEmail(req: Request, res: Response): Promise<void> {
    try {
      const token = (req.query.token as string) || (req.body?.token as string);

      if (!token || typeof token !== "string" || token.trim() === "") {
        sendApiError(res, 400, "Missing required verification token in query parameter or body", {
          error: "Bad Request",
        });
        return;
      }

      const result = await authService.verifyEmail(token.trim());

      // If requested via browser (Accept: text/html), we can return a friendly HTML page
      const acceptsHtml = req.headers.accept?.includes("text/html");
      if (acceptsHtml) {
        res.status(200).send(`
          <!DOCTYPE html>
          <html>
            <head>
              <title>Email Verification</title>
              <style>
                body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; background: #0f172a; color: #f8fafc; }
                .card { background: #1e293b; padding: 2.5rem; border-radius: 12px; box-shadow: 0 10px 25px rgba(0,0,0,0.5); text-align: center; max-width: 420px; }
                h1 { color: #38bdf8; margin-top: 0; font-size: 1.5rem; }
                p { color: #94a3b8; font-size: 1rem; line-height: 1.5; }
                .badge { display: inline-block; background: #0284c7; color: white; padding: 0.5rem 1rem; border-radius: 6px; font-weight: bold; margin-top: 1rem; }
              </style>
            </head>
            <body>
              <div class="card">
                <h1>✅ Email Verified!</h1>
                <p>User <strong>${result.user.email}</strong> is now verified and active.</p>
                <div class="badge">You can now log in to the API</div>
              </div>
            </body>
          </html>
        `);
        return;
      }

      res.status(200).json({
        message: result.alreadyVerified
          ? "User is already verified."
          : "User email successfully verified. You can now log in.",
        user: result.user,
      });
    } catch (error) {
      console.error("[AuthController.verifyEmail error]:", error);
      const message = error instanceof Error ? error.message : "Verification failed";
      sendApiError(res, 400, message, {
        error: "Verification Failed",
      });
    }
  }

  async login(req: Request, res: Response): Promise<void> {
    try {
      const result = await authService.login(req.body);
      res.status(200).json({
        message: "Login successful",
        token: result.token,
        user: result.user,
      });
    } catch (error) {
      console.error("[AuthController.login error]:", error);
      const message = error instanceof Error ? error.message : "Login failed";
      const statusCode = (error as unknown as { statusCode?: number })?.statusCode || 401;
      sendApiError(res, statusCode, message, {
        error: statusCode === 403 ? "Forbidden" : "Authentication Failed",
      });
    }
  }

  async getMe(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      sendApiError(res, 401, "Authentication required", { error: "Unauthorized" });
      return;
    }
    res.status(200).json({ user: req.user });
  }
}

export const authController = new AuthController();
