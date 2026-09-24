import fs from "fs";
import path from "path";
import util from "util";
import { execFile } from "child_process";
import ffmpegStatic from "ffmpeg-static";
import { prisma } from "../config/db";
import { config } from "../config/env";
import { gpuCoordinator } from "../cron/gpuCoordinator";
import { extractWordTimestamps, AudioTranscriptionResult, WordTimestamp } from "../utils/whisperTranscriber";
import { burnVerticalShortSubtitles } from "../utils/subtitleBurner";
import { ShortsProject, ShortsClip, ShortsProjectStatus, ShortsClipStatus } from "@prisma/client";

const execFileAsync = util.promisify(execFile);

export interface ShortSegment {
  start_time: number;
  end_time: number;
  segment_transcript: string;
}

export interface ProposedShortItem {
  title: string;
  shorts_transcript: string;
  virality_reason?: string;
  segments: ShortSegment[];
}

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
   * Creates a new ShortsProject entry in PENDING status for an existing VideoProject.
   */
  async createShortsProject(videoProjectId: number): Promise<ShortsProject> {
    const videoProject = await prisma.videoProject.findUnique({
      where: { id: videoProjectId },
    });

    if (!videoProject) {
      throw new Error(`Video project with ID ${videoProjectId} not found`);
    }

    const exportDir =
      videoProject.exportDirectory ||
      path.resolve(path.join(config.ASSET_STORE_DIR, `project_${videoProjectId}`));

    return await prisma.shortsProject.create({
      data: {
        videoProjectId,
        status: ShortsProjectStatus.PENDING,
        exportDirectory: exportDir,
      },
    });
  }

  /**
   * Retrieves a ShortsProject with its child clips and parent video project.
   */
  async getShortsProject(id: number): Promise<ShortsProject & { clips: ShortsClip[] } | null> {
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
   * Lists all ShortsProjects, optionally filtered by videoProjectId.
   */
  async listShortsProjects(videoProjectId?: number): Promise<ShortsProject[]> {
    return await prisma.shortsProject.findMany({
      where: videoProjectId !== undefined ? { videoProjectId } : undefined,
      include: {
        clips: {
          orderBy: { id: "asc" },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  /**
   * Retrieves a single ShortsClip by ID.
   */
  async getShortsClip(id: number): Promise<ShortsClip | null> {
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
      const endsWithSentence = /[.?!]$/.test(w.word.trim());
      const longPause = !isLast && words[i + 1].start - w.end > 0.4;
      const lineDuration = w.end - lineStart;

      if (isLast || endsWithSentence || currentWords.length >= 10 || lineDuration >= 4.0 || longPause) {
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
          title: "Mock Viral Insight",
          shorts_transcript: "This is a mock viral short candidate with high viewer retention.",
          virality_reason: "Immediate curiosity hook in the opening seconds.",
          segments: [
            {
              start_time: 0.0,
              end_time: 5.0,
              segment_transcript: "This is a mock viral short candidate with high viewer retention.",
            },
          ],
        },
      ]);
    }

    const systemPrompt = `You are an elite short-form video producer, viral content strategist, and retention architect for YouTube Shorts, Instagram Reels, and TikTok.
Your mission is to analyze the provided long-form video transcript with timestamps, and extract 3 to 7 compelling, high-retention viral shorts/reels.

CRITICAL GUIDELINES:
1. TARGET DURATION: Each short must be between 30 and 60 seconds (minimum 20s, maximum 60s).
2. HOOK: Every short must start with a powerful pattern interrupt, curiosity gap, or emotional hook in the first 3 seconds.
3. STANDALONE VALUE: Each short must be a self-contained story, surprising insight, or life lesson that requires no outside context.
4. ORDERED SEGMENTS: Segments must be from the source video in strictly non-decreasing chronological order.
5. TRANSCRIPT PARITY: The concatenation of all segment_transcripts for a short must EXACTLY equal its shorts_transcript!
6. EXACT SCHEMA: Output strictly a valid JSON array of objects adhering to this schema:
[
  {
    "title": "Short, punchy curiosity title (under 60 characters)",
    "shorts_transcript": "The complete continuous spoken text of the short...",
    "virality_reason": "Clear explanation of why this hooks viewers and drives high retention...",
    "segments": [
      {
        "start_time": 12.50,
        "end_time": 28.30,
        "segment_transcript": "The exact words spoken in this segment..."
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
1. TIMESTAMPS: Verify that all start_time and end_time values are numbers, that start_time < end_time, and that segments within a short do not overlap.
2. VERBATIM MATCH: Check that segment_transcript matches the actual words spoken in the transcript at those timestamps.
3. CONCATENATION: Ensure the combined segments in each short seamlessly equal shorts_transcript without missing words.
4. COHERENCE: Ensure the short does not cut off mid-sentence or mid-thought.
5. CORRECTION: Fix any timestamp drifts or text mismatches. Remove any short that is not viable or less than 15 seconds.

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
      include: { videoProject: true },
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
      console.log(`[ShortsService]: 🎙️ Transcribing media for ShortsProject ${shortsProjectId} (${mediaPathToTranscribe})...`);
      await prisma.shortsProject.update({
        where: { id: shortsProjectId },
        data: { status: ShortsProjectStatus.TRANSCRIBING },
      });

      const transcribeStart = Date.now();
      let formattedTranscript = "";

      if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
        formattedTranscript = `[0.00s - 4.50s] Welcome to this video on creating powerful systems.\n[4.50s - 9.20s] Today we will explore how consistency beats motivation.`;
      } else {
        const transcriptionResult = await extractWordTimestamps(mediaPathToTranscribe);
        formattedTranscript = this.formatTimestampedTranscript(transcriptionResult);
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
        let totalDuration = 0;

        for (const seg of shortItem.segments) {
          const start = typeof seg.start_time === "number" ? seg.start_time : parseFloat(String(seg.start_time));
          const end = typeof seg.end_time === "number" ? seg.end_time : parseFloat(String(seg.end_time));
          if (isNaN(start) || isNaN(end) || end <= start) {
            continue;
          }
          const duration = end - start;
          totalDuration += duration;
          cleanSegments.push({
            start_time: Math.round(start * 100) / 100,
            end_time: Math.round(end * 100) / 100,
            segment_transcript: (seg.segment_transcript || "").trim(),
          });
        }

        if (cleanSegments.length === 0) continue;

        await prisma.shortsClip.create({
          data: {
            shortsProjectId,
            title: shortItem.title.trim(),
            shortsTranscript: shortItem.shorts_transcript?.trim() || cleanSegments.map((s) => s.segment_transcript).join(" "),
            viralityReason: shortItem.virality_reason?.trim() || null,
            segments: cleanSegments as unknown as object,
            duration: Math.round(totalDuration * 100) / 100,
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

    const segments = clip.segments as unknown as ShortSegment[];
    const ffmpegCmd = this.getFfmpegBinary();
    const tempSegments: string[] = [];
    const renderStart = Date.now();

    try {
      // 1. Carve each segment with 9:16 center-crop
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const segDuration = seg.end_time - seg.start_time;
        const tempSegPath = path.join(shortsDir, `temp_seg_${clip.id}_${i}.mp4`);
        tempSegments.push(tempSegPath);

        // FFmpeg filter:
        // 1. crop to 9:16 centered (ih*9/16 width, ih height, centered X offset, even dimensions guaranteed)
        // 2. scale to 1080x1920 Full HD vertical with lanczos interpolation
        const cropFilter = "crop='2*trunc(ih*9/32)':'ih':'2*trunc((iw-ow)/4)':0,scale=1080:1920:flags=lanczos";

        const args = [
          "-y",
          "-ss",
          String(seg.start_time),
          "-t",
          String(segDuration),
          "-i",
          sourceVideoPath!,
          "-vf",
          cropFilter,
          "-c:v",
          "libx264",
          "-preset",
          "fast",
          "-crf",
          "18",
          "-pix_fmt",
          "yuv420p",
          "-c:a",
          "aac",
          "-b:a",
          "192k",
          tempSegPath,
        ];

        console.log(`[ShortsService]: Carving segment ${i + 1}/${segments.length} for Clip ${clip.id} (${seg.start_time}s -> ${seg.end_time}s)...`);
        await execFileAsync(ffmpegCmd, args);
      }

      // 2. Stitch carved segments into a single 9:16 video
      if (tempSegments.length === 1) {
        if (fs.existsSync(rawClipPath)) fs.unlinkSync(rawClipPath);
        fs.renameSync(tempSegments[0], rawClipPath);
      } else {
        const concatListPath = path.join(shortsDir, `concat_${clip.id}.txt`);
        const fileContent = tempSegments.map((f) => `file '${f.replace(/\\/g, "/")}'`).join("\n");
        fs.writeFileSync(concatListPath, fileContent, "utf-8");

        const concatArgs = ["-y", "-f", "concat", "-safe", "0", "-i", concatListPath, "-c", "copy", rawClipPath];
        await execFileAsync(ffmpegCmd, concatArgs);

        if (fs.existsSync(concatListPath)) fs.unlinkSync(concatListPath);
        for (const f of tempSegments) {
          if (fs.existsSync(f)) fs.unlinkSync(f);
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
        style: "shorts-box",
        highlightWords: true,
        highlightColor: "yellow",
      });
      const subtitlesSec = Number(((Date.now() - subtitlesStart) / 1000).toFixed(2));

      // 4. Update clip status to COMPLETED
      const updatedClip = await prisma.shortsClip.update({
        where: { id: clipId },
        data: {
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
      for (const f of tempSegments) {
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
}

export const shortsService = new ShortsService();
