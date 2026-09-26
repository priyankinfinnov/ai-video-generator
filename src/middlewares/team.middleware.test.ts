import { Request, Response, NextFunction } from "express";
import { requireTeamAccess, extractTeamId, hasTeamAccess } from "./team.middleware";
import { prisma } from "../config/db";

jest.mock("../config/db", () => ({
  prisma: {
    team: {
      findFirst: jest.fn(),
    },
  },
}));

describe("Team Middleware (src/middlewares/team.middleware.ts)", () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let nextFunction: NextFunction;
  let responseJson: jest.Mock;
  let responseStatus: jest.Mock;

  beforeEach(() => {
    responseJson = jest.fn();
    responseStatus = jest.fn().mockReturnValue({ json: responseJson });
    mockRequest = {
      headers: {},
      query: {},
      body: {},
      user: {
        id: 1,
        email: "test@example.com",
        name: "Test User",
        phoneNumber: null,
        isEnabled: true,
        isVerified: true,
        teamId: 10,
      },
    };
    mockResponse = {
      status: responseStatus,
      json: responseJson,
    };
    nextFunction = jest.fn();
    jest.clearAllMocks();
  });

  describe("extractTeamId", () => {
    it("should extract numeric teamId from req.body", () => {
      const req = { body: { teamId: 5 } } as Request;
      const result = extractTeamId(req);
      expect(result).toEqual({ teamId: 5 });
    });

    it("should extract string teamId from req.query and parse to integer", () => {
      const req = { query: { teamId: "12" } } as unknown as Request;
      const result = extractTeamId(req);
      expect(result).toEqual({ teamId: 12 });
    });

    it("should extract string teamId from req.headers['x-team-id']", () => {
      const req = { headers: { "x-team-id": "42" } } as unknown as Request;
      const result = extractTeamId(req);
      expect(result).toEqual({ teamId: 42 });
    });

    it("should return error when teamId is missing everywhere", () => {
      const req = { headers: {}, query: {}, body: {} } as Request;
      const result = extractTeamId(req);
      expect(result.teamId).toBeNull();
      expect(result.error).toContain("Missing required field: teamId");
    });

    it("should return error when teamId is empty string or null", () => {
      const req = { query: { teamId: "" } } as unknown as Request;
      const result = extractTeamId(req);
      expect(result.teamId).toBeNull();
      expect(result.error).toContain("Missing required field: teamId");
    });

    it("should return error when teamId is not a positive integer (<= 0)", () => {
      const req = { body: { teamId: 0 } } as Request;
      const result = extractTeamId(req);
      expect(result.teamId).toBeNull();
      expect(result.error).toContain("must be a positive integer");
    });

    it("should return error when teamId is negative", () => {
      const req = { body: { teamId: -3 } } as Request;
      const result = extractTeamId(req);
      expect(result.teamId).toBeNull();
      expect(result.error).toContain("must be a positive integer");
    });

    it("should return error when teamId is non-numeric string", () => {
      const req = { query: { teamId: "not-a-number" } } as unknown as Request;
      const result = extractTeamId(req);
      expect(result.teamId).toBeNull();
      expect(result.error).toContain("must be a positive integer");
    });

    it("should return error when teamId is float/decimal", () => {
      const req = { body: { teamId: 3.14 } } as Request;
      const result = extractTeamId(req);
      expect(result.teamId).toBeNull();
      expect(result.error).toContain("must be a positive integer");
    });
  });

  describe("hasTeamAccess", () => {
    it("should return true when team is found for the user", async () => {
      (prisma.team.findFirst as jest.Mock).mockResolvedValue({ id: 10, name: "Alpha Team" });
      const result = await hasTeamAccess(1, 10);
      expect(result).toBe(true);
      expect(prisma.team.findFirst).toHaveBeenCalledWith({
        where: {
          id: 10,
          OR: [
            { adminUserId: 1 },
            { members: { some: { id: 1 } } },
          ],
        },
      });
    });

    it("should return false when team is not found or user lacks membership", async () => {
      (prisma.team.findFirst as jest.Mock).mockResolvedValue(null);
      const result = await hasTeamAccess(1, 999);
      expect(result).toBe(false);
    });
  });

  describe("requireTeamAccess", () => {
    it("should return 400 when teamId is missing in request", async () => {
      mockRequest.body = {};
      mockRequest.query = {};
      mockRequest.headers = {};

      await requireTeamAccess(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({
          error: "Bad Request",
          message: expect.stringContaining("Missing required field: teamId"),
          statusCode: 400,
        })
      );
      expect(nextFunction).not.toHaveBeenCalled();
    });

    it("should return 400 when teamId is invalid (non-positive integer)", async () => {
      mockRequest.body = { teamId: -1 };

      await requireTeamAccess(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({
          error: "Bad Request",
          message: expect.stringContaining("must be a positive integer"),
          statusCode: 400,
        })
      );
      expect(nextFunction).not.toHaveBeenCalled();
    });

    it("should return 401 when req.user is undefined", async () => {
      mockRequest.body = { teamId: 10 };
      delete mockRequest.user;

      await requireTeamAccess(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(responseStatus).toHaveBeenCalledWith(401);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({
          error: "Unauthorized",
          message: "Authentication required to access team resources",
        })
      );
      expect(nextFunction).not.toHaveBeenCalled();
    });

    it("should return 403 when user is not admin or member of the specified team", async () => {
      mockRequest.body = { teamId: 20 };
      (prisma.team.findFirst as jest.Mock).mockResolvedValue(null);

      await requireTeamAccess(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(responseStatus).toHaveBeenCalledWith(403);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({
          error: "Forbidden",
          message: "You do not have access to this team",
        })
      );
      expect(nextFunction).not.toHaveBeenCalled();
    });

    it("should attach teamId to req and call next() when user has verified team access", async () => {
      mockRequest.query = { teamId: "10" };
      (prisma.team.findFirst as jest.Mock).mockResolvedValue({ id: 10, name: "Engineering" });

      await requireTeamAccess(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(nextFunction).toHaveBeenCalled();
      expect(mockRequest.teamId).toBe(10);
      expect(mockRequest.body?.teamId).toBe(10);
    });

    it("should return 500 when an unexpected database exception occurs", async () => {
      mockRequest.body = { teamId: 10 };
      (prisma.team.findFirst as jest.Mock).mockRejectedValue(new Error("DB connection timeout"));

      await requireTeamAccess(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(responseStatus).toHaveBeenCalledWith(500);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({
          error: "Internal Server Error",
        })
      );
      expect(nextFunction).not.toHaveBeenCalled();
    });
  });
});
