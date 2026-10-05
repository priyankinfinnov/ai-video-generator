import fs from "fs";
import path from "path";
import { config } from "../config/env";
import { prisma } from "../config/db";
import { ShortsClip, SocialPlatform, UploadStatus } from "@prisma/client";
import { socialAuthService } from "./socialAuth.service";

export interface InstagramPublishResult {
  mediaId: string;
  instagramUrl: string;
}

export class InstagramPublishService {
  /**
   * Publishes a vertical 9:16 ShortsClip to Instagram as an Instagram Reel.
   */
  async publishReel(
    clip: ShortsClip,
    personaId: number,
    options: { captionSuffix?: string; customCaption?: string } = {}
  ): Promise<InstagramPublishResult> {
    const videoFilePath = clip.videoPath || clip.rawVideoPath;
    if (!videoFilePath || !fs.existsSync(videoFilePath)) {
      throw new Error(`Video file for Shorts Clip #${clip.id} not found at ${videoFilePath}`);
    }

    const account = await prisma.personaSocialAccount.findUnique({
      where: { personaId_platform: { personaId, platform: SocialPlatform.INSTAGRAM } },
    });

    if (!account) {
      throw new Error(`No Instagram account connected for Persona #${personaId}`);
    }

    // Set clip status to UPLOADING in DB
    await prisma.shortsClip.update({
      where: { id: clip.id },
      data: { instagramStatus: UploadStatus.UPLOADING },
    });

    const caption = options.customCaption
      ? options.customCaption.slice(0, 2200)
      : `${clip.title}\n\n${clip.shortsTranscript}${
          options.captionSuffix ? `\n\n${options.captionSuffix}` : "\n\n#Reels #Shorts #Viral"
        }`.slice(0, 2200);

    try {
      // Dev / Mock simulation mode
      if (!config.INSTAGRAM_CLIENT_ID || account.accessToken === "mock_long_lived_token") {
        console.log(`[InstagramPublishService]: 🧪 Mock mode publishing Reel for Shorts Clip #${clip.id}`);
        const mockShortcode = `C_${clip.id}_${Date.now().toString(36)}`;
        const mockMediaId = `ig_media_${clip.id}_${Date.now()}`;
        const instagramUrl = `https://www.instagram.com/reel/${mockShortcode}/`;

        const result: InstagramPublishResult = {
          mediaId: mockMediaId,
          instagramUrl,
        };

        await prisma.shortsClip.update({
          where: { id: clip.id },
          data: {
            instagramStatus: UploadStatus.PUBLISHED,
            instagramMediaId: result.mediaId,
            instagramUrl: result.instagramUrl,
            instagramUploadedAt: new Date(),
            instagramErrorMessage: null,
          },
        });

        return result;
      }

      // Auto-validate and auto-refresh token if needed
      const validToken = await socialAuthService.ensureValidInstagramToken(personaId, account.teamId);
      const accessToken = validToken.replace(/^Bearer\s+/i, '');
      const igUserId = account.accountId;
      const fileSize = fs.statSync(videoFilePath).size;

      if (config.INSTAGRAM_AUTH_TYPE === "instagram") {
        // Direct Instagram Login flow (graph.instagram.com)
        // Requires a public video_url as graph.instagram.com does not support upload_type=resumable
        const apiBaseHost = "https://graph.instagram.com/v20.0";

        let publicBaseUrl = "http://localhost:6001";
        try {
          if (config.INSTAGRAM_REDIRECT_URI) {
            publicBaseUrl = new URL(config.INSTAGRAM_REDIRECT_URI).origin;
          }
        } catch {
          // fallback if URL parsing fails
        }

        const relativePath = path.relative(process.cwd(), videoFilePath).replace(/\\/g, "/");
        const publicVideoUrl = `${publicBaseUrl}/${relativePath.startsWith("/") ? relativePath.slice(1) : relativePath}`;

        if (publicVideoUrl.includes("localhost") || publicVideoUrl.includes("127.0.0.1")) {
          throw new Error(
            "Direct Instagram API requires a publicly accessible video URL. Please set INSTAGRAM_REDIRECT_URI in .env to your public domain/ngrok URL (e.g., https://your-tunnel.ngrok-free.app/api/auth/instagram/callback)."
          );
        }

        console.log(
          `[InstagramPublishService]: 📸 Initializing Reel container for Clip #${clip.id} via Direct Instagram API (${publicVideoUrl})...`
        );

        // Step 1: Create Container via public video_url using numeric Instagram User ID or 'me'
        // Meta's graph.instagram.com expects parameters as URL query parameters with POST
        const targetUser = igUserId && !igUserId.startsWith("IG_") ? igUserId : "me";
        const initParams = new URLSearchParams({
          media_type: "REELS",
          video_url: publicVideoUrl,
          caption,
          access_token: accessToken,
        });
        const initUrl = `${apiBaseHost}/${targetUser}/media?${initParams.toString()}`;
        const initRes = await fetch(initUrl, {
          method: "POST",
        });

        const initData = (await initRes.json()) as {
          id?: string;
          error?: { message: string; code?: number; type?: string; error_subcode?: number; fbtrace_id?: string };
        };
        if (!initRes.ok || !initData.id) {
          console.error(`[InstagramPublishService]: Meta container init failed (status ${initRes.status}):`, JSON.stringify(initData, null, 2));
          let errorMsg = initData.error?.message || "Failed to initialize Instagram Reel container";
          if (
            initData.error?.code === 190 ||
            errorMsg.toLowerCase().includes("session has expired") ||
            errorMsg.toLowerCase().includes("cannot parse access token") ||
            errorMsg.toLowerCase().includes("invalid oauth access token")
          ) {
            await prisma.personaSocialAccount.updateMany({
              where: { personaId, platform: SocialPlatform.INSTAGRAM },
              data: { tokenExpiresAt: new Date(0) },
            });
            errorMsg = "Your Instagram login session has expired or is invalid. Please re-authenticate your Instagram account under Persona Settings -> Automations.";
          }
          throw new Error(errorMsg);
        }

        const containerId = initData.id;

        // Step 2: Poll Container Status until FINISHED
        console.log(`[InstagramPublishService]: ⏳ Waiting for Instagram Reel processing (container #${containerId})...`);
        let isFinished = false;
        const maxAttempts = 90; // 90 * 4s = up to 6 minutes for slow internet connections
        let attempts = 0;

        while (!isFinished && attempts < maxAttempts) {
          attempts++;
          await new Promise((resolve) => setTimeout(resolve, 4000));

          const statusUrl = `${apiBaseHost}/${containerId}?fields=status_code&access_token=${accessToken}`;
          const statusRes = await fetch(statusUrl);
          const statusData = (await statusRes.json()) as { status_code?: string; error?: { message: string; code?: number } };

          if (statusRes.ok && statusData.status_code === "FINISHED") {
            isFinished = true;
            break;
          }

          if (statusRes.ok && statusData.status_code === "ERROR") {
            throw new Error("Instagram Reel processing failed on Meta servers with status ERROR");
          }

          if (statusData.status_code === "IN_PROGRESS") {
            console.log(`[InstagramPublishService]: ⏳ Container #${containerId} is still processing (attempt ${attempts}/${maxAttempts})...`);
          } else if (statusData.error) {
            console.warn(`[InstagramPublishService]: Transient container status polling notice (attempt ${attempts}/${maxAttempts}):`, statusData.error.message);
          }
        }

        if (!isFinished) {
          throw new Error("Timed out waiting for Instagram Reel container processing to finish");
        }

        // Step 3: Publish Reel via URL query parameters
        console.log(`[InstagramPublishService]: 🚀 Publishing Reel container #${containerId}...`);
        const publishParams = new URLSearchParams({
          creation_id: containerId,
          access_token: accessToken,
        });
        const publishUrl = `${apiBaseHost}/${targetUser}/media_publish?${publishParams.toString()}`;
        const publishRes = await fetch(publishUrl, {
          method: "POST",
        });

        const publishData = (await publishRes.json()) as { id?: string; error?: { message: string; code?: number } };
        if (!publishRes.ok || !publishData.id) {
          console.error(`[InstagramPublishService]: Meta publish failed (status ${publishRes.status}):`, JSON.stringify(publishData, null, 2));
          let errorMsg = publishData.error?.message || "Failed to publish Instagram Reel";
          if (
            publishData.error?.code === 190 ||
            errorMsg.toLowerCase().includes("session has expired") ||
            errorMsg.toLowerCase().includes("cannot parse access token") ||
            errorMsg.toLowerCase().includes("invalid oauth access token")
          ) {
            await prisma.personaSocialAccount.updateMany({
              where: { personaId, platform: SocialPlatform.INSTAGRAM },
              data: { tokenExpiresAt: new Date(0) },
            });
            errorMsg = "Your Instagram login session has expired or is invalid. Please re-authenticate your Instagram account under Persona Settings -> Automations.";
          }
          throw new Error(errorMsg);
        }

        const mediaId = publishData.id;

        // Step 4: Query Permalink
        let instagramUrl = `https://www.instagram.com/reel/${mediaId}/`;
        try {
          const permalinkUrl = `${apiBaseHost}/${mediaId}?fields=permalink&access_token=${accessToken}`;
          const permalinkRes = await fetch(permalinkUrl);
          const permalinkData = (await permalinkRes.json()) as { permalink?: string };
          if (permalinkData.permalink) {
            instagramUrl = permalinkData.permalink;
          }
        } catch (permalinkErr) {
          console.warn("[InstagramPublishService]: Could not retrieve permalink; using fallback URL:", permalinkErr);
        }

        const result: InstagramPublishResult = {
          mediaId,
          instagramUrl,
        };

        await prisma.shortsClip.update({
          where: { id: clip.id },
          data: {
            instagramStatus: UploadStatus.PUBLISHED,
            instagramMediaId: result.mediaId,
            instagramUrl: result.instagramUrl,
            instagramUploadedAt: new Date(),
            instagramErrorMessage: null,
          },
        });

        console.log(`[InstagramPublishService]: ✅ Shorts Clip #${clip.id} published to Instagram Reels! Link: ${result.instagramUrl}`);
        return result;
      } else {
        // Facebook Login for Business flow (graph.facebook.com) using resumable upload
        const apiBaseHost = "https://graph.facebook.com/v20.0";

        console.log(`[InstagramPublishService]: 📸 Initializing Reel container for Clip #${clip.id} (${fileSize} bytes) using ${apiBaseHost}...`);

        // Step 1: Create Resumable Container
        const initUrl = `${apiBaseHost}/${igUserId}/media`;
        const initRes = await fetch(initUrl, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            media_type: "REELS",
            upload_type: "resumable",
            caption,
            access_token: accessToken,
          }),
        });

