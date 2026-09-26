import { Request, Response } from "express";
import { userController } from "./user.controller";
import { userService } from "../services/user.service";

jest.mock("../services/user.service");

describe("UserController (src/controllers/user.controller.ts)", () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let responseJson: jest.Mock;
  let responseStatus: jest.Mock;

  beforeEach(() => {
    responseJson = jest.fn();
    responseStatus = jest.fn().mockReturnValue({ json: responseJson });
    mockRequest = {
      user: { id: 1, email: "admin@test.com", name: "Admin", teamId: 5, isEnabled: true, isVerified: true, phoneNumber: null },
      query: {},
      params: {},
    };
    mockResponse = {
      status: responseStatus,
      json: responseJson,
    };
    jest.clearAllMocks();
  });

  describe("listUsers", () => {
    it("should return 200 with paginated users in current team", async () => {
      const mockResult = {
        data: [{ id: 1, email: "admin@test.com" }],
        pagination: { page: 1, limit: 10, totalCount: 1, totalPages: 1, hasNextPage: false, hasPrevPage: false },
      };
      (userService.listUsers as jest.Mock).mockResolvedValue(mockResult);

      await userController.listUsers(mockRequest as Request, mockResponse as Response);

      expect(userService.listUsers).toHaveBeenCalledWith(5, expect.objectContaining({ page: 1, limit: 10 }));
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith(mockResult);
    });
  });

  describe("getUserById", () => {
    it("should return 200 with user when found", async () => {
      mockRequest.params = { id: "1" };
      const mockUser = { id: 1, email: "user@test.com", teamId: 5 };
      (userService.getUserById as jest.Mock).mockResolvedValue(mockUser);

      await userController.getUserById(mockRequest as Request, mockResponse as Response);

      expect(userService.getUserById).toHaveBeenCalledWith(1, 5);
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith({ user: mockUser });
    });

    it("should return 404 when user not found", async () => {
      mockRequest.params = { id: "99" };
      (userService.getUserById as jest.Mock).mockResolvedValue(null);

      await userController.getUserById(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(404);
    });
  });

  describe("setUserStatus", () => {
    it("should update isEnabled when requested by team admin", async () => {
      mockRequest.params = { id: "2" };
      mockRequest.body = { isEnabled: false };
      const mockUpdated = { id: 2, email: "user2@test.com", isEnabled: false };
      (userService.setUserStatus as jest.Mock).mockResolvedValue(mockUpdated);

      await userController.setUserStatus(mockRequest as Request, mockResponse as Response);

      expect(userService.setUserStatus).toHaveBeenCalledWith(2, false, 1, 5);
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith({ user: mockUpdated });
    });
  });
});
