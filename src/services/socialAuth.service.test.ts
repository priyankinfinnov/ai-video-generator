import { socialAuthService } from "./socialAuth.service";
import { prisma } from "../config/db";
import { SocialPlatform } from "@prisma/client";

jest.mock("../config/db", () => ({
  prisma: {
    persona: {
      findFirst: jest.fn(),
    },
    personaSocialAccount: {
      upsert: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      delete: jest.fn(),
      update: jest.fn(),
    },
  },
}));

describe("SocialAuthService", () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  describe("state encoding & decoding", () => {
    it("should encode and decode state payload reliably", () => {
      const payload = {
        personaId: 5,
        teamId: 2,
        userId: 10,
        nonce: "test-nonce-123",
      };

      const encoded = socialAuthService.encodeState(payload);
      expect(typeof encoded).toBe("string");

      const decoded = socialAuthService.decodeState(encoded);
      expect(decoded.personaId).toBe(5);
      expect(decoded.teamId).toBe(2);
      expect(decoded.userId).toBe(10);
    });

    it("should throw error for invalid state string", () => {
      expect(() => socialAuthService.decodeState("invalid-state")).toThrow();
    });
  });

  describe("generateYouTubeAuthUrl", () => {
    it("should generate a valid YouTube consent URL or mock dev URL", () => {
      const url = socialAuthService.generateYouTubeAuthUrl(5, 1, 10);
      expect(typeof url).toBe("string");
      expect(url.length).toBeGreaterThan(10);
    });
  });

  describe("generateInstagramAuthUrl", () => {
    it("should generate a valid Meta / Instagram consent URL or mock dev URL", () => {
      const url = socialAuthService.generateInstagramAuthUrl(5, 1, 10);
      expect(typeof url).toBe("string");
      expect(url.length).toBeGreaterThan(10);
    });
  });

  describe("listPersonaSocialAccounts", () => {
    it("should list connected social accounts and sanitize sensitive tokens", async () => {
      const mockAccounts = [
        {
          id: 1,
          personaId: 5,
          teamId: 1,
          platform: SocialPlatform.YOUTUBE,
          accountId: "UC_12345",
          accountName: "Tech Reviews Channel",
          accountPicture: "https://example.com/avatar.jpg",
          accessToken: "secret_access_token_12345",
          refreshToken: "secret_refresh_token_67890",
          tokenExpiresAt: new Date(),
          scope: "https://www.googleapis.com/auth/youtube.upload",
          metadata: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ];

      (prisma.personaSocialAccount.findMany as jest.Mock).mockResolvedValue(mockAccounts);

      const result = await socialAuthService.listPersonaSocialAccounts(5, 1);

      expect(result).toHaveLength(1);
      expect(result[0].platform).toBe(SocialPlatform.YOUTUBE);
      expect(result[0].accountId).toBe("UC_12345");
      expect(result[0].accountName).toBe("Tech Reviews Channel");
      expect(result[0].isConnected).toBe(true);

      // Verify tokens are strictly NOT exposed
      expect((result[0] as unknown as Record<string, unknown>).accessToken).toBeUndefined();
      expect((result[0] as unknown as Record<string, unknown>).refreshToken).toBeUndefined();
    });
  });
});