        const initData = (await initRes.json()) as { id?: string; uri?: string; error?: { message: string; code?: number } };
        if (!initRes.ok || !initData.id || !initData.uri) {
          let errorMsg = initData.error?.message || "Failed to initialize Instagram Reel container";
          if (
            initData.error?.code === 190 ||
            errorMsg.toLowerCase().includes("session has expired") ||
            errorMsg.toLowerCase().includes("cannot parse access token") ||
            errorMsg.toLowerCase().includes("invalid oauth access token")
          ) {
            await prisma.personaSocialAccount.updateMany({
              where: { personaId, platform: SocialPlatform.INSTAGRAM },
              data: { tokenExpiresAt: new Date(0) },
            });
            errorMsg = "Your Facebook/Instagram login session has expired or is invalid. Please re-authenticate your account under Persona Settings -> Automations.";
          }
          throw new Error(errorMsg);
        }

        const containerId = initData.id;
        const uploadUri = initData.uri;

        // Step 2: Stream Video Binary to rupload
        console.log(`[InstagramPublishService]: 📤 Uploading video binary to Meta (${uploadUri})...`);
        const fileBuffer = fs.readFileSync(videoFilePath);

        const uploadRes = await fetch(uploadUri, {
          method: "POST",
          headers: {
            Authorization: `OAuth ${accessToken}`,
            offset: "0",
            file_size: fileSize.toString(),
            "Content-Type": "application/octet-stream",
          },
          body: fileBuffer,
        });

