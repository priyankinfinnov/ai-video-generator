import fs from "fs";
import path from "path";
import { google } from "googleapis";
import { config } from "../config/env";
import { prisma } from "../config/db";
import { socialAuthService } from "./socialAuth.service";
import { VideoProject, ShortsClip, UploadStatus, UploadType } from "@prisma/client";

export interface YouTubeUploadResult {
  videoId: string;
  youtubeUrl: string;
  youtubeStudioUrl: string;
  privacyStatus: string;
}

export function isYouTubeAuthError(errMsg: string): boolean {
  const lower = errMsg.toLowerCase();
  return (
    lower.includes("invalid_grant") ||
    lower.includes("invalid authentication credentials") ||
    lower.includes("unauthorized") ||
    lower.includes("oauth") ||
    lower.includes("reconnect youtube") ||
    lower.includes("token has been expired or revoked")
  );
}

export class YouTubeUploadService {
  /**
   * Resolves the primary 1440p high-resolution master video file for a VideoProject.
   */
  resolveMasterVideoFile(project: VideoProject): string {
    const projectDir = project.exportDirectory || path.join(config.ASSET_STORE_DIR, `project_${project.id}`);

    const candidateFiles = [
      path.join(projectDir, "stitched_video_1440p.mp4"),
      path.join(projectDir, "stitched_video_1440p_subtitled.mp4"),
      path.join(projectDir, "stitched_video.mp4"),
      path.join(projectDir, "stitched_video_subtitled.mp4"),
      path.join(projectDir, "stitched_video_480p.mp4"),
    ];

    for (const candidate of candidateFiles) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).size > 1024) {
        return candidate;
      }
    }

    throw new Error(`No stitched master video file found for Project #${project.id} in ${projectDir}`);
  }

  /**
   * Uploads a long-form video project to YouTube in Draft mode (privacyStatus: 'private').
   */
  async uploadProjectDraft(
    project: VideoProject,
    options: {
      uploadType?: UploadType;
      customTags?: string[];
      titlePrefix?: string;
      customTitle?: string;
    } = {}
  ): Promise<YouTubeUploadResult> {
    const videoFilePath = this.resolveMasterVideoFile(project);
    const persona = await prisma.persona.findUnique({ where: { id: project.personaId } });

    // Derive title (custom title override or curiosity-inducing generated title)
    let title = options.customTitle ? options.customTitle.slice(0, 100) : `Project ${project.id}`;
    if (!options.customTitle) {
      if (project.generatedScript) {
        const firstLine = project.generatedScript.split("\n")[0].replace(/^#+\s*/, "").trim();
        if (firstLine.length > 5) {
          title = `Project ${project.id}: ${firstLine.slice(0, 85)}`;
        }
      } else if (project.rawInputText) {
        title = `Project ${project.id}: ${project.rawInputText.slice(0, 85)}`;
      }

      if (options.titlePrefix) {
        title = `${options.titlePrefix} - ${title}`.slice(0, 100);
      }
    }

    // Build description including timestamps/chapters if available
    let description = `Project ${project.id}\n\n`;
    if (project.generatedScript) {
      description += `${project.generatedScript.slice(0, 4000)}\n\n`;
    }

    const tags = Array.from(
      new Set([
        ...(persona?.topics || []),
        ...(options.customTags || []),
        `project${project.id}`,
        "ai",
        "video",
      ])
    ).slice(0, 30);

    const privacyStatus = options.uploadType === UploadType.ACTUAL_POST ? "public" : "private";

    // Mark project as UPLOADING in DB
    await prisma.videoProject.update({
      where: { id: project.id },
      data: { youtubeStatus: UploadStatus.UPLOADING },
    });

    try {
      const { oauth2Client, account } = await socialAuthService.getValidYouTubeClient(
        project.personaId,
        project.teamId
      );

      // Dev / Mock simulation mode
      if (!config.GOOGLE_CLIENT_ID || account.accessToken === "mock_access_token") {
        console.log(`[YouTubeUploadService]: 🧪 Mock mode upload for Project #${project.id} (${path.basename(videoFilePath)})`);
        const mockVideoId = `yt_proj_${project.id}_${Date.now().toString(36)}`;
        const result: YouTubeUploadResult = {
          videoId: mockVideoId,
          youtubeUrl: `https://youtu.be/${mockVideoId}`,
          youtubeStudioUrl: `https://studio.youtube.com/video/${mockVideoId}/edit`,
          privacyStatus,
        };

        await prisma.videoProject.update({
          where: { id: project.id },
          data: {
            youtubeStatus: options.uploadType === UploadType.ACTUAL_POST ? UploadStatus.PUBLISHED : UploadStatus.DRAFT_UPLOADED,
            youtubeVideoId: result.videoId,
            youtubeUrl: result.youtubeUrl,
            youtubeStudioUrl: result.youtubeStudioUrl,
            youtubeUploadedAt: new Date(),
            youtubeErrorMessage: null,
          },
        });

        return result;
      }

      // Live Google YouTube Data API v3 upload
      const youtube = google.youtube({ version: "v3", auth: oauth2Client });
      const fileSize = fs.statSync(videoFilePath).size;

      console.log(`[YouTubeUploadService]: 🚀 Uploading 1440p video to YouTube (${fileSize} bytes) for Project #${project.id}...`);

      const res = await youtube.videos.insert(
        {
          part: ["snippet", "status"],
          requestBody: {
            snippet: {
              title,
              description,
              tags,
              categoryId: "28", // Science & Technology
            },
            status: {
              privacyStatus,
              selfDeclaredMadeForKids: false,
            },
          },
          media: {
            body: fs.createReadStream(videoFilePath),
          },
        },
        {
          // Resumable upload configuration
          timeout: 600000,
        }
      );

      const videoId = res.data.id;
      if (!videoId) {
        throw new Error("YouTube API returned empty video ID");
      }

      const result: YouTubeUploadResult = {
        videoId,
        youtubeUrl: `https://youtu.be/${videoId}`,
        youtubeStudioUrl: `https://studio.youtube.com/video/${videoId}/edit`,
        privacyStatus,
      };

      await prisma.videoProject.update({
        where: { id: project.id },
        data: {
          youtubeStatus: options.uploadType === UploadType.ACTUAL_POST ? UploadStatus.PUBLISHED : UploadStatus.DRAFT_UPLOADED,
          youtubeVideoId: result.videoId,
          youtubeUrl: result.youtubeUrl,
          youtubeStudioUrl: result.youtubeStudioUrl,
          youtubeUploadedAt: new Date(),
          youtubeErrorMessage: null,
        },
      });

      console.log(`[YouTubeUploadService]: ✅ Project #${project.id} uploaded to YouTube! Studio URL: ${result.youtubeStudioUrl}`);
      return result;
    } catch (uploadErr) {
      const errMsg = uploadErr instanceof Error ? uploadErr.message : String(uploadErr);
      console.error(`[YouTubeUploadService]: ❌ Upload failed for Project #${project.id}:`, errMsg);

      const isAuthErr = isYouTubeAuthError(errMsg);
      await prisma.videoProject.update({
        where: { id: project.id },
        data: {
          youtubeStatus: isAuthErr ? UploadStatus.NOT_UPLOADED : UploadStatus.FAILED,
          youtubeErrorMessage: errMsg,
        },
      });

      throw uploadErr;
    }
  }

  /**
   * Uploads a 9:16 vertical Short Clip to YouTube.
   */
  async uploadShortsClip(
    clip: ShortsClip,
    personaId: number,
    options: {
      uploadType?: UploadType;
      customTags?: string[];
      customTitle?: string;
    } = {}
  ): Promise<YouTubeUploadResult> {
    const videoFilePath = clip.videoPath || clip.rawVideoPath;
    if (!videoFilePath || !fs.existsSync(videoFilePath)) {
      throw new Error(`Shorts clip #${clip.id} video file not found at ${videoFilePath}`);
    }

    const title = (options.customTitle || `${clip.title} #Shorts`).slice(0, 100);
    const description = `${clip.shortsTranscript}\n\n#Shorts #Viral #AI`;
    const tags = Array.from(new Set(["Shorts", "YouTubeShorts", ...(options.customTags || [])]));
    const privacyStatus = options.uploadType === UploadType.DRAFT ? "private" : "public";

    await prisma.shortsClip.update({
      where: { id: clip.id },
      data: { youtubeStatus: UploadStatus.UPLOADING },
    });

    try {
      const { oauth2Client, account } = await socialAuthService.getValidYouTubeClient(
        personaId,
        clip.teamId
      );

      // Dev / Mock simulation mode
      if (!config.GOOGLE_CLIENT_ID || account.accessToken === "mock_access_token") {
        console.log(`[YouTubeUploadService]: 🧪 Mock mode upload for Shorts Clip #${clip.id}`);
        const mockVideoId = `yt_short_${clip.id}_${Date.now().toString(36)}`;
        const result: YouTubeUploadResult = {
          videoId: mockVideoId,
          youtubeUrl: `https://youtube.com/shorts/${mockVideoId}`,
          youtubeStudioUrl: `https://studio.youtube.com/video/${mockVideoId}/edit`,
          privacyStatus,
        };

        await prisma.shortsClip.update({
          where: { id: clip.id },
          data: {
            youtubeStatus: options.uploadType === UploadType.DRAFT ? UploadStatus.DRAFT_UPLOADED : UploadStatus.PUBLISHED,
            youtubeVideoId: result.videoId,
            youtubeUrl: result.youtubeUrl,
            youtubeUploadedAt: new Date(),
            youtubeErrorMessage: null,
          },
        });

        return result;
      }

      const youtube = google.youtube({ version: "v3", auth: oauth2Client });
      const res = await youtube.videos.insert({
        part: ["snippet", "status"],
        requestBody: {
          snippet: {
            title,
            description,
            tags,
            categoryId: "28",
          },
          status: {
            privacyStatus,
            selfDeclaredMadeForKids: false,
          },
        },
        media: {
          body: fs.createReadStream(videoFilePath),
        },
      });

      const videoId = res.data.id;
      if (!videoId) {
        throw new Error("YouTube API returned empty video ID for Short");
      }

      const result: YouTubeUploadResult = {
        videoId,
        youtubeUrl: `https://youtube.com/shorts/${videoId}`,
        youtubeStudioUrl: `https://studio.youtube.com/video/${videoId}/edit`,
        privacyStatus,
      };

      await prisma.shortsClip.update({
        where: { id: clip.id },
        data: {
          youtubeStatus: options.uploadType === UploadType.DRAFT ? UploadStatus.DRAFT_UPLOADED : UploadStatus.PUBLISHED,
          youtubeVideoId: result.videoId,
          youtubeUrl: result.youtubeUrl,
          youtubeUploadedAt: new Date(),
          youtubeErrorMessage: null,
        },
      });

      console.log(`[YouTubeUploadService]: ✅ Shorts Clip #${clip.id} uploaded to YouTube! URL: ${result.youtubeUrl}`);
      return result;
    } catch (uploadErr) {
      const errMsg = uploadErr instanceof Error ? uploadErr.message : String(uploadErr);
      console.error(`[YouTubeUploadService]: ❌ Shorts Clip #${clip.id} upload failed:`, errMsg);

      const isAuthErr = isYouTubeAuthError(errMsg);
      await prisma.shortsClip.update({
        where: { id: clip.id },
        data: {
          youtubeStatus: isAuthErr ? UploadStatus.NOT_UPLOADED : UploadStatus.FAILED,
          youtubeErrorMessage: errMsg,
        },
      });

      throw uploadErr;
    }
  }
}

export const youtubeUploadService = new YouTubeUploadService();
