import { Request, Response, NextFunction } from "express";
import { prisma } from "../config/db";
import { verifyAuthToken } from "../utils/auth";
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
      res.status(401).json({
        error: "Unauthorized",
        message: "Missing or malformed Authorization header. Expected 'Bearer <token>'",
      });
      return;
    }

    const token = authHeader.substring(7).trim();
    if (!token) {
      res.status(401).json({
        error: "Unauthorized",
        message: "Empty authentication token provided",
      });
      return;
    }

    let payload;
    try {
      payload = verifyAuthToken(token);
    } catch (tokenErr) {
      const message = tokenErr instanceof Error ? tokenErr.message : "Invalid token";
      res.status(401).json({
        error: "Unauthorized",
        message: `Token validation failed: ${message}`,
      });
      return;
    }

    // Look up user from database to ensure they still exist and are enabled
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      include: { team: true },
    });

    if (!user) {
      res.status(401).json({
        error: "Unauthorized",
        message: "User associated with this token does not exist",
      });
      return;
    }

    if (!user.isEnabled) {
      res.status(403).json({
        error: "Forbidden",
        message: "User account is disabled. Contact system administrator.",
      });
      return;
    }

    if (!user.isVerified) {
      res.status(403).json({
        error: "Forbidden",
        message: "User account email is not verified. Please verify your email first.",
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
    res.status(500).json({
      error: "Internal Server Error",
      message: "An unexpected error occurred during authentication",
    });
  }
}
