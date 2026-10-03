import fs from "fs";
import path from "path";
import util from "util";
import { execFile } from "child_process";
import ffmpegStatic from "ffmpeg-static";
import { prisma } from "../config/db";
import { config } from "../config/env";
import { gpuCoordinator } from "../cron/gpuCoordinator";
import { extractWordTimestamps, AudioTranscriptionResult, WordTimestamp } from "../utils/whisperTranscriber";
import { getExactAudioDurationInSeconds } from "../utils/audioDuration";
import { burnVerticalShortSubtitles } from "../utils/subtitleBurner";
import { ShortsProject, ShortsClip, ShortsProjectStatus, ShortsClipStatus, UploadStatus, SocialPlatform, UploadType, Prisma } from "@prisma/client";
import { formatPaginatedResponse, PaginationParams, PaginatedResponse } from "../utils/pagination";
import { youtubeUploadService, YouTubeUploadResult } from "./youtubeUpload.service";
import { instagramPublishService, InstagramPublishResult } from "./instagramPublish.service";

const execFileAsync = util.promisify(execFile);

export interface ShortSegment {
  start_time: number;
  end_time: number;
  segment_transcript: string;
  matchedWords?: WordTimestamp[];
}

export interface ProposedShortItem {
  title: string;
  shorts_transcript: string;
  virality_reason?: string;
  segments: ShortSegment[];
}

export interface FramingShotDecision {
  start: number;
  end: number;
  mode: "CROP" | "BLUR_STACK" | "DOUBLE_SPLIT";
  cropX?: number | null;
  topCropW?: number | null;
  topCropH?: number | null;
  topCropX?: number | null;
  topCropY?: number | null;
  bottomCropW?: number | null;
  bottomCropH?: number | null;
  bottomCropX?: number | null;
  bottomCropY?: number | null;
  reason?: string;
}

export interface UploadShortsClipInput {
  platform: SocialPlatform;
  uploadType?: UploadType;
  customTitle?: string;
  customCaption?: string;
  customTags?: string[];
}

export type DirectShortsUploadResult =
  | ({ platform: "YOUTUBE" } & YouTubeUploadResult)
  | ({ platform: "INSTAGRAM" } & InstagramPublishResult);

export class ShortsService {
  /**
   * Resolves the path to the ffmpeg executable.
   */
  private getFfmpegBinary(): string {
    let ffmpegCmd = config.FFMPEG_PATH || "ffmpeg";
    if (ffmpegStatic && (ffmpegCmd === "ffmpeg" || !fs.existsSync(ffmpegCmd))) {
      ffmpegCmd = ffmpegStatic;
    }
    return ffmpegCmd;
  }

  private getChatCompletionsUrl(): string {
    const rawUrl = config.LLM_API_URL.replace(/\/+$/, "");
    const baseUrl = rawUrl.endsWith("/v1") ? rawUrl.replace(/\/v1$/, "") : rawUrl;
    return `${baseUrl}/v1/chat/completions`;
  }

  /**
   * Creates a new ShortsProject entry in PENDING status for an existing VideoProject,
   * verifying that the video project belongs to the given team.
   */
  async createShortsProject(videoProjectId: number, teamId?: number): Promise<ShortsProject> {
    const videoProject = teamId !== undefined
      ? await prisma.videoProject.findFirst({
          where: { id: videoProjectId, teamId },
        })
      : await prisma.videoProject.findUnique({
          where: { id: videoProjectId },
        });

    if (!videoProject) {
      throw new Error(
        teamId !== undefined
          ? `Video project with ID ${videoProjectId} not found in this team`
          : `Video project with ID ${videoProjectId} not found`
      );
    }

    const exportDir =
      videoProject.exportDirectory ||
      path.resolve(path.join(config.ASSET_STORE_DIR, `project_${videoProjectId}`));

    return await prisma.shortsProject.create({
      data: {
        videoProjectId,
        status: ShortsProjectStatus.PENDING,
        exportDirectory: exportDir,
        teamId: teamId ?? videoProject.teamId ?? 1,
      },
    });
  }

  /**
   * Retrieves a ShortsProject with its child clips and parent video project,
   * optionally scoped to a team.
   */
  async getShortsProject(id: number, teamId?: number): Promise<ShortsProject & { clips: ShortsClip[] } | null> {
    if (teamId !== undefined) {
      return await prisma.shortsProject.findFirst({
        where: { id, teamId },
        include: {
          videoProject: true,
          clips: {
            orderBy: { id: "asc" },
          },
        },
      });
    }

    return await prisma.shortsProject.findUnique({
      where: { id },
      include: {
        videoProject: true,
        clips: {
          orderBy: { id: "asc" },
        },
      },
    });
  }

