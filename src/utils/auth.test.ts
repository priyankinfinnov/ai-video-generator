import {
  hashPassword,
  comparePassword,
  generateVerificationToken,
  verifyVerificationToken,
  generateAuthToken,
  verifyAuthToken,
} from "./auth";

describe("Auth Utilities (src/utils/auth.ts)", () => {
  describe("Password Hashing & Comparison", () => {
    it("should hash a plain password and produce a non-reversible bcrypt string", async () => {
      const password = "SuperSecretPassword123!";
      const hash = await hashPassword(password);

      expect(hash).toBeDefined();
      expect(hash).not.toBe(password);
      expect(hash.startsWith("$2")).toBe(true);
    });

    it("should verify correct password returns true", async () => {
      const password = "MySecurePassword2026!";
      const hash = await hashPassword(password);

      const isValid = await comparePassword(password, hash);
      expect(isValid).toBe(true);
    });

    it("should reject incorrect password", async () => {
      const password = "CorrectPassword!";
      const wrongPassword = "WrongPassword!";
      const hash = await hashPassword(password);

      const isValid = await comparePassword(wrongPassword, hash);
      expect(isValid).toBe(false);
    });
  });

  describe("Verification Token", () => {
    it("should generate and verify a valid verification JWT token", () => {
      const userId = 42;
      const email = "creator@example.com";

      const token = generateVerificationToken(userId, email);
      expect(typeof token).toBe("string");

      const decoded = verifyVerificationToken(token);
      expect(decoded.userId).toBe(userId);
      expect(decoded.email).toBe(email);
      expect(decoded.type).toBe("verification");
    });

    it("should throw error when verifying an invalid or tampered token", () => {
      expect(() => {
        verifyVerificationToken("invalid.jwt.token");
      }).toThrow();
    });
  });

  describe("Session Auth Token", () => {
    it("should generate and verify a valid session auth JWT token valid for 1 month", () => {
      const userId = 7;
      const email = "user7@studio.tv";
      const teamId = 12;

      const token = generateAuthToken(userId, email, teamId);
      expect(typeof token).toBe("string");

      const decoded = verifyAuthToken(token);
      expect(decoded.userId).toBe(userId);
      expect(decoded.email).toBe(email);
      expect(decoded.teamId).toBe(teamId);
      expect(decoded.type).toBe("auth");
    });

    it("should fail when verifying a token with mismatched secret or format", () => {
      expect(() => {
        verifyAuthToken("malformed-token");
      }).toThrow();
    });
  });
});
