import { Request, Response, NextFunction } from "express";
import { authenticateJwt } from "./auth.middleware";
import { prisma } from "../config/db";
import { generateAuthToken } from "../utils/auth";

jest.mock("../config/db", () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
    },
  },
}));

describe("Authentication Middleware (src/middlewares/auth.middleware.ts)", () => {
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
    };
    mockResponse = {
      status: responseStatus,
      json: responseJson,
    };
    nextFunction = jest.fn();
    jest.clearAllMocks();
  });

  it("should return 401 when Authorization header is missing", async () => {
    await authenticateJwt(mockRequest as Request, mockResponse as Response, nextFunction);

    expect(responseStatus).toHaveBeenCalledWith(401);
    expect(responseJson).toHaveBeenCalledWith(
      expect.objectContaining({
        error: "Unauthorized",
        message: expect.stringContaining("Missing or malformed Authorization header"),
      })
    );
    expect(nextFunction).not.toHaveBeenCalled();
  });

  it("should return 401 when Authorization header is not Bearer", async () => {
    mockRequest.headers = { authorization: "Basic dXNlcjpwYXNz" };

    await authenticateJwt(mockRequest as Request, mockResponse as Response, nextFunction);

    expect(responseStatus).toHaveBeenCalledWith(401);
    expect(nextFunction).not.toHaveBeenCalled();
  });

  it("should return 401 when token is invalid or corrupted", async () => {
    mockRequest.headers = { authorization: "Bearer invalid.corrupted.token" };

    await authenticateJwt(mockRequest as Request, mockResponse as Response, nextFunction);

    expect(responseStatus).toHaveBeenCalledWith(401);
    expect(responseJson).toHaveBeenCalledWith(
      expect.objectContaining({
        error: "Unauthorized",
        message: expect.stringContaining("Token validation failed"),
      })
    );
    expect(nextFunction).not.toHaveBeenCalled();
  });

  it("should return 401 if user no longer exists in database", async () => {
    const validToken = generateAuthToken(999, "deleted@test.com", 1);
    mockRequest.headers = { authorization: `Bearer ${validToken}` };

    (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

    await authenticateJwt(mockRequest as Request, mockResponse as Response, nextFunction);

    expect(responseStatus).toHaveBeenCalledWith(401);
    expect(responseJson).toHaveBeenCalledWith(
      expect.objectContaining({
        error: "Unauthorized",
        message: expect.stringContaining("User associated with this token does not exist"),
      })
    );
    expect(nextFunction).not.toHaveBeenCalled();
  });

  it("should return 403 if user account is disabled", async () => {
    const validToken = generateAuthToken(10, "disabled@test.com", 1);
    mockRequest.headers = { authorization: `Bearer ${validToken}` };

    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 10,
      email: "disabled@test.com",
      isEnabled: false,
      isVerified: true,
      teamId: 1,
    });

    await authenticateJwt(mockRequest as Request, mockResponse as Response, nextFunction);

    expect(responseStatus).toHaveBeenCalledWith(403);
    expect(responseJson).toHaveBeenCalledWith(
      expect.objectContaining({
        error: "Forbidden",
        message: expect.stringContaining("User account is disabled"),
      })
    );
    expect(nextFunction).not.toHaveBeenCalled();
  });

  it("should return 403 if user account is not verified", async () => {
    const validToken = generateAuthToken(11, "unverified@test.com", 1);
    mockRequest.headers = { authorization: `Bearer ${validToken}` };

    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 11,
      email: "unverified@test.com",
      isEnabled: true,
      isVerified: false,
      teamId: 1,
    });

    await authenticateJwt(mockRequest as Request, mockResponse as Response, nextFunction);

    expect(responseStatus).toHaveBeenCalledWith(403);
    expect(responseJson).toHaveBeenCalledWith(
      expect.objectContaining({
        error: "Forbidden",
        message: expect.stringContaining("User account email is not verified"),
      })
    );
    expect(nextFunction).not.toHaveBeenCalled();
  });

  it("should attach user to req and call next() for valid, active, verified user", async () => {
    const validToken = generateAuthToken(1, "active@test.com", 5);
    mockRequest.headers = { authorization: `Bearer ${validToken}` };

    const mockDbUser = {
      id: 1,
      email: "active@test.com",
      name: "Active Creator",
      phoneNumber: "+123456789",
      isEnabled: true,
      isVerified: true,
      teamId: 5,
    };

    (prisma.user.findUnique as jest.Mock).mockResolvedValue(mockDbUser);

    await authenticateJwt(mockRequest as Request, mockResponse as Response, nextFunction);

    expect(nextFunction).toHaveBeenCalled();
    expect(mockRequest.user).toEqual({
      id: 1,
      email: "active@test.com",
      name: "Active Creator",
      phoneNumber: "+123456789",
      isEnabled: true,
      isVerified: true,
      teamId: 5,
    });
  });
});
