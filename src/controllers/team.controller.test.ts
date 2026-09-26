import { Request, Response } from "express";
import { teamController } from "./team.controller";
import { teamService } from "../services/team.service";

jest.mock("../services/team.service");

describe("TeamController (src/controllers/team.controller.ts)", () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let responseJson: jest.Mock;
  let responseStatus: jest.Mock;

  beforeEach(() => {
    responseJson = jest.fn();
    responseStatus = jest.fn().mockReturnValue({ json: responseJson });
    mockRequest = {
      teamId: 10,
      headers: {},
      user: { id: 1, email: "admin@test.com", name: "Admin", teamId: 10, isEnabled: true, isVerified: true, phoneNumber: null },
    };
    mockResponse = {
      status: responseStatus,
      json: responseJson,
    };
    jest.clearAllMocks();
  });

  describe("getCurrentTeam", () => {
    it("should return 200 with team details", async () => {
      const mockTeam = { id: 10, name: "Admin's Team", adminUserId: 1, members: [] };
      (teamService.getTeamDetails as jest.Mock).mockResolvedValue(mockTeam);

      await teamController.getCurrentTeam(mockRequest as Request, mockResponse as Response);

      expect(teamService.getTeamDetails).toHaveBeenCalledWith(10);
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith({ team: mockTeam });
    });
  });

  describe("addMember", () => {
    it("should return 400 if email is missing", async () => {
      mockRequest.body = {};

      await teamController.addMember(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith(
        expect.objectContaining({
          error: "Bad Request",
          message: expect.stringContaining("Missing required field: email"),
          statusCode: 400,
        })
      );
    });

    it("should return 200 on successful member addition", async () => {
      mockRequest.body = { email: "newmember@test.com" };
      const mockResult = { message: "User added", member: { id: 5, email: "newmember@test.com" }, teamId: 10 };
      (teamService.addMemberToTeam as jest.Mock).mockResolvedValue(mockResult);

      await teamController.addMember(mockRequest as Request, mockResponse as Response);

      expect(teamService.addMemberToTeam).toHaveBeenCalledWith(10, "newmember@test.com", 1);
      expect(responseStatus).toHaveBeenCalledWith(200);
      expect(responseJson).toHaveBeenCalledWith(mockResult);
    });
  });
});
