import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { config } from "../config/env";
import { JwtAuthPayload, JwtVerificationPayload } from "../types/auth.types";

const SALT_ROUNDS = 10;

/**
 * Hashes a plain-text password using bcrypt with salt rounds and a secret pepper.
 */
export async function hashPassword(password: string): Promise<string> {
  const saltedPassword = password + config.PASSWORD_PEPPER;
  const salt = await bcrypt.genSalt(SALT_ROUNDS);
  return bcrypt.hash(saltedPassword, salt);
}

/**
 * Compares a plain-text password with the stored hash using the secret pepper.
 */
export async function comparePassword(password: string, hashedPassword: string): Promise<boolean> {
  const saltedPassword = password + config.PASSWORD_PEPPER;
  return bcrypt.compare(saltedPassword, hashedPassword);
}

/**
 * Generates a one-time verification JWT token valid for 24 hours.
 */
export function generateVerificationToken(userId: number, email: string): string {
  const payload: Omit<JwtVerificationPayload, "iat" | "exp"> = {
    userId,
    email,
    type: "verification",
  };
  return jwt.sign(payload, config.JWT_SECRET, {
    expiresIn: "24h",
  });
}

/**
 * Verifies a one-time verification JWT token.
 */
export function verifyVerificationToken(token: string): JwtVerificationPayload {
  const decoded = jwt.verify(token, config.JWT_SECRET) as JwtVerificationPayload;
  if (decoded.type !== "verification") {
    throw new Error("Invalid token type for email verification");
  }
  return decoded;
}

/**
 * Generates a session authentication JWT token valid for 1 month (30 days).
 */
export function generateAuthToken(userId: number, email: string, teamId: number): string {
  const payload: Omit<JwtAuthPayload, "iat" | "exp"> = {
    userId,
    email,
    teamId,
    type: "auth",
  };
  return jwt.sign(payload, config.JWT_SECRET, {
    expiresIn: (config.JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"]) || "30d",
  });
}

/**
 * Verifies an authentication JWT token.
 */
export function verifyAuthToken(token: string): JwtAuthPayload {
  const decoded = jwt.verify(token, config.JWT_SECRET) as JwtAuthPayload;
  if (decoded.type !== "auth") {
    throw new Error("Invalid token type for authentication");
  }
  return decoded;
}