        if (!uploadRes.ok) {
          const uploadErrText = await uploadRes.text();
          throw new Error(`Failed to upload video data to Meta rupload: ${uploadErrText}`);
        }

        // Step 3: Poll Container Status until FINISHED
        console.log(`[InstagramPublishService]: ⏳ Waiting for Instagram Reel processing (container #${containerId})...`);
        let isFinished = false;
        const maxAttempts = 90; // 90 * 4s = up to 6 minutes for slow internet connections
        let attempts = 0;

        while (!isFinished && attempts < maxAttempts) {
          attempts++;
          await new Promise((resolve) => setTimeout(resolve, 4000));

          const statusUrl = `${apiBaseHost}/${containerId}?fields=status_code&access_token=${accessToken}`;
          const statusRes = await fetch(statusUrl);
          const statusData = (await statusRes.json()) as { status_code?: string; error?: { message: string; code?: number } };

          if (statusRes.ok && statusData.status_code === "FINISHED") {
            isFinished = true;
            break;
          }

          if (statusRes.ok && statusData.status_code === "ERROR") {
            throw new Error("Instagram Reel processing failed on Meta servers with status ERROR");
          }

          if (statusData.status_code === "IN_PROGRESS") {
            console.log(`[InstagramPublishService]: ⏳ Container #${containerId} is still processing (attempt ${attempts}/${maxAttempts})...`);
          } else if (statusData.error) {
            console.warn(`[InstagramPublishService]: Transient container status polling notice (attempt ${attempts}/${maxAttempts}):`, statusData.error.message);
          }
        }