  /**
   * Lists all ShortsProjects, optionally filtered by videoProjectId, scoped to a team, and paginated.
   */
  async listShortsProjects(
    videoProjectId?: number,
    teamId?: number,
    pagination?: PaginationParams
  ): Promise<ShortsProject[] | PaginatedResponse<ShortsProject>> {
    if (videoProjectId !== undefined && teamId !== undefined) {
      const vp = await prisma.videoProject.findFirst({
        where: { id: videoProjectId, teamId },
      });
      if (!vp) {
        throw new Error(`Video project with ID ${videoProjectId} not found in this team`);
      }
    }

    const where: { videoProjectId?: number; teamId?: number } = {};
    if (videoProjectId !== undefined) {
      where.videoProjectId = videoProjectId;
    }
    if (teamId !== undefined) {
      where.teamId = teamId;
    }

    if (!pagination) {
      return await prisma.shortsProject.findMany({
        where: Object.keys(where).length > 0 ? where : undefined,
        include: {
          clips: {
            orderBy: { id: "asc" },
          },
        },
        orderBy: { createdAt: "desc" },
      });
    }

    const [totalCount, shortsProjects] = await Promise.all([
      prisma.shortsProject.count({ where: Object.keys(where).length > 0 ? where : undefined }),
      prisma.shortsProject.findMany({
        where: Object.keys(where).length > 0 ? where : undefined,
        skip: pagination.skip,
        take: pagination.take,
        include: {
          clips: {
            orderBy: { id: "asc" },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return formatPaginatedResponse(shortsProjects, totalCount, pagination);
  }

  /**
   * Retrieves a single ShortsClip by ID, optionally scoped to a team.
   */
  async getShortsClip(id: number, teamId?: number): Promise<ShortsClip | null> {
    if (teamId !== undefined) {
      return await prisma.shortsClip.findFirst({
        where: { id, teamId },
        include: {
          shortsProject: {
            include: { videoProject: true },
          },
        },
      });
    }

    return await prisma.shortsClip.findUnique({
      where: { id },
      include: {
        shortsProject: {
          include: { videoProject: true },
        },
      },
    });
  }

  /**
   * Lists ShortsClips with optional filtering by videoProjectId, shortsProjectId, and teamId, with optional pagination.
   */
  async listShortsClips(
    videoProjectId?: number,
    shortsProjectId?: number,
    teamId?: number,
    pagination?: PaginationParams,
    filters?: {
      youtubeStatus?: UploadStatus;
      instagramStatus?: UploadStatus;
    },
    sorting?: {
      sortBy?: string;
      sortOrder?: "asc" | "desc";
    }
  ): Promise<ShortsClip[] | PaginatedResponse<ShortsClip>> {
    if (videoProjectId !== undefined && teamId !== undefined) {
      const vp = await prisma.videoProject.findFirst({
        where: { id: videoProjectId, teamId },
      });
      if (!vp) {
        throw new Error(`Video project with ID ${videoProjectId} not found in this team`);
      }
    }

    if (shortsProjectId !== undefined && teamId !== undefined) {
      const sp = await prisma.shortsProject.findFirst({
        where: { id: shortsProjectId, teamId },
      });
      if (!sp) {
        throw new Error(`Shorts project with ID ${shortsProjectId} not found in this team`);
      }
    }

    const where: Prisma.ShortsClipWhereInput = {};
    if (teamId !== undefined) {
      where.teamId = teamId;
    }
    if (shortsProjectId !== undefined) {
      where.shortsProjectId = shortsProjectId;
    }
    if (videoProjectId !== undefined) {
      where.shortsProject = {
        videoProjectId,
        ...(teamId !== undefined ? { teamId } : {}),
      };
    }
    if (filters?.youtubeStatus !== undefined) {
      where.youtubeStatus = filters.youtubeStatus;
    }
    if (filters?.instagramStatus !== undefined) {
      where.instagramStatus = filters.instagramStatus;
    }

    const sortField = sorting?.sortBy || "id";
    const sortOrder = sorting?.sortOrder || "asc";
    const orderBy: Prisma.ShortsClipOrderByWithRelationInput = {
      [sortField]: sortOrder,
    };

    if (!pagination) {
      return await prisma.shortsClip.findMany({
        where: Object.keys(where).length > 0 ? where : undefined,
        include: {
          shortsProject: {
            select: {
              id: true,
              videoProjectId: true,
              status: true,
            },
          },
        },
        orderBy,
      });
    }

    const [totalCount, clips] = await Promise.all([
      prisma.shortsClip.count({ where: Object.keys(where).length > 0 ? where : undefined }),
      prisma.shortsClip.findMany({
        where: Object.keys(where).length > 0 ? where : undefined,
        skip: pagination.skip,
        take: pagination.take,
        include: {
          shortsProject: {
            select: {
              id: true,
              videoProjectId: true,
              status: true,
            },
          },
        },
        orderBy,
      }),
    ]);

    return formatPaginatedResponse(clips, totalCount, pagination);
  }

  /**
   * Updates social media and publish status fields on a ShortsClip.
   */
  async updateShortsClip(
    clipId: number,
    teamId: number,
    data: {
      youtubeStatus?: UploadStatus | null;
      youtubeVideoId?: string | null;
      youtubeUrl?: string | null;
      youtubeUploadedAt?: Date | null;
      youtubeErrorMessage?: string | null;
      instagramStatus?: UploadStatus | null;
      instagramMediaId?: string | null;
      instagramUrl?: string | null;
      instagramUploadedAt?: Date | null;
      instagramErrorMessage?: string | null;
    }
  ): Promise<ShortsClip> {
    const existing = await prisma.shortsClip.findFirst({
      where: { id: clipId, teamId },
    });
    if (!existing) {
      throw new Error(`Shorts clip with ID ${clipId} not found in this team`);
    }

    return await prisma.shortsClip.update({
      where: { id: clipId },
      data,
    });
  }

  /**
   * Deletes a ShortsProject and cascades deletion to child clips,
   * verifying that it belongs to the given team.
   */
  
  async updateShortsProject(
    id: number,
    teamId: number,
    data: {
      status?: ShortsProjectStatus;
      errorMessage?: string | null;
    }
  ): Promise<ShortsProject> {
    const existing = await prisma.shortsProject.findFirst({
      where: { id, teamId },
    });
    if (!existing) {
      throw new Error(`Shorts project with ID ${id} not found in this team`);
    }

    return await prisma.shortsProject.update({
      where: { id },
      data,
    });
  }

  async deleteShortsProject(id: number, teamId?: number): Promise<ShortsProject> {
    const existing = teamId !== undefined
      ? await prisma.shortsProject.findFirst({ where: { id, teamId } })
      : await prisma.shortsProject.findUnique({ where: { id } });

    if (!existing) {
      throw new Error(
        teamId !== undefined
          ? `Shorts project with ID ${id} not found in this team`
          : `Shorts project with ID ${id} not found`
      );
    }

    return await prisma.shortsProject.delete({
      where: { id },
    });
  }

  /**
   * Formats word timestamps into continuous readable chunks with start/end time markers.
   */
  formatTimestampedTranscript(transcription: AudioTranscriptionResult): string {
    if (!transcription || !Array.isArray(transcription.words) || transcription.words.length === 0) {
      return transcription?.text || "";
    }

    const words = transcription.words;
    const lines: string[] = [];
    let currentWords: WordTimestamp[] = [];
    let lineStart = words[0].start;

    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (currentWords.length === 0) {
        lineStart = w.start;
      }
      currentWords.push(w);

      const isLast = i === words.length - 1;
      const endsWithSentence = /[.?!:]$/.test(w.word.trim());
      const significantPause = !isLast && words[i + 1].start - w.end >= 0.6;
      const clauseBreak = !isLast && /[,;]$/.test(w.word.trim()) && currentWords.length >= 12;

      // Group words strictly by complete sentences, significant conversational pauses,
      // or natural clause boundaries for very long compound sentences. Never split mid-sentence.
      if (isLast || endsWithSentence || significantPause || clauseBreak) {
        const text = currentWords.map((cw) => cw.word.trim()).join(" ");
        const startStr = lineStart.toFixed(2);
        const endStr = w.end.toFixed(2);
        lines.push(`[${startStr}s - ${endStr}s] ${text}`);
        currentWords = [];
      }
    }

    return lines.join("\n");
  }

  /**
   * Retrieves or transcribes the ground-truth word-level transcript directly from the compiled master video.
   * Caches results to `${projectAssetDir}/master_video_transcript.json` to eliminate redundant Whisper passes.
   */
  async getMasterVideoTranscript(
    projectAssetDir: string,
    fallbackParts?: Array<{ sequenceNumber: number; audioPath: string | null; wordTimestamps: string | null; audioDuration: number | null }>
  ): Promise<AudioTranscriptionResult> {
    const targetModel = config.WHISPER_MODEL || "Xenova/whisper-small";
    const cachePath = path.join(projectAssetDir, "master_video_transcript.json");
    if (fs.existsSync(cachePath)) {
      try {
        const cached = JSON.parse(fs.readFileSync(cachePath, "utf-8")) as AudioTranscriptionResult & { model?: string };
        if (cached && Array.isArray(cached.words) && cached.words.length > 0) {
          if (!cached.model || cached.model === targetModel) {
            console.log(`[ShortsService]: ⚡ Loaded cached master video transcript from ${cachePath} (${cached.words.length} words).`);
            return cached;
          } else {
            console.log(
              `[ShortsService]: 🔄 Cached transcript model (${cached.model}) does not match current model (${targetModel}). Re-transcribing...`
            );
          }
        }
      } catch (err) {
        console.warn(`[ShortsService]: Failed to parse cached transcript at ${cachePath}:`, err);
      }
    }

    // Prioritize the actual compiled master video files that will be carved
    const candidateVideos = [
      path.join(projectAssetDir, "stitched_video_1440p.mp4"),
      path.join(projectAssetDir, "stitched_video.mp4"),
      path.join(projectAssetDir, "stitched_video_480p.mp4"),
      path.join(projectAssetDir, "stitched_audio.mp3"),
    ];

    const mediaPath = candidateVideos.find((p) => fs.existsSync(p));
    if (mediaPath && process.env.MOCK_AI !== "true" && config.NODE_ENV !== "test") {
      console.log(`[ShortsService]: 🎙️ Transcribing master video for ground-truth word timestamps (${mediaPath})...`);
      const modelToUse = targetModel;
      const result = await extractWordTimestamps(mediaPath, { modelName: modelToUse });
      if (result && Array.isArray(result.words) && result.words.length > 0) {
        try {
          const payload = {
            model: modelToUse,
            generatedAt: new Date().toISOString(),
            text: result.text,
            words: result.words,
          };
          fs.writeFileSync(cachePath, JSON.stringify(payload, null, 2), "utf-8");
          console.log(`[ShortsService]: 💾 Cached master video transcript to ${cachePath} (${result.words.length} words).`);
        } catch (saveErr) {
          console.warn(`[ShortsService]: Failed to cache transcript to ${cachePath}:`, saveErr);
        }
        return result;
      }
    }

    // Fallback if no media file exists or in mock/test mode
    if (fallbackParts && fallbackParts.length > 0) {
      const partsTranscript = await this.getTranscriptFromVideoParts(fallbackParts);
      if (partsTranscript && partsTranscript.words && partsTranscript.words.length > 0) {
        return partsTranscript;
      }
    }

    throw new Error(`Cannot obtain master video transcript: No valid video media or parts found in ${projectAssetDir}`);
  }

  /**
   * Reconstructs a high-precision, continuous audio transcription result with exact
   * word timestamps by assembling word-level timestamps directly from VideoPart records.
   */
  async getTranscriptFromVideoParts(
    parts?: Array<{ sequenceNumber: number; audioPath: string | null; wordTimestamps: string | null; audioDuration: number | null }>
  ): Promise<AudioTranscriptionResult | null> {
    if (!parts || parts.length === 0) return null;

    const hasTimestamps = parts.some((p) => !!p.wordTimestamps);
    if (!hasTimestamps) return null;

    let cumTime = 0;
    const allWords: WordTimestamp[] = [];
    const textPieces: string[] = [];

    for (const part of parts) {
      let partDuration = part.audioDuration || 0;
      if (part.audioPath && fs.existsSync(part.audioPath)) {
        try {
          const probed = await getExactAudioDurationInSeconds(part.audioPath);
          if (probed > 0) {
            partDuration = probed;
          }
        } catch {
          // fallback to part.audioDuration
        }
      }

      if (part.wordTimestamps) {
        try {
          const parsed = JSON.parse(part.wordTimestamps) as AudioTranscriptionResult;
          if (parsed && Array.isArray(parsed.words)) {
            for (const w of parsed.words) {
              if (!w.word) continue;
              const wStart = Math.min(Math.max(0, w.start ?? 0), partDuration);
              const wEnd = Math.min(Math.max(wStart + 0.05, w.end ?? 0), partDuration);
              allWords.push({
                word: w.word,
                start: Math.round((cumTime + wStart) * 100) / 100,
                end: Math.round((cumTime + wEnd) * 100) / 100,
                probability: w.probability ?? 1.0,
              });
            }
          }
          if (parsed && parsed.text) {
            textPieces.push(parsed.text);
          }
        } catch (e) {
          console.warn(`[ShortsService]: Failed to parse wordTimestamps for part ${part.sequenceNumber}:`, e);
        }
      }

      cumTime += partDuration;
    }

    if (allWords.length === 0) return null;

    return {
      text: textPieces.join(" "),
      words: allWords,
    };
  }

  /**
   * Detects silence gaps in an audio/video file within a specified time range using FFmpeg.
   */
  async findSilenceGaps(
    mediaPath: string,
    searchStart: number,
    searchEnd: number
  ): Promise<Array<{ start: number; end: number; duration: number }>> {
    try {
      const ffmpegCmd = this.getFfmpegBinary();
      const { stderr } = await execFileAsync(ffmpegCmd, [
        "-ss",
        String(Math.max(0, searchStart)),
        "-to",
        String(searchEnd),
        "-i",
        mediaPath,
        "-af",
        "silencedetect=noise=-30dB:d=0.08",
        "-f",
        "null",
        "-",
      ]);

      const silences: Array<{ start: number; end: number; duration: number }> = [];
      const startRegex = /silence_start: ([\d.]+)/g;
      const endRegex = /silence_end: ([\d.]+) \| silence_duration: ([\d.]+)/g;

      let startMatch: RegExpExecArray | null;
      let endMatch: RegExpExecArray | null;

      const starts: number[] = [];
      while ((startMatch = startRegex.exec(stderr)) !== null) {
        starts.push(searchStart + parseFloat(startMatch[1]));
      }

      let idx = 0;
      while ((endMatch = endRegex.exec(stderr)) !== null) {
        const end = searchStart + parseFloat(endMatch[1]);
        const dur = parseFloat(endMatch[2]);
        const start = starts[idx] !== undefined ? starts[idx] : end - dur;
        silences.push({ start, end, duration: dur });
        idx++;
      }

      return silences;
    } catch {
      return [];
    }
  }

  /**
   * Refines a word's start or end boundary using local acoustic audio analysis (< 10s audio slice).
   *
   * WHY THIS IS NEEDED:
   * When transcribing continuous long-form audio (e.g. 5–10 minutes) via `@xenova/transformers`,
   * the audio is processed in 30-second overlapping chunks with 4-second strides. Across 10–15
   * chunk boundaries, token alignment errors accumulate into a +0.7s to +1.0s forward timestamp drift
   * at late positions in the video.
   *
   * HOW THIS SOLVES IT:
   * By carving a narrow window (< 10 seconds) centered on the approximate candidate timestamp,
   * Whisper Small processes the entire snippet in a SINGLE unchunked inference pass with zero stride.
   * This yields the exact physical acoustic timestamp of the word on disk accurate to 10–20ms,
   * completely eliminating missing first words and extra trailing words.
   */
  async refineWordBoundaryLocally(
    mediaPath: string,
    targetWord: string,
    approxTime: number,
    mode: "start" | "end"
  ): Promise<{ exactTime: number; nextWordStart?: number }> {
    const windowBefore = mode === "start" ? 4.0 : 6.0;
    const windowAfter = mode === "start" ? 6.0 : 4.0;
    const probeStart = Math.max(0, approxTime - windowBefore);
    const probeEnd = approxTime + windowAfter;
    const tempWav = path.join(
      path.dirname(mediaPath),
      `temp_probe_${mode}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.wav`
    );

    const ffmpegCmd = this.getFfmpegBinary();
    try {
      await execFileAsync(ffmpegCmd, [
        "-y",
        "-ss", probeStart.toFixed(2),
        "-to", probeEnd.toFixed(2),
        "-i", mediaPath,
        "-vn",
        "-ac", "1",
        "-ar", "16000",
        tempWav,
      ]);

      const trans = await extractWordTimestamps(tempWav, {
        modelName: config.WHISPER_MODEL || "Xenova/whisper-small",
      });
      const cleanTarget = targetWord.toLowerCase().replace(/[^a-z0-9]/g, "");

      const matchIdx = trans.words.findIndex((w) => {
        const wClean = w.word.toLowerCase().replace(/[^a-z0-9]/g, "");
        return wClean === cleanTarget;
      });

      if (matchIdx !== -1) {
        const match = trans.words[matchIdx];
        if (mode === "start") {
          const exactTime = probeStart + match.start;
          return { exactTime };
        } else {
          const exactTime = probeStart + match.end;
          let nextWordStart: number | undefined;
          if (matchIdx + 1 < trans.words.length) {
            nextWordStart = probeStart + trans.words[matchIdx + 1].start;
          }
          return { exactTime, nextWordStart };
        }
      }
      return { exactTime: approxTime };
    } catch (err) {
      console.warn(`[ShortsService]: Failed to refine boundary locally for "${targetWord}":`, err);
      return { exactTime: approxTime };
    } finally {
      if (fs.existsSync(tempWav)) {
        try { fs.unlinkSync(tempWav); } catch { /* ignore */ }
      }
    }
  }

  /**
   * Snaps each segment's start_time and end_time to the exact word timestamps from the master video.
   * Eliminates LLM timestamp drift, hallucinated line boundaries, missing words, and extra trailing words.
   */
  async snapSegmentsToGroundTruth(
    segments: ShortSegment[],
    allWords: WordTimestamp[],
    mediaPath?: string
  ): Promise<ShortSegment[]> {
    if (!segments || segments.length === 0 || !allWords || allWords.length === 0) {
      return segments;
    }

    const cleanWord = (w: string) => (w || "").toLowerCase().replace(/[^a-z0-9]/g, "");

    // Filter out non-alphanumeric tokens (e.g. standalone "%", "--", "...") from allWords so word indices match segWords exactly
    const validWords = allWords.filter((w) => cleanWord(w.word).length > 0);
    if (validWords.length === 0) {
      return segments;
    }

    const snapped: ShortSegment[] = [];

    for (let k = 0; k < segments.length; k++) {
      const seg = segments[k];
      const segText = seg.segment_transcript || "";
      const rawWords = segText.split(/\s+/).map(cleanWord).filter(Boolean);
      if (rawWords.length === 0) {
        snapped.push(seg);
        continue;
      }

      let bestMatch: {
        candidateStart: number;
        candidateEnd: number;
        matchRatio: number;
        matchedWords: WordTimestamp[];
      } | null = null;
      let minDistance = Infinity;

      for (let i = 0; i <= validWords.length - rawWords.length; i++) {
        let matchedCount = 0;
        for (let j = 0; j < rawWords.length; j++) {
          if (cleanWord(validWords[i + j].word) === rawWords[j]) {
            matchedCount++;
          }
        }

        const matchRatio = matchedCount / rawWords.length;
        if (matchRatio >= 0.70) {
          const firstWord = validWords[i];
          const lastWord = validWords[i + rawWords.length - 1];

          // Compute intelligent speech safety margins:
          // 1. Intelligent Start Boundary with Plosive / Vocal Attack Pre-Roll:
          // Human speech vocal attacks and plosives begin 150-250ms before Whisper peak energy.
          // FFmpeg audio packet seeking (AAC 1024-sample frames = 23.2ms) also requires breathing room.
          const prevWordEnd = i > 0 ? validWords[i - 1].end : 0;
          const gapBefore = Math.max(0, firstWord.start - prevWordEnd);
          let preRoll: number;
          if (gapBefore >= 0.30) {
            // Generous silence gap: Give up to 0.25s pre-roll, leaving at least 0.08s buffer from previous word
            preRoll = Math.min(0.25, gapBefore - 0.08);
          } else if (gapBefore >= 0.12) {
            // Moderate gap: Sit comfortably in the silence
            preRoll = gapBefore * 0.70;
          } else {
            // Very tight words: Cut halfway in the gap without colliding with previous word
            preRoll = gapBefore * 0.50;
          }
          const candidateStart = Math.round(Math.max(0, firstWord.start - preRoll) * 100) / 100;

          // 2. Intelligent End Boundary with Safe Silence Clamping:
          let candidateEnd = lastWord.end;
          const hasNextWord = (i + rawWords.length < validWords.length);
          const nextWord = hasNextWord ? validWords[i + rawWords.length] : null;

          // Check if this segment connects seamlessly to the next segment in this short
          const hasNextSeg = k + 1 < segments.length;
          const nextSegStart = hasNextSeg ? segments[k + 1].start_time : null;
          const isContiguousWithNext = hasNextSeg && Math.abs(seg.end_time - (nextSegStart ?? 0)) < 0.25;

          if (nextWord && !isContiguousWithNext) {
            // Terminal or non-contiguous segment: Must cut cleanly in silence AFTER lastWord finishes and BEFORE nextWord begins
            const nextWordStart = nextWord.start;
            const gapBetween = Math.max(0, nextWordStart - lastWord.end);
            let silenceFound = false;

            if (gapBetween >= 0.15 && mediaPath && fs.existsSync(mediaPath)) {
              // Look for silence gaps specifically overlapping [lastWord.end, nextWordStart]
              const silences = await this.findSilenceGaps(mediaPath, lastWord.end - 0.10, nextWordStart + 0.10);
              const gap = silences
                .filter((s) => s.start <= nextWordStart && s.end >= lastWord.end - 0.05)
                .sort((a, b) => (b.end - b.start) - (a.end - a.start))[0];

              if (gap) {
                const overlapStart = Math.max(gap.start, lastWord.end);
                const overlapEnd = Math.min(gap.end, nextWordStart);
                if (overlapEnd > overlapStart) {
                  const gapMid = (overlapStart + overlapEnd) / 2;
                  candidateEnd = Math.max(lastWord.end, Math.min(nextWordStart - 0.06, gapMid));
                  silenceFound = true;
                }
              }
            }

            if (!silenceFound) {
              if (gapBetween >= 0.20) {
                // Natural decay post-roll: Leave up to 0.15s after last word, but stop at least 0.08s before next word
                const postRoll = Math.min(0.15, gapBetween - 0.08);
                candidateEnd = lastWord.end + Math.max(0.05, postRoll);
              } else {
                // Tightly packed: Cut halfway between lastWord.end and nextWord.start
                candidateEnd = lastWord.end + (gapBetween * 0.50);
              }
            }

            // Invariants: Guarantee that lastWord finishes and nextWord is never touched
            candidateEnd = Math.max(lastWord.end, candidateEnd);
            if (nextWordStart > lastWord.end) {
              candidateEnd = Math.min(nextWordStart - 0.06, candidateEnd);
            }
          } else if (isContiguousWithNext) {
            // Seamless transition between consecutive segments within the same short
            candidateEnd = lastWord.end;
          }

          candidateEnd = Math.round(candidateEnd * 100) / 100;

          const distance = Math.abs(firstWord.start - seg.start_time);
          if (distance < minDistance) {
            minDistance = distance;
            bestMatch = {
              candidateStart,
              candidateEnd,
              matchRatio,
              matchedWords: validWords.slice(i, i + rawWords.length),
            };
            if (matchRatio === 1.0 && distance < 1.0) break;
          }
        }
      }

      if (bestMatch) {
        if (
          Math.abs(seg.start_time - bestMatch.candidateStart) > 0.05 ||
          Math.abs(seg.end_time - bestMatch.candidateEnd) > 0.05
        ) {
          console.log(
            `[ShortsService]: 🔄 Snapped segment [${seg.start_time}s - ${seg.end_time}s] -> [${bestMatch.candidateStart}s - ${bestMatch.candidateEnd}s] for "${segText.substring(0, 45)}..."`
          );
        }
        snapped.push({
          start_time: bestMatch.candidateStart,
          end_time: bestMatch.candidateEnd,
          segment_transcript: seg.segment_transcript,
          matchedWords: bestMatch.matchedWords,
        });
      } else {
        // Fallback for unmatched segments: Ensure terminal segments still end in silence
        let cleanEnd = seg.end_time;
        const hasNextSeg = k + 1 < segments.length;
        const nextSegStart = hasNextSeg ? segments[k + 1].start_time : null;
        const isContiguousWithNext = hasNextSeg && Math.abs(seg.end_time - (nextSegStart ?? 0)) < 0.25;

        if (!isContiguousWithNext && mediaPath && fs.existsSync(mediaPath)) {
          const silences = await this.findSilenceGaps(mediaPath, seg.end_time - 0.10, seg.end_time + 1.0);
          const gap = silences
            .filter((s) => s.start <= seg.end_time + 0.5 && s.end >= seg.end_time - 0.10)
            .sort((a, b) => (b.end - b.start) - (a.end - a.start))[0];

          if (gap) {
            const gapMid = (Math.max(gap.start, seg.end_time) + gap.end) / 2;
            cleanEnd = Math.max(seg.end_time, Math.min(seg.end_time + 0.30, gapMid));
            cleanEnd = Math.round(cleanEnd * 100) / 100;
          }
        }

        snapped.push({
          start_time: seg.start_time,
          end_time: cleanEnd,
          segment_transcript: seg.segment_transcript,
        });
      }
    }

    // Guard against consecutive duplicate segments (same start and end time)
    const deduped: ShortSegment[] = [];
    for (let i = 0; i < snapped.length; i++) {
      const current = snapped[i];
      if (i > 0) {
        const prev = deduped[deduped.length - 1];
        if (
          Math.abs(current.start_time - prev.start_time) < 0.1 &&
          Math.abs(current.end_time - prev.end_time) < 0.1
        ) {
          console.warn(
            `[ShortsService]: ⚠️ Filtered out identical consecutive duplicate segment: [${current.start_time}s - ${current.end_time}s] "${current.segment_transcript.substring(0, 40)}"`
          );
          continue;
        }
      }
      deduped.push(current);
    }

    // 3. Acoustic boundary micro-refinement:
    // If mediaPath is provided, verify and refine the actual physical start and end against local audio slices.
    // Completely eliminates full-video Whisper chunk drift and integer round-off timing offsets.
    if (mediaPath && fs.existsSync(mediaPath) && process.env.MOCK_AI !== "true" && config.NODE_ENV !== "test") {
      for (let k = 0; k < deduped.length; k++) {
        const seg = deduped[k];
        const isFirstSeg = k === 0;
        const isLastSeg = k === deduped.length - 1;

        // Refine start of initial or non-contiguous segment
        const hasPrevSeg = k > 0;
        const prevSegEnd = hasPrevSeg ? deduped[k - 1].end_time : null;
        const isContiguousWithPrev = hasPrevSeg && Math.abs(seg.start_time - (prevSegEnd ?? 0)) < 0.25;

        if ((isFirstSeg || !isContiguousWithPrev) && seg.matchedWords && seg.matchedWords.length > 0) {
          const firstWord = seg.matchedWords[0];
          const { exactTime: exactStart } = await this.refineWordBoundaryLocally(
            mediaPath,
            firstWord.word,
            seg.start_time,
            "start"
          );
          if (exactStart > 0) {
            // Shift matchedWords so subtitle cues remain perfectly in sync with real audio.
            // When the start timestamp is adjusted, any offset in the word timeline must be
            // propagated to the subtitle cues so words light up exactly as spoken.
            const shiftDelta = exactStart - firstWord.start;
            for (const mw of seg.matchedWords) {
              mw.start = Math.round((mw.start + shiftDelta) * 100) / 100;
              mw.end = Math.round((mw.end + shiftDelta) * 100) / 100;
            }

            // Provide 0.20s pre-roll for vocal attacks / plosives ('N', 'D', 'W', 'B')
            // and AAC 1024-sample packet seek alignment (23.2ms frame size).
            seg.start_time = Math.round(Math.max(0, exactStart - 0.20) * 100) / 100;
          }
        }

        // Refine end of terminal or non-contiguous segment
        const hasNextSeg = k + 1 < deduped.length;
        const nextSegStart = hasNextSeg ? deduped[k + 1].start_time : null;
        const isContiguousWithNext = hasNextSeg && Math.abs(seg.end_time - (nextSegStart ?? 0)) < 0.25;

        if ((isLastSeg || !isContiguousWithNext) && seg.matchedWords && seg.matchedWords.length > 0) {
          const lastWord = seg.matchedWords[seg.matchedWords.length - 1];
          const { exactTime: exactEnd, nextWordStart } = await this.refineWordBoundaryLocally(
            mediaPath,
            lastWord.word,
            seg.end_time,
            "end"
          );
          if (exactEnd > 0) {
            // Natural decay post-roll: Allow 50ms after the last word's phonetic end so speech trails naturally.
            let finalEnd = exactEnd + 0.05;

            // Strict safety invariant: Never allow the cut to encroach within 80ms of the next sentence's first word.
            // This prevents trailing phonemes (e.g. "8th", "Next") from being heard at the end of the short.
            if (nextWordStart && nextWordStart > exactEnd) {
              finalEnd = Math.min(nextWordStart - 0.08, finalEnd);
            }
            seg.end_time = Math.round(finalEnd * 100) / 100;
          }
        }
      }
    }

    return deduped;
  }

  /**
   * Parses and repairs JSON arrays returned by LLM responses.
   */
  parseOrRepairShortsJson(rawContent: string): ProposedShortItem[] {
    if (!rawContent || !rawContent.trim()) {
      throw new Error("Empty content received from LLM");
    }

    // Strip markdown code block wrappers
    let cleaned = rawContent
      .replace(/^```(?:json)?\s*/gi, "")
      .replace(/\s*```$/gi, "")
      .trim();

    try {
      const parsed = JSON.parse(cleaned);
      if (Array.isArray(parsed)) return parsed as ProposedShortItem[];
    } catch {
      // Continue to bracket extraction
    }

    const firstBracket = cleaned.indexOf("[");
    const lastBracket = cleaned.lastIndexOf("]");
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      const arraySubstring = cleaned.substring(firstBracket, lastBracket + 1);
      try {
        const parsed = JSON.parse(arraySubstring);
        if (Array.isArray(parsed)) return parsed as ProposedShortItem[];
      } catch {
        cleaned = arraySubstring;
      }
    }

    // Remove trailing commas before closing braces/brackets
    const sanitized = cleaned
      .replace(/,\s*([\]}])/g, "$1")
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001F\u007F-\u009F]/g, (c) => (c === "\n" || c === "\r" || c === "\t" ? " " : ""));

    try {
      const parsed = JSON.parse(sanitized);
      if (Array.isArray(parsed)) return parsed as ProposedShortItem[];
    } catch {
      // Final attempt: repair unterminated brackets
      let repaired = sanitized.replace(/,\s*$/, "");
      if (!repaired.endsWith("]")) {
        repaired += "]";
      }
      try {
        const parsed = JSON.parse(repaired);
        if (Array.isArray(parsed)) return parsed as ProposedShortItem[];
      } catch (err) {
        throw new Error(`Failed to parse shorts JSON from LLM: ${(err as Error).message}`);
      }
    }

    throw new Error("LLM response did not contain a valid JSON array of shorts");
  }

