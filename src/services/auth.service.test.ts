import { authService } from "./auth.service";
import { prisma } from "../config/db";
import * as authUtils from "../utils/auth";

jest.mock("../config/db", () => {
  const mockUserObj = {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  };
  const mockTeamObj = {
    create: jest.fn(),
  };
  const mockClient = {
    user: mockUserObj,
    team: mockTeamObj,
    $transaction: jest.fn(),
  };
  mockClient.$transaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => {
    return await cb(mockClient);
  });
  return { prisma: mockClient };
});

describe("AuthService (src/services/auth.service.ts)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.$transaction as jest.Mock).mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => {
      return await cb(prisma);
    });
  });

  describe("signup", () => {
    it("should throw error if email already exists", async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 1, email: "exists@test.com" });

      await expect(
        authService.signup({
          email: "exists@test.com",
          password: "password123",
          name: "Test User",
        })
      ).rejects.toThrow("A user with this email already exists");
    });

    it("should create user, create team, connect user to team, and return verificationToken", async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      const createdUser = {
        id: 10,
        email: "new@test.com",
        name: "New User",
        phoneNumber: null,
        isVerified: false,
        isEnabled: true,
        createdAt: new Date(),
      };

      const createdTeam = {
        id: 20,
        name: "New User's Team",
        adminUserId: 10,
      };

      (prisma.user.create as jest.Mock).mockResolvedValue(createdUser);
      (prisma.team.create as jest.Mock).mockResolvedValue(createdTeam);
      (prisma.user.update as jest.Mock).mockResolvedValue({
        ...createdUser,
        teamId: 20,
      });

      const result = await authService.signup({
        email: "new@test.com",
        password: "secretPassword123",
        name: "New User",
      });

      expect(prisma.user.create).toHaveBeenCalled();
      expect(prisma.team.create).toHaveBeenCalledWith({
        data: {
          name: "New User's Team",
          adminUserId: 10,
        },
      });
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 10 },
        data: { teamId: 20 },
      });
      expect(result.verificationToken).toBeDefined();
      expect(result.user.teamId).toBe(20);
      expect(result.team.id).toBe(20);
    });
  });

  describe("verifyEmail", () => {
    it("should mark user as verified when token is valid", async () => {
      const token = authUtils.generateVerificationToken(5, "verify@test.com");

      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 5,
        email: "verify@test.com",
        name: "Verify User",
        isVerified: false,
      });

      (prisma.user.update as jest.Mock).mockResolvedValue({
        id: 5,
        email: "verify@test.com",
        name: "Verify User",
        isVerified: true,
      });

      const result = await authService.verifyEmail(token);
      expect(result.user.isVerified).toBe(true);
      expect(result.alreadyVerified).toBe(false);
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 5 },
        data: { isVerified: true },
      });
    });

    it("should handle already verified user", async () => {
      const token = authUtils.generateVerificationToken(5, "already@test.com");

      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 5,
        email: "already@test.com",
        name: "Already Verified",
        isVerified: true,
      });

      const result = await authService.verifyEmail(token);
      expect(result.alreadyVerified).toBe(true);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });
  });

  describe("login", () => {
    it("should reject invalid email", async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(
        authService.login({ email: "unknown@test.com", password: "password" })
      ).rejects.toThrow("Invalid email or password");
    });

    it("should reject incorrect password", async () => {
      const hashed = await authUtils.hashPassword("correctPassword123");
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 1,
        email: "user@test.com",
        password: hashed,
        isEnabled: true,
        isVerified: true,
      });

      await expect(
        authService.login({ email: "user@test.com", password: "wrongPassword" })
      ).rejects.toThrow("Invalid email or password");
    });

    it("should reject disabled user with 403", async () => {
      const password = "correctPassword123";
      const hashed = await authUtils.hashPassword(password);
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 1,
        email: "disabled@test.com",
        password: hashed,
        isEnabled: false,
        isVerified: true,
      });

      await expect(
        authService.login({ email: "disabled@test.com", password })
      ).rejects.toThrow("User account is disabled");
    });

    it("should reject unverified user with 403", async () => {
      const password = "correctPassword123";
      const hashed = await authUtils.hashPassword(password);
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 1,
        email: "unverified@test.com",
        password: hashed,
        isEnabled: true,
        isVerified: false,
      });

      await expect(
        authService.login({ email: "unverified@test.com", password })
      ).rejects.toThrow("User account is not verified");
    });

    it("should succeed and return token for valid credentials", async () => {
      const password = "correctPassword123";
      const hashed = await authUtils.hashPassword(password);
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 1,
        email: "creator@test.com",
        password: hashed,
        name: "Creator",
        phoneNumber: null,
        isEnabled: true,
        isVerified: true,
        teamId: 10,
        team: { name: "Creator Team" },
      });

      const result = await authService.login({ email: "creator@test.com", password });
      expect(result.token).toBeDefined();
      expect(result.user.id).toBe(1);
      expect(result.user.teamId).toBe(10);
    });
  });
});
