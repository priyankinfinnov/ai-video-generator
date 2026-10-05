import { google } from "googleapis";
import { config } from "../config/env";
import { prisma } from "../config/db";
import { SocialPlatform, PersonaSocialAccount } from "@prisma/client";

export interface OAuthStatePayload {
  personaId: number;
  teamId: number;
  userId: number;
  nonce: string;
}

export interface SanitizedSocialAccount {
  id: number;
  platform: SocialPlatform;
  accountId: string;
  accountName: string | null;
  accountPicture: string | null;
  tokenExpiresAt: Date | null;
  isConnected: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export class SocialAuthService {
  /**
   * Encodes state payload to URL-safe base64.
   */
  encodeState(payload: OAuthStatePayload): string {
    return Buffer.from(JSON.stringify(payload)).toString("base64url");
  }

  /**
   * Decodes URL-safe base64 state parameter.
   */
  decodeState(stateString: string): OAuthStatePayload {
    try {
      const json = Buffer.from(stateString, "base64url").toString("utf-8");
      const parsed = JSON.parse(json);
      if (!parsed.personaId || !parsed.teamId) {
        throw new Error("Invalid state payload");
      }
      return parsed as OAuthStatePayload;
    } catch {
      throw new Error("Failed to parse OAuth state parameter");
    }
  }

  /**
   * Generates Google OAuth 2.0 authorization URL for YouTube Data API.
   */
  generateYouTubeAuthUrl(personaId: number, teamId: number, userId: number): string {
    if (!config.GOOGLE_CLIENT_ID || !config.GOOGLE_CLIENT_SECRET) {
      // Mock / Dev fallback URL if credentials are not configured yet
      const state = this.encodeState({ personaId, teamId, userId, nonce: "dev-nonce" });
      return `${config.FRONTEND_URL}/personas/${personaId}?tab=automations&mockConnected=youtube&state=${state}`;
    }

    const oauth2Client = new google.auth.OAuth2(
      config.GOOGLE_CLIENT_ID,
      config.GOOGLE_CLIENT_SECRET,
      config.GOOGLE_REDIRECT_URI
    );

    const scopes = [
      "https://www.googleapis.com/auth/youtube.upload",
      "https://www.googleapis.com/auth/youtube.readonly",
      "https://www.googleapis.com/auth/userinfo.profile",
    ];

    const state = this.encodeState({ personaId, teamId, userId, nonce: Date.now().toString() });

    return oauth2Client.generateAuthUrl({
      access_type: "offline",
      scope: scopes,
      prompt: "consent",
      state,
    });
  }

  /**
   * Handles Google OAuth callback code exchange and updates PersonaSocialAccount.
   */
  async handleYouTubeCallback(code: string, state: string): Promise<{ personaId: number; channelTitle: string }> {
    const statePayload = this.decodeState(state);
    const { personaId, teamId } = statePayload;

    const persona = await prisma.persona.findFirst({
      where: { id: personaId, teamId },
    });
    if (!persona) {
      throw new Error(`Persona #${personaId} not found in team #${teamId}`);
    }

    // Mock exchange if in dev without client ID
    if (!config.GOOGLE_CLIENT_ID || code === "mock_code") {
      const mockAccountId = `UC_MOCK_${personaId}_${Date.now()}`;
      const mockChannelTitle = `${persona.name}'s YouTube Channel (Mock)`;
      await prisma.personaSocialAccount.upsert({
        where: { personaId_platform: { personaId, platform: SocialPlatform.YOUTUBE } },
        update: {
          accountId: mockAccountId,
          accountName: mockChannelTitle,
          accessToken: "mock_access_token",
          refreshToken: "mock_refresh_token",
          tokenExpiresAt: new Date(Date.now() + 3600 * 1000),
          updatedAt: new Date(),
        },
        create: {
          teamId,
          personaId,
          platform: SocialPlatform.YOUTUBE,
          accountId: mockAccountId,
          accountName: mockChannelTitle,
          accessToken: "mock_access_token",
          refreshToken: "mock_refresh_token",
          tokenExpiresAt: new Date(Date.now() + 3600 * 1000),
        },
      });
      return { personaId, channelTitle: mockChannelTitle };
    }

    const oauth2Client = new google.auth.OAuth2(
      config.GOOGLE_CLIENT_ID,
      config.GOOGLE_CLIENT_SECRET,
      config.GOOGLE_REDIRECT_URI
    );

    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);

    if (!tokens.access_token) {
      throw new Error("Did not receive access token from Google OAuth");
    }

    const youtube = google.youtube({ version: "v3", auth: oauth2Client });
    const channelRes = await youtube.channels.list({
      part: ["snippet"],
      mine: true,
    });

    const channelItem = channelRes.data.items?.[0];
    const accountId = String(channelItem?.id || `UC_${Date.now()}`);
    const accountName = String(channelItem?.snippet?.title || `${persona.name} YouTube Channel`);
    const accountPicture = channelItem?.snippet?.thumbnails?.default?.url ? String(channelItem.snippet.thumbnails.default.url) : null;

    await prisma.personaSocialAccount.upsert({
      where: {
        personaId_platform: { personaId, platform: SocialPlatform.YOUTUBE },
      },
      update: {
        accountId,
        accountName,
        accountPicture,
        accessToken: tokens.access_token,
        ...(tokens.refresh_token ? { refreshToken: tokens.refresh_token } : {}),
        tokenExpiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
        scope: tokens.scope || null,
        metadata: channelItem ? (channelItem as unknown as object) : undefined,
        updatedAt: new Date(),
      },
      create: {
        teamId,
        personaId,
        platform: SocialPlatform.YOUTUBE,
        accountId,
        accountName,
        accountPicture,
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token || null,
        tokenExpiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
        scope: tokens.scope || null,
        metadata: channelItem ? (channelItem as unknown as object) : undefined,
      },
    });

    return { personaId, channelTitle: accountName };
  }

