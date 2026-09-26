import { Response } from "express";
import { sendApiError, ApiError, HTTP_STATUS_TITLES } from "./errors";

describe("Errors Utility (src/utils/errors.ts)", () => {
  let mockResponse: Partial<Response>;
  let responseJson: jest.Mock;
  let responseStatus: jest.Mock;

  beforeEach(() => {
    responseJson = jest.fn();
    responseStatus = jest.fn().mockReturnValue({ json: responseJson });
    mockResponse = {
      status: responseStatus,
      json: responseJson,
    };
  });

  describe("sendApiError", () => {
    it("should return standard error structure with default error title based on status code", () => {
      sendApiError(mockResponse as Response, 400, "Validation failed for field 'email'");

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Bad Request",
        message: "Validation failed for field 'email'",
        statusCode: 400,
      });
    });

    it("should map standard HTTP status codes correctly", () => {
      const testCodes = [400, 401, 403, 404, 409, 422, 429, 500];
      for (const code of testCodes) {
        sendApiError(mockResponse as Response, code, `Message for ${code}`);
        expect(responseJson).toHaveBeenCalledWith(
          expect.objectContaining({
            error: HTTP_STATUS_TITLES[code],
            message: `Message for ${code}`,
            statusCode: code,
          })
        );
      }
    });

    it("should allow overriding the error category title", () => {
      sendApiError(mockResponse as Response, 400, "Zod schema check failed", {
        error: "Validation Error",
      });

      expect(responseStatus).toHaveBeenCalledWith(400);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Validation Error",
        message: "Zod schema check failed",
        statusCode: 400,
      });
    });

    it("should attach structured details when provided", () => {
      const issues = [{ field: "email", message: "Invalid email" }];
      sendApiError(mockResponse as Response, 400, "email: Invalid email", {
        error: "Validation Error",
        details: issues,
      });

      expect(responseJson).toHaveBeenCalledWith({
        error: "Validation Error",
        message: "email: Invalid email",
        statusCode: 400,
        details: issues,
      });
    });
  });

  describe("ApiError", () => {
    it("should construct an instance with statusCode, message, and errorTitle", () => {
      const err = new ApiError(404, "User not found");
      expect(err).toBeInstanceOf(Error);
      expect(err).toBeInstanceOf(ApiError);
      expect(err.statusCode).toBe(404);
      expect(err.message).toBe("User not found");
      expect(err.errorTitle).toBe("Not Found");
    });

    it("should allow custom errorTitle and details in ApiError", () => {
      const details = { resource: "Project", id: 42 };
      const err = new ApiError(403, "Not allowed", { error: "Access Denied", details });
      expect(err.statusCode).toBe(403);
      expect(err.errorTitle).toBe("Access Denied");
      expect(err.details).toEqual(details);
    });
  });
});
