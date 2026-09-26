import { Request, Response } from "express";
import { authController } from "./auth.controller";
import { authService } from "../services/auth.service";

jest.mock("../services/auth.service");

describe("AuthController (src/controllers/auth.controller.ts)", () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let responseJson: jest.Mock;
  let responseStatus: jest.Mock;
  let responseSend: jest.Mock;

  beforeEach(() => {
    responseJson = jest.fn();
    responseSend = jest.fn();
    responseStatus = jest.fn().mockReturnValue({ json: responseJson, send: responseSend });
    mockRequest = {
      headers: {},
    };
    mockResponse = {
      status: responseStatus,
      json: responseJson,
      send: responseSend,
    };
    jest.clearAllMocks();
  });

  describe("signup", () => {
    it("should return 201 with created user and verificationToken", async () => {
      mockRequest.body = {
        email: "new@example.com",
        password: "securePassword123",
        name: "New Creator",
      };

      const mockSignupResult = {
        user: { id: 1, email: "new@example.com", name: "New Creator" },
        team: { id: 1, name: "New Creator's Team" },
        verificationToken: "mock-jwt-token",
        verificationUrl: "http://localhost:6001/api/auth/verify?token=mock-jwt-token",
      };

      (authService.signup as jest.Mock).mockResolvedValue(mockSignupResult);

      await authController.signup(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(201);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({
          user: mockSignupResult.user,
          verificationToken: "mock-jwt-token",
        })
      );
    });

    it("should return 409 when user already exists", async () => {
      mockRequest.body = { email: "existing@example.com", password: "pwd", name: "User" };
      (authService.signup as jest.Mock).mockRejectedValue(new Error("A user with this email already exists"));

      await authController.signup(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(409);
    });
  });

  describe("verifyEmail", () => {
    it("should return 400 if token is missing", async () => {
      mockRequest.query = {};
      mockRequest.body = {};

      await authController.verifyEmail(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({
          error: "Bad Request",
          message: expect.stringContaining("Missing required verification token"),
          statusCode: 400,
        })
      );
    });

    it("should return 200 with JSON when verified", async () => {
      mockRequest.query = { token: "valid-token" };
      (authService.verifyEmail as jest.Mock).mockResolvedValue({
        alreadyVerified: false,
        user: { id: 1, email: "verified@example.com", isVerified: true },
      });

      await authController.verifyEmail(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringContaining("User email successfully verified"),
        })
      );
    });

    it("should return HTML when requested by browser", async () => {
      mockRequest.query = { token: "valid-token" };
      mockRequest.headers = { accept: "text/html,application/xhtml+xml" };

      (authService.verifyEmail as jest.Mock).mockResolvedValue({
        alreadyVerified: false,
        user: { id: 1, email: "browser@example.com", isVerified: true },
      });

      await authController.verifyEmail(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseSend).toHaveBeenCalledWith(expect.stringContaining("Email Verified!"));
    });
  });

  describe("login", () => {
    it("should return 200 with 1-month JWT token upon successful authentication", async () => {
      mockRequest.body = { email: "user@example.com", password: "password123" };
      const mockResult = {
        token: "one-month-jwt-token",
        user: { id: 1, email: "user@example.com", teamId: 1 },
      };
      (authService.login as jest.Mock).mockResolvedValue(mockResult);

      await authController.login(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({
          token: "one-month-jwt-token",
          user: mockResult.user,
        })
      );
    });

    it("should return 401 for bad credentials", async () => {
      mockRequest.body = { email: "user@example.com", password: "wrong" };
      (authService.login as jest.Mock).mockRejectedValue(new Error("Invalid email or password"));

      await authController.login(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(401);
    });
  });

  describe("getMe", () => {
    it("should return 200 with req.user if authenticated", async () => {
      const mockUser = { id: 1, email: "me@example.com", name: "Me", teamId: 1, isEnabled: true, isVerified: true, phoneNumber: null };
      mockRequest.user = mockUser;

      await authController.getMe(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith({ user: mockUser });
    });

    it("should return 401 if req.user is absent", async () => {
      mockRequest.user = undefined;

      await authController.getMe(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(401);
    });
  });
});