  /**
   * Retrieves an authenticated Google OAuth2 client with auto-refreshed access tokens.
   */
  async getValidYouTubeClient(
    personaId: number,
    teamId: number
  ): Promise<{ oauth2Client: InstanceType<typeof google.auth.OAuth2>; account: PersonaSocialAccount }> {
    const account = await prisma.personaSocialAccount.findUnique({
      where: { personaId_platform: { personaId, platform: SocialPlatform.YOUTUBE } },
    });

    if (!account) {
      throw new Error(`No YouTube account connected for Persona #${personaId}`);
    }

    if (account.teamId !== teamId) {
      throw new Error(`Unauthorized team access to Persona #${personaId} YouTube account`);
    }

    const oauth2Client = new google.auth.OAuth2(
      config.GOOGLE_CLIENT_ID,
      config.GOOGLE_CLIENT_SECRET,
      config.GOOGLE_REDIRECT_URI
    );

    oauth2Client.setCredentials({
      access_token: account.accessToken,
      refresh_token: account.refreshToken || undefined,
    });

    // Check if token expires within 5 minutes
    const now = Date.now();
    const expiresAt = account.tokenExpiresAt ? account.tokenExpiresAt.getTime() : 0;
    const isExpired = expiresAt - now < 5 * 60 * 1000;

    if (isExpired && account.refreshToken && config.GOOGLE_CLIENT_ID) {
      try {
        console.log(`[SocialAuthService]: Refreshing YouTube access token for Persona #${personaId}...`);
        const { credentials } = await oauth2Client.refreshAccessToken();
        if (credentials.access_token) {
          await prisma.personaSocialAccount.update({
            where: { id: account.id },
            data: {
              accessToken: credentials.access_token,
              tokenExpiresAt: credentials.expiry_date ? new Date(credentials.expiry_date) : null,
              updatedAt: new Date(),
            },
          });
          account.accessToken = credentials.access_token;
        }
      } catch (refreshErr) {
        console.error(`[SocialAuthService]: Failed to refresh YouTube token for Persona #${personaId}:`, refreshErr);
        throw new Error(
          `YouTube access token for Persona #${personaId} is expired and could not be refreshed (${refreshErr instanceof Error ? refreshErr.message : String(refreshErr)}). Please reconnect YouTube in Persona Social Integrations.`
        );
      }
    } else if (isExpired && !account.refreshToken && config.GOOGLE_CLIENT_ID) {
      throw new Error(
        `YouTube access token for Persona #${personaId} has expired and no refresh token is available. Please reconnect YouTube in Persona Social Integrations.`
      );
    }

    return { oauth2Client, account };
  }