  /**
   * Calls the LLM to discover candidate shorts from the timestamped transcript.
   */
  async callLlmCandidateDiscovery(timestampedTranscript: string): Promise<string> {
    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      return JSON.stringify([
        {
          title: "Mock Viral Hook & Explanation",
          shorts_transcript: "Did you know that sleep controls your dopamine? Let me explain how this biological secret works.",
          virality_reason: "High retention multi-segment short: climactic hook from later in video spliced with core explanation.",
          segments: [
            {
              start_time: 42.5,
              end_time: 46.2,
              segment_transcript: "Did you know that sleep controls your dopamine?",
            },
            {
              start_time: 14.0,
              end_time: 19.5,
              segment_transcript: "Let me explain how this biological secret works.",
            },
          ],
        },
      ]);
    }

    const systemPrompt = `You are an elite short-form video producer, viral content strategist, and retention architect for YouTube Shorts, Instagram Reels, and TikTok.
Your mission is to analyze the provided long-form video transcript with timestamps, and extract 3 to 7 compelling, high-retention viral shorts/reels.

CRITICAL GUIDELINES:
1. MULTI-SEGMENT MIX & MATCH:
   - Each short clip CAN and OFTEN SHOULD consist of MULTIPLE non-contiguous segments spliced together (e.g. 1 to 4 segments).
   - You have complete editorial freedom to MIX AND MATCH segments from ANY part of the long-form video to craft the most engaging, high-retention short possible.
   - Hook Injection: You can take a climactic statement, dramatic reveal, or high-energy quote from LATER in the video (e.g. at 04:30) and make it Segment 1 (the 0-3 second viral hook), then transition to Segment 2 (e.g. at 00:45) for setup/context, and Segment 3 (e.g. at 05:10) for the payoff or lesson!
   - Fluff & Tangent Removal: Cut out rambling tangents, filler words, or long pauses between key points by splicing 2 or 3 concise segments together.
   - Non-Chronological Flexibility: Segments do NOT have to be chronological if rearranging them produces a much stronger curiosity loop, narrative tension, and higher viewer retention.
   - Seamless Spoken Flow: When multiple segments are spliced together, ensure the transition between segments sounds natural, grammatically coherent, and intellectually satisfying as a single continuous spoken thought.

2. TARGET DURATION:
   - The TOTAL combined duration across all segments in a short must be between 30 and 60 seconds (minimum 20s, maximum 60s).
   - Calculate total duration as: sum of (end_time - start_time) for all segments in the short.

3. VIRAL HOOK:
   - Every short MUST begin with an irresistible pattern interrupt, curiosity gap, or emotional hook in the first 3 seconds of the very first segment.

4. STANDALONE VALUE:
   - Each short must deliver a self-contained story arc, actionable insight, or mind-blowing revelation requiring no prior context.

5. EXACT TIMESTAMP BOUNDARIES:
   - Every segment must have precise start_time and end_time values matching transcript word boundaries. Never cut off words mid-syllable.
   - Segments within the same short must not self-overlap in time.

6. TRANSCRIPT PARITY:
   - The concatenation of all segment_transcripts in their playback sequence must EXACTLY equal shorts_transcript!

7. EXACT SCHEMA: Output strictly a valid JSON array of objects adhering to this schema:
[
  {
    "title": "Short, punchy curiosity title (under 60 characters)",
    "shorts_transcript": "The complete continuous spoken text of the short across all segments in playback order...",
    "virality_reason": "Explanation of why this hooks viewers, how segments are mixed/matched, and why it drives high retention...",
    "segments": [
      {
        "start_time": 45.20,
        "end_time": 50.10,
        "segment_transcript": "Opening hook segment words..."
      },
      {
        "start_time": 12.30,
        "end_time": 38.60,
        "segment_transcript": "Follow-up context and payoff segment words..."
      }
    ]
  }
]
Output ONLY valid JSON. No markdown fences, no explanatory text.`;

