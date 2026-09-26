import { Request, Response, NextFunction } from "express";
import { ZodSchema, ZodError } from "zod";
import { sendApiError } from "../utils/errors";

/**
 * Express middleware that validates request body against a Zod schema.
 */
export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      req.body = schema.parse(req.body);
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const issues = error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        }));
        sendApiError(
          res,
          400,
          issues.map((i) => `${i.field || "root"}: ${i.message}`).join(", "),
          {
            error: "Validation Error",
            details: issues,
          }
        );
        return;
      }
      sendApiError(res, 400, "Invalid request payload", { error: "Validation Error" });
    }
  };
}

