import { Request, Response, NextFunction } from "express";
import { globalErrorHandler, notFoundHandler } from "./errorHandler.middleware";
import { ApiError } from "../utils/errors";

describe("Error Handler Middleware (src/middlewares/errorHandler.middleware.ts)", () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let responseJson: jest.Mock;
  let responseStatus: jest.Mock;
  let nextFunction: NextFunction;

  beforeEach(() => {
    responseJson = jest.fn();
    responseStatus = jest.fn().mockReturnValue({ json: responseJson });
    mockRequest = {
      method: "GET",
      url: "/api/unknown-endpoint",
      originalUrl: "/api/unknown-endpoint",
    };
    mockResponse = {
      status: responseStatus,
      json: responseJson,
    };
    nextFunction = jest.fn();
    jest.clearAllMocks();
  });

  describe("globalErrorHandler", () => {
    it("should format generic Error instances with 500 status and standard structure", () => {
      const error = new Error("Database query failed unexpectedly");

      globalErrorHandler(error, mockRequest as Request, mockResponse as Response, nextFunction);

      expect(responseStatus).toHaveBeenCalledWith(500);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Internal Server Error",
        message: "Database query failed unexpectedly",
        statusCode: 500,
      });
    });

    it("should handle custom ApiError instances preserving custom statusCode and title", () => {
      const apiError = new ApiError(403, "You do not have access to this resource", {
        error: "Forbidden",
        details: { teamId: 99 },
      });

      globalErrorHandler(apiError, mockRequest as Request, mockResponse as Response, nextFunction);

      expect(responseStatus).toHaveBeenCalledWith(403);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Forbidden",
        message: "You do not have access to this resource",
        statusCode: 403,
        details: { teamId: 99 },
      });
    });

    it("should handle non-Error thrown objects gracefully", () => {
      globalErrorHandler("Unknown crash", mockRequest as Request, mockResponse as Response, nextFunction);

      expect(responseStatus).toHaveBeenCalledWith(500);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Internal Server Error",
        message: "Internal Server Error",
        statusCode: 500,
      });
    });
  });

  describe("notFoundHandler", () => {
    it("should return standardized 404 response for unhandled routes", () => {
      notFoundHandler(mockRequest as Request, mockResponse as Response);

      expect(responseStatus).toHaveBeenCalledWith(404);
      expect(responseJson).toHaveBeenCalledWith({
        error: "Not Found",
        message: "Cannot GET /api/unknown-endpoint",
        statusCode: 404,
      });
    });
  });
});