    const response = await fetch(this.getChatCompletionsUrl(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.LLM_API_KEY}`,
      },
      body: JSON.stringify({
        model: config.LLM_MODEL,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: `Here is the long-form video transcript with word-level timestamps:\n\n${timestampedTranscript}` },
        ],
        temperature: 0.4,
      }),
    });

    if (!response.ok) {
      throw new Error(`LLM candidate discovery failed with status HTTP ${response.status}: ${response.statusText}`);
    }

    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error("Received empty response from LLM candidate discovery");
    }

    return content.trim();
  }

  /**
   * Runs an LLM verification pass to audit timestamps, parity, and continuity.
   */
  async callLlmVerification(timestampedTranscript: string, proposedShortsJson: string): Promise<string> {
    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      return proposedShortsJson;
    }

    const systemPrompt = `You are a strict QA verification inspector and video editorial auditor.
Your job is to rigorously verify and correct a candidate JSON list of viral shorts against the source timestamped transcript.

AUDIT CHECKLIST:
1. MULTI-SEGMENT MIX & MATCH:
   - Candidates can consist of single or multiple segments mixed and matched from any part of the video (including non-chronological order for hook-injection or fluff-removal).
   - Verify that when the segments are spliced together in the listed playback order, the spoken narrative flows smoothly, makes logical sense, and maintains high viewer retention.
2. TIMESTAMPS:
   - Verify that all start_time and end_time values are valid numbers, that start_time < end_time for every segment, and that segments within a short do not self-overlap.
   - Confirm that timestamps align cleanly with word boundaries in the transcript.
3. VERBATIM MATCH:
   - Check that each segment_transcript matches the actual words spoken in the transcript at those exact timestamps.
4. TRANSCRIPT PARITY:
   - Ensure the concatenation of all segment_transcripts in playback sequence seamlessly equals shorts_transcript without missing or added words.
5. TOTAL DURATION:
   - Verify that the sum of durations across all segments in each short is between 20 and 60 seconds (ideal: 30 to 60 seconds). Remove any short whose total duration is under 15 seconds.
6. CORRECTION:
   - Fix any slight timestamp drifts, word mismatches, or syntax errors.

OUTPUT FORMAT:
Return strictly the final verified JSON array of shorts adhering to the exact same schema. Output ONLY valid JSON.`;

    const userPrompt = `ORIGINAL TRANSCRIPT WITH TIMESTAMPS:\n${timestampedTranscript}\n\nPROPOSED CANDIDATE SHORTS JSON TO VERIFY:\n${proposedShortsJson}`;

    const response = await fetch(this.getChatCompletionsUrl(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.LLM_API_KEY}`,
      },
      body: JSON.stringify({
        model: config.LLM_MODEL,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.2,
      }),
    });

    if (!response.ok) {
      throw new Error(`LLM verification failed with status HTTP ${response.status}: ${response.statusText}`);
    }

    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error("Received empty response from LLM verification");
    }

    return content.trim();
  }

  /**
   * Processes a PENDING ShortsProject through transcription, LLM discovery, verification,
   * and populating the ShortsClip table.
   */
  async processPendingShortsProject(shortsProjectId: number): Promise<ShortsProject> {
    const shortsProject = await prisma.shortsProject.findUnique({
      where: { id: shortsProjectId },
      include: {
        videoProject: {
          include: {
            parts: {
              orderBy: { sequenceNumber: "asc" },
            },
          },
        },
      },
    });

    if (!shortsProject) {
      throw new Error(`ShortsProject with ID ${shortsProjectId} not found`);
    }

    if (shortsProject.status !== ShortsProjectStatus.PENDING) {
      console.log(`[ShortsService]: ShortsProject ${shortsProjectId} is already in status ${shortsProject.status}. Skipping.`);
      return shortsProject;
    }

    const videoProject = shortsProject.videoProject;
    const projectAssetDir =
      videoProject.exportDirectory ||
      path.resolve(path.join(config.ASSET_STORE_DIR, `project_${videoProject.id}`));

    // Locate source audio/video for Whisper transcription
    const candidateMediaPaths = [
      path.join(projectAssetDir, "stitched_audio.mp3"),
      path.join(projectAssetDir, "stitched_video_1440p.mp4"),
      path.join(projectAssetDir, "stitched_video.mp4"),
      path.join(projectAssetDir, "stitched_video_480p.mp4"),
    ];

    let mediaPathToTranscribe = candidateMediaPaths.find((p) => fs.existsSync(p));

    if (!mediaPathToTranscribe && process.env.MOCK_AI !== "true" && config.NODE_ENV !== "test") {
      throw new Error(`Cannot transcribe project ${videoProject.id}: No media file found in ${projectAssetDir}`);
    }

    if (!mediaPathToTranscribe) {
      mediaPathToTranscribe = candidateMediaPaths[0];
    }

    try {
      // 1. Transcription Step
      const transcribeStart = Date.now();
      let formattedTranscript = "";
      let groundTruthWords: WordTimestamp[] = [];

      if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
        formattedTranscript = `[0.00s - 4.50s] Welcome to this video on creating powerful systems.\n[4.50s - 9.20s] Today we will explore how consistency beats motivation.`;
      } else {
        console.log(`[ShortsService]: 🎙️ Obtaining ground-truth master video transcript for ShortsProject ${shortsProjectId}...`);
        await prisma.shortsProject.update({
          where: { id: shortsProjectId },
          data: { status: ShortsProjectStatus.TRANSCRIBING },
        });

        const masterTranscript = await this.getMasterVideoTranscript(projectAssetDir, videoProject.parts);
        formattedTranscript = this.formatTimestampedTranscript(masterTranscript);
        groundTruthWords = masterTranscript.words || [];
      }

      const transcribeSec = Number(((Date.now() - transcribeStart) / 1000).toFixed(2));

      await prisma.shortsProject.update({
        where: { id: shortsProjectId },
        data: {
          transcript: formattedTranscript,
          transcribeSec,
          status: ShortsProjectStatus.SEGMENT_SEARCH_IN_PROGRESS,
        },
      });

      // 2. GPU Coordination for LLM Phase
      await gpuCoordinator.ensurePhaseEnvironment("LLM");

      // 3. LLM Candidate Discovery Step
      console.log(`[ShortsService]: 🧠 Running LLM Candidate Discovery for ShortsProject ${shortsProjectId}...`);
      const llmSearchStart = Date.now();
      const rawShortsJson = await this.callLlmCandidateDiscovery(formattedTranscript);
      const llmSearchSec = Number(((Date.now() - llmSearchStart) / 1000).toFixed(2));

      await prisma.shortsProject.update({
        where: { id: shortsProjectId },
        data: {
          llmRawOutput: rawShortsJson,
          llmSearchSec,
          status: ShortsProjectStatus.VERIFYING,
        },
      });

      // 4. LLM Verification Step
      console.log(`[ShortsService]: 🔍 Running LLM Verification Pass for ShortsProject ${shortsProjectId}...`);
      const llmVerifyStart = Date.now();
      const verifiedShortsJson = await this.callLlmVerification(formattedTranscript, rawShortsJson);
      const llmVerifySec = Number(((Date.now() - llmVerifyStart) / 1000).toFixed(2));

      const parsedShorts = this.parseOrRepairShortsJson(verifiedShortsJson);
      console.log(`[ShortsService]: ✅ Verified ${parsedShorts.length} shorts for ShortsProject ${shortsProjectId}.`);

      // 5. Populate ShortsClip table entries
      for (const shortItem of parsedShorts) {
        if (!shortItem.title || !Array.isArray(shortItem.segments) || shortItem.segments.length === 0) {
          continue;
        }

        // Validate segments
        const cleanSegments: ShortSegment[] = [];

        for (const seg of shortItem.segments) {
          const start = typeof seg.start_time === "number" ? seg.start_time : parseFloat(String(seg.start_time));
          const end = typeof seg.end_time === "number" ? seg.end_time : parseFloat(String(seg.end_time));
          if (isNaN(start) || isNaN(end) || end <= start) {
            continue;
          }
          cleanSegments.push({
            start_time: Math.round(start * 100) / 100,
            end_time: Math.round(end * 100) / 100,
            segment_transcript: (seg.segment_transcript || "").trim(),
          });
        }

        if (cleanSegments.length === 0) continue;

        // Automatically snap segment start_time and end_time to ground-truth words
        const finalSegments = await this.snapSegmentsToGroundTruth(cleanSegments, groundTruthWords, mediaPathToTranscribe);
        const finalDuration = finalSegments.reduce((sum, s) => sum + (s.end_time - s.start_time), 0);

        await prisma.shortsClip.create({
          data: {
            shortsProjectId,
            title: shortItem.title.trim(),
            shortsTranscript: shortItem.shorts_transcript?.trim() || finalSegments.map((s) => s.segment_transcript).join(" "),
            viralityReason: shortItem.virality_reason?.trim() || null,
            segments: finalSegments as unknown as object,
            duration: Math.round(finalDuration * 100) / 100,
            status: ShortsClipStatus.PENDING,
          },
        });
      }

      return await prisma.shortsProject.update({
        where: { id: shortsProjectId },
        data: {
          llmVerifiedOutput: verifiedShortsJson,
          llmVerifySec,
          status: ShortsProjectStatus.CLIPS_IN_PROGRESS,
        },
      });
    } catch (err) {
      console.error(`[ShortsService]: ❌ Error processing ShortsProject ${shortsProjectId}:`, err);
      const errorMessage = err instanceof Error ? err.message : String(err);
      await prisma.shortsProject.update({
        where: { id: shortsProjectId },
        data: {
          status: ShortsProjectStatus.FAILED,
          errorMessage,
        },
      });
      throw err;
    }
  }

  /**
   * Invokes scripts/smart_reframe.py to analyze video framing for a segment.
   * Detects person positioning (off-center tracking) and wide text/screen (blur-stack).
   * Gracefully falls back to 9:16 center crop on any error or timeout.
   */
  async analyzeSegmentFraming(
    sourceVideoPath: string,
    startTime: number,
    endTime: number
  ): Promise<FramingShotDecision[]> {
    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      return [
        {
          start: startTime,
          end: endTime,
          mode: "CROP",
          cropX: null,
          reason: "Mock test mode default",
        },
      ];
    }

    const scriptPath = path.resolve(process.cwd(), "scripts", "smart_reframe.py");
    if (!fs.existsSync(scriptPath)) {
      return [
        {
          start: startTime,
          end: endTime,
          mode: "CROP",
          cropX: null,
          reason: "smart_reframe.py not found, fallback to center crop",
        },
      ];
    }

    const pythonBin = process.platform === "win32" ? "python" : "python3";
    const args = [
      scriptPath,
      "--video",
      sourceVideoPath,
      "--start",
      String(startTime),
      "--end",
      String(endTime),
      "--ffmpeg",
      this.getFfmpegBinary(),
    ];

    try {
      const { stdout } = await execFileAsync(pythonBin, args, {
        timeout: 30000,
      });
      const parsed = JSON.parse(stdout.trim());
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as FramingShotDecision[];
      }
    } catch (err) {
      console.warn(
        `[ShortsService]: ⚠️ Smart reframing analysis failed or timed out for [${startTime}s - ${endTime}s]. Falling back to center crop:`,
        (err as Error).message
      );
    }

    return [
      {
        start: startTime,
        end: endTime,
        mode: "CROP",
        cropX: null,
        reason: "Fallback to center crop",
      },
    ];
  }

  /**
   * Carves out segments with 9:16 center-crop, stitches them together,
   * and burns 9:16 vertical subtitles.
   */
  async carveAndStitchClip(clipId: number): Promise<ShortsClip> {
    const clip = await prisma.shortsClip.findUnique({
      where: { id: clipId },
      include: {
        shortsProject: {
          include: { videoProject: true },
        },
      },
    });

    if (!clip) {
      throw new Error(`ShortsClip with ID ${clipId} not found`);
    }

    if (clip.status === ShortsClipStatus.COMPLETED) {
      return clip;
    }

    const videoProject = clip.shortsProject.videoProject;
    const projectAssetDir =
      videoProject.exportDirectory ||
      path.resolve(path.join(config.ASSET_STORE_DIR, `project_${videoProject.id}`));

    const shortsDir = path.join(projectAssetDir, "shorts");
    if (!fs.existsSync(shortsDir)) {
      fs.mkdirSync(shortsDir, { recursive: true });
    }

    // Resolve master video file
    const candidateVideos = [
      path.join(projectAssetDir, "stitched_video_1440p.mp4"),
      path.join(projectAssetDir, "stitched_video.mp4"),
      path.join(projectAssetDir, "stitched_video_480p.mp4"),
    ];

    const sourceVideoPath = candidateVideos.find((p) => fs.existsSync(p));

    if (!sourceVideoPath && process.env.MOCK_AI !== "true" && config.NODE_ENV !== "test") {
      throw new Error(`Cannot render clip ${clipId}: Source video not found in ${projectAssetDir}`);
    }

    const rawClipPath = path.join(shortsDir, `clip_${clip.id}_raw_9x16.mp4`);
    const subtitledClipPath = path.join(shortsDir, `clip_${clip.id}_subtitled.mp4`);
    const existingAssPath = path.join(shortsDir, `clip_${clip.id}_raw_9x16_subtitles.ass`);
    const existingSrtPath = path.join(shortsDir, `clip_${clip.id}_raw_9x16_subtitles.srt`);
    if (fs.existsSync(existingAssPath)) {
      try { fs.unlinkSync(existingAssPath); } catch { /* ignore */ }
    }
    if (fs.existsSync(existingSrtPath)) {
      try { fs.unlinkSync(existingSrtPath); } catch { /* ignore */ }
    }

    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      fs.writeFileSync(rawClipPath, "MOCK_RAW_CLIP");
      fs.writeFileSync(subtitledClipPath, "MOCK_SUBTITLED_CLIP");
      const updated = await prisma.shortsClip.update({
        where: { id: clipId },
        data: {
          status: ShortsClipStatus.COMPLETED,
          rawVideoPath: rawClipPath,
          videoPath: subtitledClipPath,
          renderSec: 1.0,
          subtitlesSec: 1.0,
        },
      });
      await this.checkShortsProjectCompletion(clip.shortsProjectId);
      return updated;
    }

    await prisma.shortsClip.update({
      where: { id: clipId },
      data: { status: ShortsClipStatus.CARVING_IN_PROGRESS },
    });

    let segments = clip.segments as unknown as ShortSegment[];
    let clipWordTimestamps: WordTimestamp[] | undefined;

    // Load master video transcript words to snap segments and slice exact subtitle word timestamps
    try {
      const fullParts = await prisma.videoPart.findMany({
        where: { projectId: videoProject.id },
        orderBy: { sequenceNumber: "asc" },
      });
      const masterTranscript = await this.getMasterVideoTranscript(projectAssetDir, fullParts);
      if (masterTranscript && masterTranscript.words && masterTranscript.words.length > 0) {
        segments = await this.snapSegmentsToGroundTruth(segments, masterTranscript.words, sourceVideoPath);

        // Slice exact relative word timestamps for each segment to achieve 100% ground-truth subtitles
        let currentOffset = 0;
        const slicedWords: WordTimestamp[] = [];
        for (const seg of segments) {
          const segDuration = seg.end_time - seg.start_time;
          let wordsForSegment: WordTimestamp[] = [];
          if (seg.matchedWords && seg.matchedWords.length > 0) {
            wordsForSegment = seg.matchedWords;
          } else {
            wordsForSegment = masterTranscript.words.filter(
              (w) => w.start >= seg.start_time - 0.15 && w.end <= seg.end_time + 0.15
            );
          }

          for (let wIdx = 0; wIdx < wordsForSegment.length; wIdx++) {
            const w = wordsForSegment[wIdx];
            const isLast = (wIdx === wordsForSegment.length - 1);
            const relStart = currentOffset + Math.max(0, w.start - seg.start_time);
            const relEnd = isLast
              ? currentOffset + segDuration
              : currentOffset + Math.min(segDuration, Math.max(relStart + 0.05, w.end - seg.start_time));

            slicedWords.push({
              word: w.word,
              start: Math.round(relStart * 100) / 100,
              end: Math.round(relEnd * 100) / 100,
            });
          }
          currentOffset += segDuration;
        }
        if (slicedWords.length > 0) {
          clipWordTimestamps = slicedWords;
          console.log(`[ShortsService]: 🎯 Sliced ${slicedWords.length} ground-truth words from master video for Clip ${clip.id} subtitles.`);
        }
      }
    } catch (e) {
      console.warn(`[ShortsService]: Note: Could not align master words for Clip ${clip.id}:`, e);
    }

    const ffmpegCmd = this.getFfmpegBinary();
    const tempSegments: string[] = [];
    const filesToCleanup: string[] = [];
    const renderStart = Date.now();

    try {
      // 1. Carve each segment with smart reframing (off-center person crop, blur-stack, or double-split)
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const segDuration = Math.max(0.1, seg.end_time - seg.start_time);
        const shotDecisions = await this.analyzeSegmentFraming(sourceVideoPath!, seg.start_time, seg.end_time);

        // A. Extract continuous segment audio from sourceVideoPath in ONE unbroken pass
        // This guarantees pristine, uncut audio without boundary sample drops across visual shots
        const segAudioPath = path.join(shortsDir, `temp_seg_audio_${clip.id}_${i}.m4a`);
        filesToCleanup.push(segAudioPath);
        await execFileAsync(ffmpegCmd, [
          "-y",
          "-ss",
          String(seg.start_time),
          "-i",
          sourceVideoPath!,
          "-t",
          String(segDuration),
          "-vn",
          "-c:a",
          "aac",
          "-b:a",
          "192k",
          segAudioPath,
        ]);

        // B. Render visual shots for this segment (-an, video only)
        const shotVideoFiles: string[] = [];
        for (let sIdx = 0; sIdx < shotDecisions.length; sIdx++) {
          const shot = shotDecisions[sIdx];
          const shotDuration = Math.max(0.1, shot.end - shot.start);
          const shotVideoPath = path.join(shortsDir, `temp_shot_video_${clip.id}_${i}_${sIdx}.mp4`);
          shotVideoFiles.push(shotVideoPath);
          filesToCleanup.push(shotVideoPath);

          let filterString: string;
          let isComplexFilter = false;

          if (shot.mode === "DOUBLE_SPLIT") {
            isComplexFilter = true;
            // Section 1 (Top Half): PRESENTER only
            // Section 2 (Bottom Half): CONTENT / SLIDE only (no duplication of presenter)
            const topCropW = typeof shot.topCropW === "number" ? shot.topCropW : 1280;
            const topCropH = typeof shot.topCropH === "number" ? shot.topCropH : 1138;
            const topCropX = typeof shot.topCropX === "number" ? shot.topCropX : 1280;
            const topCropY = typeof shot.topCropY === "number" ? shot.topCropY : 0;

            const bottomCropW = typeof shot.bottomCropW === "number" ? shot.bottomCropW : 1280;
            const bottomCropH = typeof shot.bottomCropH === "number" ? shot.bottomCropH : 1138;
            const bottomCropX = typeof shot.bottomCropX === "number" ? shot.bottomCropX : 0;
            const bottomCropY = typeof shot.bottomCropY === "number" ? shot.bottomCropY : 0;

            filterString =
              `[0:v]crop=${topCropW}:${topCropH}:${topCropX}:${topCropY},scale=1080:960:flags=lanczos[top];` +
              `[0:v]crop=${bottomCropW}:${bottomCropH}:${bottomCropX}:${bottomCropY},scale=1080:960:force_original_aspect_ratio=decrease[bot_fg];` +
              `[0:v]crop=${bottomCropW}:${bottomCropH}:${bottomCropX}:${bottomCropY},scale=1080:960:force_original_aspect_ratio=increase,crop=1080:960,boxblur=20:5,eq=brightness=-0.15[bot_bg];` +
              `[bot_bg][bot_fg]overlay=(W-w)/2:(H-h)/2[bottom];` +
              `[top][bottom]vstack=inputs=2[outv]`;
          } else if (shot.mode === "BLUR_STACK") {
            // Fit 16:9 into 1080 width, blurred & darkened background, positioned slightly above center
            filterString =
              "split[v1][v2];" +
              "[v1]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=25:5,eq=brightness=-0.15[bg];" +
              "[v2]scale=1080:-2[fg];" +
              "[bg][fg]overlay=(W-w)/2:(H-h)/2-100";
          } else {
            // Crop mode: use calculated cropX offset (even integer) or default center
            const cropX = typeof shot.cropX === "number" ? shot.cropX : "2*trunc((iw-ow)/4)";
            filterString = `crop='2*trunc(ih*9/32)':'ih':'${cropX}':0,scale=1080:1920:flags=lanczos`;
          }

          const args = [
            "-y",
            "-ss",
            String(shot.start),
            "-i",
            sourceVideoPath!,
            "-t",
            String(shotDuration),
          ];

          if (isComplexFilter) {
            args.push("-filter_complex", filterString, "-map", "[outv]");
          } else {
            args.push("-vf", filterString);
          }

          args.push(
            "-c:v",
            "libx264",
            "-preset",
            "fast",
            "-crf",
            "18",
            "-r",
            "24",
            "-pix_fmt",
            "yuv420p",
            "-an",
            shotVideoPath
          );

          console.log(
            `[ShortsService]: Carving segment ${i + 1}/${segments.length} shot ${sIdx + 1}/${shotDecisions.length} for Clip ${clip.id} (${shot.start}s -> ${shot.end}s, mode: ${shot.mode}, reason: ${shot.reason ?? "N/A"})...`
          );
          await execFileAsync(ffmpegCmd, args);
        }

        // C. Combine video shots for this segment
        let segVideoPath: string;
        if (shotVideoFiles.length === 1) {
          segVideoPath = shotVideoFiles[0];
        } else {
          segVideoPath = path.join(shortsDir, `temp_seg_video_${clip.id}_${i}.mp4`);
          filesToCleanup.push(segVideoPath);
          const shotsConcatListPath = path.join(shortsDir, `concat_shots_${clip.id}_${i}.txt`);
          filesToCleanup.push(shotsConcatListPath);
          const shotsConcatContent = shotVideoFiles.map((f) => `file '${f.replace(/\\/g, "/")}'`).join("\n");
          fs.writeFileSync(shotsConcatListPath, shotsConcatContent, "utf-8");
          await execFileAsync(ffmpegCmd, [
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            shotsConcatListPath,
            "-c:v",
            "copy",
            segVideoPath,
          ]);
        }

        // D. Mux combined video with continuous segment audio
        const tempSegPath = path.join(shortsDir, `temp_seg_${clip.id}_${i}.mp4`);
        tempSegments.push(tempSegPath);
        filesToCleanup.push(tempSegPath);

        await execFileAsync(ffmpegCmd, [
          "-y",
          "-i",
          segVideoPath,
          "-i",
          segAudioPath,
          "-c:v",
          "copy",
          "-c:a",
          "copy",
          tempSegPath,
        ]);
      }

      // 2. Stitch carved segments into a single 9:16 video
      if (tempSegments.length === 1) {
        if (fs.existsSync(rawClipPath)) fs.unlinkSync(rawClipPath);
        fs.copyFileSync(tempSegments[0], rawClipPath);
      } else {
        const concatListPath = path.join(shortsDir, `concat_${clip.id}.txt`);
        filesToCleanup.push(concatListPath);
        const fileContent = tempSegments.map((f) => `file '${f.replace(/\\/g, "/")}'`).join("\n");
        fs.writeFileSync(concatListPath, fileContent, "utf-8");

        const concatArgs = [
          "-y",
          "-f",
          "concat",
          "-safe",
          "0",
          "-i",
          concatListPath,
          "-c:v",
          "copy",
          "-c:a",
          "aac",
          "-b:a",
          "192k",
          rawClipPath,
        ];
        await execFileAsync(ffmpegCmd, concatArgs);
      }

      // Clean up temp files immediately after successful stitching
      for (const f of filesToCleanup) {
        if (fs.existsSync(f)) {
          try {
            fs.unlinkSync(f);
          } catch {
            // ignore cleanup errors
          }
        }
      }


      const renderSec = Number(((Date.now() - renderStart) / 1000).toFixed(2));

      // 3. Burn 9:16 vertical subtitles
      console.log(`[ShortsService]: ✍️ Burning vertical 9:16 subtitles for Clip ${clip.id}...`);
      await prisma.shortsClip.update({
        where: { id: clipId },
        data: { status: ShortsClipStatus.BURNING_SUBTITLES_IN_PROGRESS },
      });

      const subtitlesStart = Date.now();
      const burnResult = await burnVerticalShortSubtitles({
        videoPath: rawClipPath,
        outputPath: subtitledClipPath,
        style: "tiktok",
        highlightWords: true,
        highlightColor: "green",
        maxWordsPerCue: 3,
        wordTimestamps: clipWordTimestamps,
        forceTranscribe: true,
      });
      const subtitlesSec = Number(((Date.now() - subtitlesStart) / 1000).toFixed(2));

      // 4. Update clip status to COMPLETED
      const updatedClip = await prisma.shortsClip.update({
        where: { id: clipId },
        data: {
          segments: segments as unknown as object,
          duration: Math.round(segments.reduce((acc, s) => acc + (s.end_time - s.start_time), 0) * 100) / 100,
          status: ShortsClipStatus.COMPLETED,
          rawVideoPath: rawClipPath,
          videoPath: burnResult.outputVideoPath,
          subtitlesPath: burnResult.subtitlesPath,
          renderSec,
          subtitlesSec,
        },
      });

      console.log(`[ShortsService]: ✅ Successfully completed Clip ${clip.id} in ${renderSec + subtitlesSec}s.`);

      // 5. Check if all sibling clips are done to complete parent ShortsProject
      await this.checkShortsProjectCompletion(clip.shortsProjectId);

      return updatedClip;
    } catch (err) {
      console.error(`[ShortsService]: ❌ Error carving/stitching Clip ${clip.id}:`, err);
      // Clean up any remaining temp files
      for (const f of filesToCleanup) {
        if (fs.existsSync(f)) {
          try {
            fs.unlinkSync(f);
          } catch {
            // ignore cleanup errors
          }
        }
      }

      const errorMessage = err instanceof Error ? err.message : String(err);
      await prisma.shortsClip.update({
        where: { id: clipId },
        data: {
          status: ShortsClipStatus.FAILED,
          retryCount: clip.retryCount + 1,
          errorMessage,
        },
      });
      throw err;
    }
  }

  /**
   * Checks if all clips of a ShortsProject are finished; if so, marks ShortsProject as COMPLETED.
   */
  async checkShortsProjectCompletion(shortsProjectId: number): Promise<void> {
    const totalClips = await prisma.shortsClip.count({
      where: { shortsProjectId },
    });

    const completedClips = await prisma.shortsClip.count({
      where: {
        shortsProjectId,
        status: ShortsClipStatus.COMPLETED,
      },
    });

    if (totalClips > 0 && totalClips === completedClips) {
      console.log(`[ShortsService]: 🎉 All ${totalClips} clips for ShortsProject ${shortsProjectId} are COMPLETED. Marking project COMPLETED.`);
      const renderAggregation = await prisma.shortsClip.aggregate({
        where: { shortsProjectId },
        _sum: { renderSec: true, subtitlesSec: true },
      });

      const totalRenderSec =
        (renderAggregation?._sum?.renderSec ?? 0) + (renderAggregation?._sum?.subtitlesSec ?? 0);

      await prisma.shortsProject.update({
        where: { id: shortsProjectId },
        data: {
          status: ShortsProjectStatus.COMPLETED,
          totalRenderSec,
        },
      });
    }
  }

  /**
   * Directly uploads a completed ShortsClip to YouTube or Instagram on-demand.
   */
  async uploadShortsClip(
    clipId: number,
    teamId: number,
    input: UploadShortsClipInput
  ): Promise<DirectShortsUploadResult> {
    const clip = await prisma.shortsClip.findFirst({
      where: { id: clipId, teamId },
      include: {
        shortsProject: {
          include: {
            videoProject: {
              include: { persona: true },
            },
          },
        },
      },
    });

    if (!clip) {
      throw new Error(`Shorts clip #${clipId} not found in this team`);
    }

    if (clip.status !== ShortsClipStatus.COMPLETED) {
      throw new Error(`Shorts clip #${clipId} is currently in '${clip.status}' status. Only COMPLETED clips can be uploaded.`);
    }

    const personaId = clip.shortsProject.videoProject.personaId;

    if (input.platform === SocialPlatform.YOUTUBE) {
      if (clip.youtubeStatus === UploadStatus.UPLOADING) {
        throw new Error(`Shorts clip #${clipId} is currently being uploaded to YouTube.`);
      }

      const account = await prisma.personaSocialAccount.findUnique({
        where: {
          personaId_platform: {
            personaId,
            platform: SocialPlatform.YOUTUBE,
          },
        },
      });

      if (!account) {
        throw new Error(`No connected YouTube account found for Persona #${personaId}. Please connect a YouTube account in Social Integrations.`);
      }

      const result = await youtubeUploadService.uploadShortsClip(clip, personaId, {
        uploadType: input.uploadType ?? UploadType.ACTUAL_POST,
        customTitle: input.customTitle,
        customTags: input.customTags,
      });

      return {
        platform: "YOUTUBE",
        videoId: result.videoId,
        youtubeUrl: result.youtubeUrl,
        youtubeStudioUrl: result.youtubeStudioUrl,
        privacyStatus: result.privacyStatus,
      };
    } else if (input.platform === SocialPlatform.INSTAGRAM) {
      if (clip.instagramStatus === UploadStatus.UPLOADING) {
        throw new Error(`Shorts clip #${clipId} is currently being published to Instagram.`);
      }

      const account = await prisma.personaSocialAccount.findUnique({
        where: {
          personaId_platform: {
            personaId,
            platform: SocialPlatform.INSTAGRAM,
          },
        },
      });

      if (!account) {
        throw new Error(`No connected Instagram account found for Persona #${personaId}. Please connect an Instagram account in Social Integrations.`);
      }

      const result = await instagramPublishService.publishReel(clip, personaId, {
        customCaption: input.customCaption,
      });

      return {
        platform: "INSTAGRAM",
        mediaId: result.mediaId,
        instagramUrl: result.instagramUrl,
      };
    } else {
      throw new Error(`Unsupported platform: ${input.platform}. Only YOUTUBE and INSTAGRAM are supported.`);
    }
  }
}

export const shortsService = new ShortsService();