  /**
   * Ensures an Instagram access token is valid and auto-refreshes long-lived tokens if expiring.
   */
  async ensureValidInstagramToken(personaId: number, teamId: number): Promise<string> {
    const account = await prisma.personaSocialAccount.findUnique({
      where: { personaId_platform: { personaId, platform: SocialPlatform.INSTAGRAM } },
    });

    if (!account) {
      throw new Error(`No Instagram account connected for Persona #${personaId}`);
    }

    if (account.teamId !== teamId) {
      throw new Error(`Unauthorized team access to Persona #${personaId} Instagram account`);
    }

    if (!config.INSTAGRAM_CLIENT_ID || account.accessToken === "mock_long_lived_token") {
      return account.accessToken;
    }

    const now = Date.now();
    const hasExpiry = account.tokenExpiresAt !== null;
    const expiresAt = hasExpiry ? account.tokenExpiresAt!.getTime() : null;
    const isExplicitlyInvalidated = expiresAt !== null && expiresAt === 0;
    const isExpired = expiresAt !== null && expiresAt <= now;
    const isExpiringSoon = expiresAt !== null && !isExpired && (expiresAt - now < 7 * 24 * 3600 * 1000);

    if (isExplicitlyInvalidated) {
      throw new Error(
        "Instagram access token has expired or is invalid. Please re-authenticate your Instagram account under Persona Settings -> Automations."
      );
    }

    if (isExpired) {
      console.warn(`[SocialAuthService]: Instagram token for Persona #${personaId} has expired. Attempting refresh...`);
    }

    if ((isExpiringSoon || isExpired) && config.INSTAGRAM_AUTH_TYPE === "instagram") {
      try {
        console.log(`[SocialAuthService]: Refreshing long-lived Instagram access token for Persona #${personaId}...`);
        const refreshUrl = `https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${account.accessToken}`;
        const res = await fetch(refreshUrl);
        const data = (await res.json()) as { access_token?: string; expires_in?: number; error?: { message: string } };

        if (res.ok && data.access_token) {
          const newExpiresAt = new Date(Date.now() + (data.expires_in || 60 * 24 * 3600) * 1000);
          await prisma.personaSocialAccount.update({
            where: { id: account.id },
            data: {
              accessToken: data.access_token,
              tokenExpiresAt: newExpiresAt,
              updatedAt: new Date(),
            },
          });
          console.log(`[SocialAuthService]: ✅ Successfully refreshed Instagram access token (valid until ${newExpiresAt.toISOString()})`);
          return data.access_token;
        } else {
          console.warn(`[SocialAuthService]: Could not auto-refresh Instagram token:`, data.error?.message || res.statusText);
        }
      } catch (err) {
        console.warn(`[SocialAuthService]: Failed to refresh Instagram token for Persona #${personaId}:`, err);
      }
    }

    if (isExpired) {
      throw new Error(
        "Instagram access token has expired. Please re-authenticate your Instagram account under Persona Settings -> Automations."
      );
    }

    return account.accessToken;
  }

  /**
   * Generates Meta OAuth authorization URL for Instagram Reels publishing.
   * Supports both Facebook Login for Business (default) and Direct Instagram Login.
   */
  generateInstagramAuthUrl(personaId: number, teamId: number, userId: number): string {
    const state = this.encodeState({ personaId, teamId, userId, nonce: Date.now().toString() });

    if (!config.INSTAGRAM_CLIENT_ID || !config.INSTAGRAM_CLIENT_SECRET) {
      return `${config.FRONTEND_URL}/personas/${personaId}?tab=automations&mockConnected=instagram&state=${state}`;
    }

    const redirectUri = encodeURIComponent(config.INSTAGRAM_REDIRECT_URI);

    if (config.INSTAGRAM_AUTH_TYPE === "instagram") {
      // Direct Instagram Login for Business
      const scopes = ["instagram_business_basic", "instagram_business_content_publish"].join(",");
      return `https://www.instagram.com/oauth/authorize?enable_fb_login=0&force_authentication=1&client_id=${config.INSTAGRAM_CLIENT_ID}&redirect_uri=${redirectUri}&scope=${scopes}&response_type=code&state=${state}`;
    }

    // Default: Facebook Login for Business (Instagram Graph API)
    const scopes = ["instagram_basic", "instagram_content_publish", "pages_show_list"].join(",");
    return `https://www.facebook.com/v20.0/dialog/oauth?client_id=${config.INSTAGRAM_CLIENT_ID}&redirect_uri=${redirectUri}&scope=${scopes}&response_type=code&state=${state}`;
  }

