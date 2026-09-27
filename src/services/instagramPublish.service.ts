import fs from "fs";
import { config } from "../config/env";
import { prisma } from "../config/db";
import { ShortsClip, SocialPlatform, UploadStatus } from "@prisma/client";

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

      const accessToken = account.accessToken;
      const igUserId = account.accountId;
      const fileSize = fs.statSync(videoFilePath).size;

      console.log(`[InstagramPublishService]: 📸 Initializing Reel container for Clip #${clip.id} (${fileSize} bytes)...`);

      // Step 1: Create Resumable Container
      const initUrl = `https://graph.facebook.com/v20.0/${igUserId}/media`;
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

      const initData = (await initRes.json()) as { id?: string; uri?: string; error?: { message: string } };
      if (!initRes.ok || !initData.id || !initData.uri) {
        throw new Error(initData.error?.message || "Failed to initialize Instagram Reel container");
      }

      const containerId = initData.id;
      const uploadUri = initData.uri;

      // Step 2: Stream Video Binary to rupload.facebook.com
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
      const maxAttempts = 30; // 30 * 4s = up to 2 minutes
      let attempts = 0;

      while (!isFinished && attempts < maxAttempts) {
        attempts++;
        await new Promise((resolve) => setTimeout(resolve, 4000));

        const statusUrl = `https://graph.facebook.com/v20.0/${containerId}?fields=status_code&access_token=${accessToken}`;
        const statusRes = await fetch(statusUrl);
        const statusData = (await statusRes.json()) as { status_code?: string; error?: { message: string } };

        if (statusData.status_code === "FINISHED") {
          isFinished = true;
          break;
        }

        if (statusData.status_code === "ERROR") {
          throw new Error("Instagram Reel processing failed on Meta servers with status ERROR");
        }
      }

      if (!isFinished) {
        throw new Error("Timed out waiting for Instagram Reel container processing to finish");
      }

      // Step 4: Publish Reel
      console.log(`[InstagramPublishService]: 🚀 Publishing Reel container #${containerId}...`);
      const publishUrl = `https://graph.facebook.com/v20.0/${igUserId}/media_publish`;
      const publishRes = await fetch(publishUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          creation_id: containerId,
          access_token: accessToken,
        }),
      });

      const publishData = (await publishRes.json()) as { id?: string; error?: { message: string } };
      if (!publishRes.ok || !publishData.id) {
        throw new Error(publishData.error?.message || "Failed to publish Instagram Reel");
      }

      const mediaId = publishData.id;

      // Step 5: Query Permalink
      let instagramUrl = `https://www.instagram.com/reel/${mediaId}/`;
      try {
        const permalinkUrl = `https://graph.facebook.com/v20.0/${mediaId}?fields=permalink&access_token=${accessToken}`;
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
    } catch (publishErr) {
      const errMsg = publishErr instanceof Error ? publishErr.message : String(publishErr);
      console.error(`[InstagramPublishService]: ❌ Instagram Reel publish failed for Clip #${clip.id}:`, errMsg);

      await prisma.shortsClip.update({
        where: { id: clip.id },
        data: {
          instagramStatus: UploadStatus.FAILED,
          instagramErrorMessage: errMsg,
        },
      });

      throw publishErr;
    }
  }
}

export const instagramPublishService = new InstagramPublishService();
