import { Request, Response, NextFunction } from "express";
import { prisma } from "../config/db";
import { sendApiError } from "../utils/errors";

/**
 * Checks whether a given user has membership or administrative ownership of a team.
 */
export async function hasTeamAccess(userId: number, teamId: number): Promise<boolean> {
  const team = await prisma.team.findFirst({
    where: {
      id: teamId,
      OR: [
        { adminUserId: userId },
        { members: { some: { id: userId } } },
      ],
    },
  });
  return Boolean(team);
}

/**
 * Extracts teamId from req.body, req.query, or req.headers['x-team-id'].
 * Returns the parsed positive integer or null if missing/invalid.
 */
export function extractTeamId(req: Request): { teamId: number | null; error?: string } {
  const rawTeamId =
    req.body?.teamId !== undefined && req.body?.teamId !== null
      ? req.body.teamId
      : req.query?.teamId !== undefined && req.query?.teamId !== null
      ? req.query.teamId
      : req.headers ? req.headers["x-team-id"] : undefined;

  if (rawTeamId === undefined || rawTeamId === null || rawTeamId === "") {
    return {
      teamId: null,
      error: "Missing required field: teamId must be provided in request body, query parameters, or X-Team-ID header",
    };
  }

  const teamId = typeof rawTeamId === "number" ? rawTeamId : parseInt(String(rawTeamId), 10);
  if (isNaN(teamId) || teamId <= 0 || !Number.isInteger(teamId)) {
    return {
      teamId: null,
      error: "Invalid field: teamId must be a positive integer",
    };
  }

  return { teamId };
}

/**
 * Express middleware that enforces team-based multi-tenancy.
 * Verifies that:
 * 1. A valid teamId is provided in the request (body, query, or X-Team-ID header).
 * 2. The authenticated user belongs to or administers the specified team.
 * Rejects unauthorized or cross-tenant access with 400 / 401 / 403.
 */
export async function requireTeamAccess(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { teamId, error } = extractTeamId(req);
    if (!teamId) {
      sendApiError(res, 400, error || "Missing or invalid required field: teamId", {
        error: "Bad Request",
      });
      return;
    }

    const userId = req.user?.id;
    if (!userId) {
      sendApiError(res, 401, "Authentication required to access team resources", {
        error: "Unauthorized",
      });
      return;
    }

    const hasAccess = await hasTeamAccess(userId, teamId);
    if (!hasAccess) {
      sendApiError(res, 403, "You do not have access to this team", {
        error: "Forbidden",
      });
      return;
    }

    // Attach validated teamId to req object and ensure req.body has it if body exists
    req.teamId = teamId;
    if (req.body && typeof req.body === "object") {
      req.body.teamId = teamId;
    }

    next();
  } catch (err) {
    console.error("[requireTeamAccess error]:", err);
    sendApiError(res, 500, "An unexpected error occurred while verifying team access", {
      error: "Internal Server Error",
    });
  }
}