        if (!isFinished) {
          throw new Error("Timed out waiting for Instagram Reel container processing to finish");
        }

        // Step 4: Publish Reel
        console.log(`[InstagramPublishService]: 🚀 Publishing Reel container #${containerId}...`);
        const publishUrl = `${apiBaseHost}/${igUserId}/media_publish`;
        const publishRes = await fetch(publishUrl, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            creation_id: containerId,
            access_token: accessToken,
          }),
        });

        const publishData = (await publishRes.json()) as { id?: string; error?: { message: string; code?: number } };
        if (!publishRes.ok || !publishData.id) {
          let errorMsg = publishData.error?.message || "Failed to publish Instagram Reel";
          if (
            publishData.error?.code === 190 ||
            errorMsg.toLowerCase().includes("session has expired") ||
            errorMsg.toLowerCase().includes("cannot parse access token") ||
            errorMsg.toLowerCase().includes("invalid oauth access token")
          ) {
            await prisma.personaSocialAccount.updateMany({
              where: { personaId, platform: SocialPlatform.INSTAGRAM },
              data: { tokenExpiresAt: new Date(0) },
            });
            errorMsg = "Your Facebook/Instagram login session has expired or is invalid. Please re-authenticate your account under Persona Settings -> Automations.";
          }
          throw new Error(errorMsg);
        }

        const mediaId = publishData.id;

        // Step 5: Query Permalink
        let instagramUrl = `https://www.instagram.com/reel/${mediaId}/`;
        try {
          const permalinkUrl = `${apiBaseHost}/${mediaId}?fields=permalink&access_token=${accessToken}`;
          const permalinkRes = await fetch(permalinkUrl);
          const permalinkData = (await permalinkRes.json()) as { permalink?: string };
          if (permalinkData.permalink) {
            instagramUrl = permalinkData.permalink;
          }
        } catch (permalinkErr) {
          console.warn("[InstagramPublishService]: Could not retrieve permalink; using fallback URL:", permalinkErr);
        }

        const result: InstagramPublishResult = {
          mediaId,
          instagramUrl,
        };

        await prisma.shortsClip.update({
          where: { id: clip.id },
          data: {
            instagramStatus: UploadStatus.PUBLISHED,
            instagramMediaId: result.mediaId,
            instagramUrl: result.instagramUrl,
            instagramUploadedAt: new Date(),
            instagramErrorMessage: null,
          },
        });

        console.log(`[InstagramPublishService]: ✅ Shorts Clip #${clip.id} published to Instagram Reels! Link: ${result.instagramUrl}`);
        return result;
      }
    } catch (publishErr) {
      const errMsg = publishErr instanceof Error ? publishErr.message : String(publishErr);
      console.error(`[InstagramPublishService]: ❌ Instagram Reel publish failed for Clip #${clip.id}:`, errMsg);

      const isAuthErr =
        errMsg.toLowerCase().includes("re-authenticate your account") ||
        errMsg.toLowerCase().includes("session has expired") ||
        errMsg.toLowerCase().includes("access token") ||
        errMsg.toLowerCase().includes("cannot parse access token") ||
        errMsg.toLowerCase().includes("invalid oauth access token");

      await prisma.shortsClip.update({
        where: { id: clip.id },
        data: {
          instagramStatus: isAuthErr ? UploadStatus.NOT_UPLOADED : UploadStatus.FAILED,
          instagramErrorMessage: errMsg,
        },
      });

      throw publishErr;
    }
  }
}

export const instagramPublishService = new InstagramPublishService();
