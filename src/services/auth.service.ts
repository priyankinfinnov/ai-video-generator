import { prisma } from "../config/db";
import { config } from "../config/env";
import {
  hashPassword,
  comparePassword,
  generateVerificationToken,
  verifyVerificationToken,
  generateAuthToken,
} from "../utils/auth";

export interface SignupInput {
  email: string;
  password: string;
  name: string;
  phoneNumber?: string | null;
}

export interface LoginInput {
  email: string;
  password: string;
}

export class AuthService {
  /**
   * Registers a new user, hashes the password, automatically creates a Team
   * with the user as the admin, connects the user to the team,
   * generates a one-time verification JWT, and logs it.
   */
  async signup(input: SignupInput) {
    const email = input.email.toLowerCase().trim();

    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      throw new Error("A user with this email already exists");
    }

    const hashedPassword = await hashPassword(input.password);

    // Create user and their default team in a transaction
    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          password: hashedPassword,
          name: input.name.trim(),
          phoneNumber: input.phoneNumber ? input.phoneNumber.trim() : null,
          isVerified: false,
          isEnabled: true,
        },
      });

      // Automatically create a team for the newly registered user
      const team = await tx.team.create({
        data: {
          name: `${user.name}'s Team`,
          adminUserId: user.id,
        },
      });

      // Connect the user to the team
      const updatedUser = await tx.user.update({
        where: { id: user.id },
        data: { teamId: team.id },
      });

      return { user: updatedUser, team };
    });

    // Generate one-time verification JWT token
    const verificationToken = generateVerificationToken(result.user.id, result.user.email);
    const verificationUrl = `http://localhost:${config.PORT}/api/auth/verify?token=${verificationToken}`;

    // Log the verification token and link prominently to console/logs
    console.log(`\n======================================================`);
    console.log(`[AUTH SERVICE]: ✉️ Verification Token for user: ${result.user.email}`);
    console.log(`[AUTH SERVICE]: Token: ${verificationToken}`);
    console.log(`[AUTH SERVICE]: Verification URL: ${verificationUrl}`);
    console.log(`======================================================\n`);

    return {
      user: {
        id: result.user.id,
        email: result.user.email,
        name: result.user.name,
        phoneNumber: result.user.phoneNumber,
        isVerified: result.user.isVerified,
        isEnabled: result.user.isEnabled,
        teamId: result.team.id,
        createdAt: result.user.createdAt,
      },
      team: {
        id: result.team.id,
        name: result.team.name,
        adminUserId: result.team.adminUserId,
      },
      verificationToken,
      verificationUrl,
    };
  }

  /**
   * Verifies a user's email via the one-time verification token.
   */
  async verifyEmail(token: string) {
    const payload = verifyVerificationToken(token);

    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
    });

    if (!user) {
      throw new Error("User associated with this verification token does not exist");
    }

    if (user.isVerified) {
      return {
        alreadyVerified: true,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          isVerified: true,
        },
      };
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { isVerified: true },
    });

    console.log(`[AUTH SERVICE]: ✅ User ${updated.email} successfully verified.`);

    return {
      alreadyVerified: false,
      user: {
        id: updated.id,
        email: updated.email,
        name: updated.name,
        isVerified: updated.isVerified,
      },
    };
  }

  /**
   * Authenticates user via email and password, returning a 1-month JWT token.
   */
  async login(input: LoginInput) {
    const email = input.email.toLowerCase().trim();

    const user = await prisma.user.findUnique({
      where: { email },
      include: { team: true },
    });

    if (!user) {
      throw new Error("Invalid email or password");
    }

    const isMatch = await comparePassword(input.password, user.password);
    if (!isMatch) {
      throw new Error("Invalid email or password");
    }

    if (!user.isEnabled) {
      const err = new Error("User account is disabled. Contact system administrator.");
      (err as unknown as { statusCode: number }).statusCode = 403;
      throw err;
    }

    if (!user.isVerified) {
      const err = new Error("User account is not verified. Please verify your email first.");
      (err as unknown as { statusCode: number }).statusCode = 403;
      throw err;
    }

    const teamId = user.teamId || 1;
    const token = generateAuthToken(user.id, user.email, teamId);

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        phoneNumber: user.phoneNumber,
        isVerified: user.isVerified,
        isEnabled: user.isEnabled,
        teamId,
        teamName: user.team?.name || "Default Team",
      },
    };
  }
}

export const authService = new AuthService();
