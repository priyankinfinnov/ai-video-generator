import { Request, Response, NextFunction } from "express";
import { prisma } from "../config/db";
import { verifyAuthToken } from "../utils/auth";
import { sendApiError } from "../utils/errors";
import "../types/auth.types";

/**
 * Middleware to authenticate requests via Bearer JWT token.
 * Validates token signature/encryption, checks user existence,
 * and ensures the user account is both verified and enabled.
 */
export async function authenticateJwt(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      sendApiError(res, 401, "Missing or malformed Authorization header. Expected 'Bearer <token>'", {
        error: "Unauthorized",
      });
      return;
    }

    const token = authHeader.substring(7).trim();
    if (!token) {
      sendApiError(res, 401, "Empty authentication token provided", {
        error: "Unauthorized",
      });
      return;
    }

    let payload;
    try {
      payload = verifyAuthToken(token);
    } catch (tokenErr) {
      const message = tokenErr instanceof Error ? tokenErr.message : "Invalid token";
      sendApiError(res, 401, `Token validation failed: ${message}`, {
        error: "Unauthorized",
      });
      return;
    }

    // Look up user from database to ensure they still exist and are enabled
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      include: { team: true },
    });

    if (!user) {
      sendApiError(res, 401, "User associated with this token does not exist", {
        error: "Unauthorized",
      });
      return;
    }

    if (!user.isEnabled) {
      sendApiError(res, 403, "User account is disabled. Contact system administrator.", {
        error: "Forbidden",
      });
      return;
    }

    if (!user.isVerified) {
      sendApiError(res, 403, "User account email is not verified. Please verify your email first.", {
        error: "Forbidden",
      });
      return;
    }

    // Assign authenticated user details to Request object
    req.user = {
      id: user.id,
      email: user.email,
      name: user.name,
      phoneNumber: user.phoneNumber,
      isVerified: user.isVerified,
      isEnabled: user.isEnabled,
      teamId: user.teamId || 1,
    };

    next();
  } catch (error) {
    console.error("[authenticateJwt error]:", error);
    sendApiError(res, 500, "An unexpected error occurred during authentication", {
      error: "Internal Server Error",
    });
  }
}