  /**
   * Handles Instagram OAuth callback code exchange (Short-Lived -> Long-Lived Token).
   */
  async handleInstagramCallback(code: string, state: string): Promise<{ personaId: number; username: string }> {
    const statePayload = this.decodeState(state);
    const { personaId, teamId } = statePayload;

    const persona = await prisma.persona.findFirst({
      where: { id: personaId, teamId },
    });
    if (!persona) {
      throw new Error(`Persona #${personaId} not found in team #${teamId}`);
    }

    // Mock exchange if in dev without client ID
    if (!config.INSTAGRAM_CLIENT_ID || code === "mock_code") {
      const mockAccountId = `IG_MOCK_${personaId}_${Date.now()}`;
      const mockUsername = `${persona.name.toLowerCase().replace(/\s+/g, "_")}_reels`;
      await prisma.personaSocialAccount.upsert({
        where: { personaId_platform: { personaId, platform: SocialPlatform.INSTAGRAM } },
        update: {
          accountId: mockAccountId,
          accountName: `@${mockUsername}`,
          accessToken: "mock_long_lived_token",
          tokenExpiresAt: new Date(Date.now() + 60 * 24 * 3600 * 1000),
          updatedAt: new Date(),
        },
        create: {
          teamId,
          personaId,
          platform: SocialPlatform.INSTAGRAM,
          accountId: mockAccountId,
          accountName: `@${mockUsername}`,
          accessToken: "mock_long_lived_token",
          tokenExpiresAt: new Date(Date.now() + 60 * 24 * 3600 * 1000),
        },
      });
      return { personaId, username: `@${mockUsername}` };
    }

    let accessToken: string;
    let expiresIn: number;
    let accountId = `IG_${Date.now()}`;
    let accountName = `@${persona.name.toLowerCase()}`;
    let accountPicture: string | null = null;

    if (config.INSTAGRAM_AUTH_TYPE === "instagram") {
      // 1. Direct Instagram token exchange
      const tokenUrl = "https://api.instagram.com/oauth/access_token";
      const shortTokenRes = await fetch(tokenUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: config.INSTAGRAM_CLIENT_ID,
          client_secret: config.INSTAGRAM_CLIENT_SECRET,
          grant_type: "authorization_code",
          redirect_uri: config.INSTAGRAM_REDIRECT_URI,
          code,
        }),
      });

      const shortTokenData = (await shortTokenRes.json()) as { access_token?: string; user_id?: string | number; error_message?: string; error?: { message: string } };
      if (!shortTokenRes.ok || !shortTokenData.access_token) {
        throw new Error(shortTokenData.error_message || shortTokenData.error?.message || "Failed to exchange Instagram authorization code");
      }

      // 2. Exchange for 60-day long-lived token (if applicable for Basic Display tokens)
      accessToken = shortTokenData.access_token;
      expiresIn = 60 * 24 * 3600;

      try {
        const longTokenUrl = `https://graph.instagram.com/access_token?grant_type=ig_exchange_token&client_secret=${config.INSTAGRAM_CLIENT_SECRET}&access_token=${shortTokenData.access_token}`;
        const longTokenRes = await fetch(longTokenUrl);
        const longTokenData = (await longTokenRes.json()) as { access_token?: string; expires_in?: number; error?: { message: string } };

        if (longTokenRes.ok && longTokenData.access_token) {
          console.log("[SocialAuthService]: ✅ Successfully exchanged for long-lived Instagram token");
          accessToken = longTokenData.access_token;
          expiresIn = longTokenData.expires_in || 60 * 24 * 3600;
        } else {
          console.warn("[SocialAuthService]: Long-lived exchange notice (using primary access token):", longTokenData.error?.message || longTokenRes.statusText);
        }
      } catch (exchangeErr) {
        console.warn("[SocialAuthService]: Long-lived token exchange skipped, using initial token:", exchangeErr);
      }

      // 3. Query Instagram User profile with valid fields (id, username, account_type)
      const profileUrl = `https://graph.instagram.com/v20.0/me?fields=id,username,account_type&access_token=${accessToken}`;
      const profileRes = await fetch(profileUrl);
      const profileData = (await profileRes.json()) as { id?: string | number; username?: string; account_type?: string; error?: { message: string } };

      if (!profileRes.ok) {
        console.warn("[SocialAuthService]: Warning fetching profile details from /me:", profileData.error?.message || profileRes.statusText);
      }

      const rawId = profileData.id ?? shortTokenData.user_id ?? `IG_${Date.now()}`;
      accountId = String(rawId);
      accountName = profileData.username ? `@${profileData.username}` : `@${persona.name.toLowerCase()}`;
      accountPicture = null;
    } else {
      // 1. Exchange authorization code for short-lived token via Facebook Graph API
      const tokenUrl = "https://graph.facebook.com/v20.0/oauth/access_token";
      const shortTokenRes = await fetch(tokenUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: config.INSTAGRAM_CLIENT_ID,
          client_secret: config.INSTAGRAM_CLIENT_SECRET,
          grant_type: "authorization_code",
          redirect_uri: config.INSTAGRAM_REDIRECT_URI,
          code,
        }),
      });

      const shortTokenData = (await shortTokenRes.json()) as { access_token?: string; error?: { message: string } };
      if (!shortTokenRes.ok || !shortTokenData.access_token) {
        throw new Error(shortTokenData.error?.message || "Failed to exchange Instagram authorization code");
      }

      // 2. Exchange short-lived token for 60-day long-lived token
      const longTokenUrl = `https://graph.facebook.com/v20.0/oauth/access_token?grant_type=fb_exchange_token&client_id=${config.INSTAGRAM_CLIENT_ID}&client_secret=${config.INSTAGRAM_CLIENT_SECRET}&fb_exchange_token=${shortTokenData.access_token}`;
      const longTokenRes = await fetch(longTokenUrl);
      const longTokenData = (await longTokenRes.json()) as { access_token?: string; expires_in?: number; error?: { message: string } };

      accessToken = longTokenData.access_token || shortTokenData.access_token;
      expiresIn = longTokenData.expires_in || 60 * 24 * 3600;

      // 3. Query Instagram Business Account ID from connected Facebook Pages
      const accountsUrl = `https://graph.facebook.com/v20.0/me/accounts?fields=id,name,access_token,instagram_business_account{id,username,name,profile_picture_url}&access_token=${accessToken}`;
      const accountsRes = await fetch(accountsUrl);
      const accountsData = (await accountsRes.json()) as {
        data?: Array<{
          id: string | number;
          name: string;
          access_token?: string;
          instagram_business_account?: {
            id: string | number;
            username?: string;
            name?: string;
            profile_picture_url?: string;
          };
        }>;
      };

      const pageWithIg = accountsData.data?.find((p) => p.instagram_business_account?.id);
      if (pageWithIg && pageWithIg.instagram_business_account) {
        const ig = pageWithIg.instagram_business_account;
        accountId = String(ig.id);
        accountName = ig.username ? `@${ig.username}` : (ig.name ? `@${ig.name}` : `@${pageWithIg.name}`);
        accountPicture = ig.profile_picture_url ? String(ig.profile_picture_url) : null;
        if (pageWithIg.access_token) {
          accessToken = pageWithIg.access_token;
        }
      } else {
        // Fallback: Query /me directly
        const profileUrl = `https://graph.facebook.com/v20.0/me?fields=id,name&access_token=${accessToken}`;
        const profileRes = await fetch(profileUrl);
        const profileData = (await profileRes.json()) as { id?: string | number; name?: string };
        if (profileData.id) {
          accountId = String(profileData.id);
          accountName = profileData.name ? `@${profileData.name}` : accountName;
        }
      }
    }

    const finalAccountId = String(accountId);
    const finalAccountName = String(accountName);
    const finalAccessToken = String(accessToken);

    await prisma.personaSocialAccount.upsert({
      where: {
        personaId_platform: { personaId, platform: SocialPlatform.INSTAGRAM },
      },
      update: {
        accountId: finalAccountId,
        accountName: finalAccountName,
        accountPicture: accountPicture ? String(accountPicture) : null,
        accessToken: finalAccessToken,
        tokenExpiresAt: new Date(Date.now() + expiresIn * 1000),
        updatedAt: new Date(),
      },
      create: {
        teamId,
        personaId,
        platform: SocialPlatform.INSTAGRAM,
        accountId: finalAccountId,
        accountName: finalAccountName,
        accountPicture: accountPicture ? String(accountPicture) : null,
        accessToken: finalAccessToken,
        tokenExpiresAt: new Date(Date.now() + expiresIn * 1000),
      },
    });

    return { personaId, username: finalAccountName };
  }

  /**
   * Lists connected social accounts for a persona, sanitizing sensitive tokens.
   */
  async listPersonaSocialAccounts(personaId: number, teamId: number): Promise<SanitizedSocialAccount[]> {
    const accounts = await prisma.personaSocialAccount.findMany({
      where: { personaId, teamId },
      orderBy: { platform: "asc" },
    });

    return accounts.map((acc) => ({
      id: acc.id,
      platform: acc.platform,
      accountId: acc.accountId,
      accountName: acc.accountName,
      accountPicture: acc.accountPicture,
      tokenExpiresAt: acc.tokenExpiresAt,
      isConnected: true,
      createdAt: acc.createdAt,
      updatedAt: acc.updatedAt,
    }));
  }

  /**
   * Disconnects and deletes a social account from a persona.
   */
  async disconnectSocialAccount(personaId: number, platform: SocialPlatform, teamId: number): Promise<void> {
    const existing = await prisma.personaSocialAccount.findFirst({
      where: { personaId, platform, teamId },
    });
    if (!existing) {
      throw new Error(`No ${platform} account found for Persona #${personaId}`);
    }

    await prisma.personaSocialAccount.delete({
      where: { id: existing.id },
    });
  }
}

export const socialAuthService = new SocialAuthService();
