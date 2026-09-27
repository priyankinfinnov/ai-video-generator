import fs from "fs";
import path from "path";
import { config } from "../config/env";
import { prisma } from "../config/db";
import { llmClient } from "./ai/llm.client";
import { VideoProject, VideoProjectStatus, VideoPart, VideoPartAsset, ScriptIterationLog, PartAssetStatus, AssetType, ProjectType, ProjectLanguage, UploadStatus, SocialPlatform, UploadType, Prisma } from "@prisma/client";
import { formatWordTimestamps } from "../utils/whisperTranscriber";
import { countWords } from "../utils/wordCount";
import { sanitizeTtsText } from "../utils/ttsSanitizer";
import { formatPaginatedResponse, PaginationParams, PaginatedResponse } from "../utils/pagination";
import { youtubeUploadService, YouTubeUploadResult } from "./youtubeUpload.service";

export class PipelineService {
  constructor() {
    // setTimeout(() => {
    //   this.planVideoAssetsForProject(50);
    // }, 5000)
  }
  /**
   * Creates a new video project in PENDING state after validating persona existence.
   */
  async createProject(
    personaId: number,
    rawInputText?: string,
    roughLengthInMins?: number,
    generatedScript?: string,
    type?: ProjectType,
    language?: ProjectLanguage,
    isPublished?: boolean,
    publishedLink?: string,
    teamId: number = 1
  ): Promise<VideoProject> {
    const persona = await prisma.persona.findUnique({
      where: { id: personaId },
    });
    if (!persona) {
      throw new Error(`Persona with ID ${personaId} not found`);
    }
    if (teamId !== undefined && (persona as { teamId?: number }).teamId && (persona as { teamId?: number }).teamId !== teamId) {
      throw new Error(`Persona with ID ${personaId} not found in this team`);
    }

    let wordCount: number | null = null;
    let computedRoughLength = roughLengthInMins ?? null;

    if (generatedScript && generatedScript.trim() !== "") {
      wordCount = countWords(generatedScript);
      computedRoughLength = parseFloat((wordCount / 130).toFixed(2));
    }

    return await prisma.videoProject.create({
      data: {
        personaId,
        rawInputText: rawInputText ?? null,
        roughLengthInMins: computedRoughLength,
        generatedScript: generatedScript ?? null,
        wordCount,
        type: type ?? ProjectType.FULL_AI_GENERATED_VIDEO,
        language: language ?? ProjectLanguage.ENGLISH,
        status: VideoProjectStatus.PENDING,
        isPublished: isPublished ?? false,
        publishedLink: publishedLink ?? null,
        teamId,
      },
    });
  }

  /**
   * Lists video projects, optionally filtered by team and paginated.
   */
  async listProjects(
    teamId?: number,
    pagination?: PaginationParams,
    filters?: {
      youtubeStatus?: UploadStatus;
      personaId?: number;
    },
    sorting?: {
      sortBy?: string;
      sortOrder?: "asc" | "desc";
    }
  ): Promise<VideoProject[] | PaginatedResponse<VideoProject>> {
    const where: Prisma.VideoProjectWhereInput = teamId !== undefined ? { teamId } : {};

    if (filters?.youtubeStatus !== undefined) {
      where.youtubeStatus = filters.youtubeStatus;
    }
    if (filters?.personaId !== undefined) {
      where.personaId = filters.personaId;
    }

    const sortField = sorting?.sortBy || "createdAt";
    const sortOrder = sorting?.sortOrder || "desc";
    const orderBy: Prisma.VideoProjectOrderByWithRelationInput = {
      [sortField]: sortOrder,
    };

    if (!pagination) {
      return await prisma.videoProject.findMany({
        where,
        orderBy,
      });
    }

    const [totalCount, projects] = await Promise.all([
      prisma.videoProject.count({ where }),
      prisma.videoProject.findMany({
        where,
        skip: pagination.skip,
        take: pagination.take,
        orderBy,
      }),
    ]);

    return formatPaginatedResponse(projects, totalCount, pagination);
  }

  /**
   * Initiates the script generation, refinement, rewriting, and splitting steps for a PENDING video project.
   */
  async processPendingProject(projectId: number): Promise<{ project: VideoProject; partsCount: number }> {
    const existingProject = await prisma.videoProject.findUnique({
      where: { id: projectId },
      include: { persona: true },
    });

    if (!existingProject) {
      throw new Error(`Project with ID ${projectId} not found`);
    }

    if (!existingProject.persona) {
      throw new Error(`Persona with ID ${existingProject.personaId} not found for project ${projectId}`);
    }

    const persona = existingProject.persona;
    const rawInputText = existingProject.rawInputText;
    const roughLengthInMins = existingProject.roughLengthInMins;
    let generatedScript = existingProject.generatedScript;

    try {
      // Step 1: Script Generation (Skip if generatedScript is already provided)
      if (generatedScript && generatedScript.trim() !== "") {
        console.log(`[PipelineService] Project ${projectId}: Using pre-supplied generatedScript. Skipping LLM script generation.`);
        const wordCount = existingProject.wordCount ?? countWords(generatedScript);
        const computedRoughLength = parseFloat((wordCount / 130).toFixed(2));
        await prisma.videoProject.update({
          where: { id: projectId },
          data: {
            generatedScript,
            wordCount,
            roughLengthInMins: computedRoughLength,
            scriptGenSec: 0,
            status: VideoProjectStatus.SCRIPT_GENERATION_COMPLETED,
          },
        });
      } else {
        if (!rawInputText || rawInputText.trim() === "") {
          throw new Error(`Cannot generate script for project ${projectId}: rawInputText is missing and no generatedScript was provided`);
        }

        await prisma.videoProject.update({
          where: { id: projectId },
          data: { status: VideoProjectStatus.SCRIPT_GENERATION_IN_PROGRESS },
        });

        const lengthPrompt = ` Target word count approximately ${(roughLengthInMins || 1) * 130} words.`;
        let prompt = `Write a video script about: ${rawInputText}.${lengthPrompt}`;

        if (persona.writingDnaPath && fs.existsSync(persona.writingDnaPath)) {
          const writingDna = fs.readFileSync(persona.writingDnaPath, "utf-8");
          prompt += `\n\nWriting DNA Guidelines:\n${writingDna}`;
        }

        if (persona.scriptPromptPath && fs.existsSync(persona.scriptPromptPath)) {
          const scriptPrompt = fs.readFileSync(persona.scriptPromptPath, "utf-8");
          prompt += `\n\nScript Prompt Guidelines:\n${scriptPrompt}`;
        }

        const scriptGenStart = Date.now();
        const draftScript = await llmClient.generateScript(prompt, persona.topics, roughLengthInMins ?? undefined);
        const scriptGenSec = (Date.now() - scriptGenStart) / 1000;
        generatedScript = draftScript;
        const wordCount = countWords(generatedScript);

        await prisma.videoProject.update({
          where: { id: projectId },
          data: {
            generatedScript,
            wordCount,
            scriptGenSec,
            status: VideoProjectStatus.SCRIPT_GENERATION_COMPLETED,
          },
        });
      }

      if (!generatedScript) {
        throw new Error(`Project ${projectId} has no generated script after script generation step`);
      }

      // Step 1.5: Verify script language and translate if necessary
      const targetLanguage = existingProject.language || ProjectLanguage.ENGLISH;
      const isMatchingLanguage = await llmClient.verifyScriptLanguage(generatedScript, targetLanguage);
      if (!isMatchingLanguage) {
        console.log(`[PipelineService] Project ${projectId}: Generated script language does not match target language (${targetLanguage}). Translating script...`);
        const translatedScript = await llmClient.translateScript(generatedScript, targetLanguage);
        generatedScript = translatedScript;
        const wordCount = countWords(generatedScript);
        const computedRoughLength = parseFloat((wordCount / 130).toFixed(2));
        await prisma.videoProject.update({
          where: { id: projectId },
          data: {
            generatedScript,
            wordCount,
            roughLengthInMins: computedRoughLength,
          },
        });
      }

      let activeScript: string = generatedScript;

      // Step 1.6: LLM Script Evaluation & Improvement Loop (Script Judge)
      let judgeFilePath: string | null = null;
      if (persona.scriptJudgePath && fs.existsSync(persona.scriptJudgePath)) {
        judgeFilePath = persona.scriptJudgePath;
      } else if (fs.existsSync(`storage/personas/${persona.id}/${persona.id}_script_judge.md`)) {
        judgeFilePath = `storage/personas/${persona.id}/${persona.id}_script_judge.md`;
      } else if (fs.existsSync("storage/personas/1/1_script_judge.md")) {
        judgeFilePath = "storage/personas/1/1_script_judge.md";
      }

      if (judgeFilePath) {
        console.log(`[PipelineService] Project ${projectId}: Evaluating script with judge prompt from ${judgeFilePath}...`);
        const judgePromptTemplate = fs.readFileSync(judgeFilePath, "utf-8");
        const targetWordCount = existingProject.wordCount ?? Math.round((roughLengthInMins || 1) * 130);
        const writingDna = (persona.writingDnaPath && fs.existsSync(persona.writingDnaPath))
          ? fs.readFileSync(persona.writingDnaPath, "utf-8")
          : undefined;
        const scriptPromptGuidelines = (persona.scriptPromptPath && fs.existsSync(persona.scriptPromptPath))
          ? fs.readFileSync(persona.scriptPromptPath, "utf-8")
          : undefined;
        const topic = rawInputText || persona.topics.join(", ") || "General Topic";

        // Initial evaluation (Attempt 1)
        const initialJudgeStart = Date.now();
        let judgeResult = await llmClient.evaluateScriptWithJudge({
          script: activeScript,
          judgePromptTemplate,
          topic,
          targetWordCount,
          writingDna,
        });
        const initialJudgeGenSec = parseFloat(((Date.now() - initialJudgeStart) / 1000).toFixed(2));

        // Save Attempt 1 to ScriptIterationLog
        await prisma.scriptIterationLog.create({
          data: {
            projectId,
            attemptNumber: 1,
            scriptText: activeScript,
            verdict: typeof judgeResult.verdict === "string" ? judgeResult.verdict : null,
            score: typeof judgeResult.overall_score === "number" ? judgeResult.overall_score : null,
            judgeFeedback: JSON.stringify(judgeResult),
            judgeGenSec: initialJudgeGenSec,
          },
        });

        const isPass = (res: typeof judgeResult): boolean => {
          return res.verdict?.toUpperCase() === "PASS" || (typeof res.overall_score === "number" && res.overall_score >= 85);
        };

        if (isPass(judgeResult)) {
          console.log(`[PipelineService] Project ${projectId}: Initial script PASSED judge evaluation (verdict: ${judgeResult.verdict}, score: ${judgeResult.overall_score}/100).`);
        } else {
          console.log(`[PipelineService] Project ${projectId}: Initial script did not pass judge evaluation (verdict: ${judgeResult.verdict}, score: ${judgeResult.overall_score}/100). Entering improvement loop (max 3 attempts)...`);

          for (let attempt = 1; attempt <= 3; attempt++) {
            console.log(`[PipelineService] Project ${projectId}: Starting script improvement attempt ${attempt}/3...`);
            const improvedScript = await llmClient.improveScriptWithJudgeFeedback({
              script: activeScript,
              judgeFeedback: judgeResult,
              topic,
              targetWordCount,
              writingDna,
              scriptPromptGuidelines,
            });

            activeScript = improvedScript;

            // Re-evaluate with judge
            const attemptJudgeStart = Date.now();
            judgeResult = await llmClient.evaluateScriptWithJudge({
              script: activeScript,
              judgePromptTemplate,
              topic,
              targetWordCount,
              writingDna,
            });
            const attemptJudgeGenSec = parseFloat(((Date.now() - attemptJudgeStart) / 1000).toFixed(2));

            // Save improvement attempt to ScriptIterationLog (attemptNumber = attempt + 1)
            await prisma.scriptIterationLog.create({
              data: {
                projectId,
                attemptNumber: attempt + 1,
                scriptText: activeScript,
                verdict: typeof judgeResult.verdict === "string" ? judgeResult.verdict : null,
                score: typeof judgeResult.overall_score === "number" ? judgeResult.overall_score : null,
                judgeFeedback: JSON.stringify(judgeResult),
                judgeGenSec: attemptJudgeGenSec,
              },
            });

            console.log(`[PipelineService] Project ${projectId}: Improvement attempt ${attempt} evaluation: verdict=${judgeResult.verdict}, score=${judgeResult.overall_score}/100.`);

            if (isPass(judgeResult)) {
              console.log(`[PipelineService] Project ${projectId}: Script PASSED judge evaluation on improvement attempt ${attempt}.`);
              break;
            }

            if (attempt === 3) {
              console.warn(`[PipelineService] Project ${projectId}: Script did not reach PASS threshold after 3 improvement iterations (latest score: ${judgeResult.overall_score}). Proceeding with current revised script.`);
            }
          }
        }

        // Update database with final evaluated/improved script metrics
        const finalWordCount = countWords(activeScript);
        const computedRoughLength = parseFloat((finalWordCount / 130).toFixed(2));
        await prisma.videoProject.update({
          where: { id: projectId },
          data: {
            generatedScript: activeScript,
            wordCount: finalWordCount,
            roughLengthInMins: computedRoughLength,
          },
        });
      }

      // Step 2: Parts / Chapter Splitting
      await prisma.videoProject.update({
        where: { id: projectId },
        data: { status: VideoProjectStatus.PARTS_SPLITTING_IN_PROGRESS },
      });

      const partsSplittingStart = Date.now();
      const splitChapters = await llmClient.splitScriptIntoChapters(activeScript);
      if (!splitChapters || splitChapters.length === 0) {
        throw new Error("Generated script could not be split into any video chapters");
      }
      const partsSplittingSec = (Date.now() - partsSplittingStart) / 1000;
      const wordCounts = splitChapters.map((c) => countWords(c.text || ""));
      const maxWordsInChapters = Math.max(...wordCounts);
      const minWordsInChapters = Math.min(...wordCounts);
      const avgWordsInChapters = Math.round(wordCounts.reduce((a, b) => a + b, 0) / wordCounts.length);
      console.log(`[PipelineService] Project ${projectId}: Split script into ${splitChapters.length} chapters (min: ${minWordsInChapters}, max: ${maxWordsInChapters}, avg: ${avgWordsInChapters} words/chap).`);

      await prisma.videoProject.update({
        where: { id: projectId },
        data: {
          partsSplittingSec,
          status: VideoProjectStatus.PARTS_SPLITTING_COMPLETED,
        },
      });

      // Step 3: TTS Script Rewriting & Alignment
      await prisma.videoProject.update({
        where: { id: projectId },
        data: { status: VideoProjectStatus.TTS_SCRIPT_REWRITING_IN_PROGRESS },
      });

      const ttsRewriteStart = Date.now();
      const chaptersWithTts = await llmClient.rewriteChaptersForTts(splitChapters);
      const ttsRewriteSec = (Date.now() - ttsRewriteStart) / 1000;

      await prisma.videoProject.update({
        where: { id: projectId },
        data: {
          ttsRewriteSec,
          status: VideoProjectStatus.TTS_SCRIPT_REWRITING_COMPLETED,
        },
      });

      // Step 4: Parts DB Creation
      await prisma.videoProject.update({
        where: { id: projectId },
        data: { status: VideoProjectStatus.PARTS_CREATION_IN_PROGRESS },
      });

      const partsCreationStart = Date.now();
      await prisma.$transaction(
        chaptersWithTts.map((chapterObj, index) => {
          const partText = chapterObj.text || activeScript;
          const rawTts: string = typeof chapterObj.tts_script_lines === "string" && chapterObj.tts_script_lines
            ? chapterObj.tts_script_lines
            : partText;
          const ttsText = sanitizeTtsText(rawTts);
          return prisma.videoPart.create({
            data: {
              projectId: projectId,
              personaId: persona.id,
              sequenceNumber: index + 1,
              partText,
              ttsText,
              audioStatus: PartAssetStatus.PENDING,
            },
          });
        })
      );
      const partsCreationSec = (Date.now() - partsCreationStart) / 1000;

      const finalProject = await prisma.videoProject.update({
        where: { id: projectId },
        data: {
          partsCreationSec,
          status: VideoProjectStatus.PARTS_CREATION_COMPLETED,
        },
      });

      return { project: finalProject, partsCount: splitChapters.length };
    } catch (error) {
      console.error(`Pipeline failure for project ${projectId}:`, error);

      // Update status to FAILED in database
      await prisma.videoProject.update({
        where: { id: projectId },
        data: { status: VideoProjectStatus.FAILED },
      }).catch(err => console.error("Failed to update status to FAILED:", err));

      throw error;
    }
  }

  /**
   * Initiates a new video project and triggers the orchestration pipeline synchronously.
   */
  async initiateProject(
    personaId: number,
    rawInputText?: string,
    roughLengthInMins?: number,
    generatedScript?: string,
    type?: ProjectType,
    language?: ProjectLanguage
  ): Promise<{ project: VideoProject; partsCount: number }> {
    const project = await this.createProject(personaId, rawInputText, roughLengthInMins, generatedScript, type, language);
    return await this.processPendingProject(project.id);
  }

  /**
   * Helper to split a script text into sentences and group them into bigger parts (2-3 sentences each by default).
   */
  splitIntoSentences(text: string, minSentencesPerPart = 2, maxSentencesPerPart = 3): string[] {
    if (!text || text.trim() === "") {
      return [];
    }

    // Split by common sentence delimiters: . ! ? followed by optional quote/brackets and space, newline or end of line
    const sentenceEndRegex = /[^.!?\s][^.!?]*(?:[.!?]+['"”’)\]]*(?=\s|$)|(?=\n|$))/g;
    const sentences = (text.match(sentenceEndRegex) || [])
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    if (sentences.length === 0) {
      return [];
    }

    const parts: string[] = [];
    let i = 0;

    while (i < sentences.length) {
      const remaining = sentences.length - i;
      let chunkSize = maxSentencesPerPart;

      // If remaining sentences would leave a single sentence at the end (< minSentencesPerPart),
      // reduce current chunk size to balance it out (e.g., 4 sentences -> 2 + 2 instead of 3 + 1).
      if (remaining === maxSentencesPerPart + 1) {
        chunkSize = minSentencesPerPart;
      } else if (remaining < maxSentencesPerPart) {
        chunkSize = remaining;
      }

      const chunk = sentences.slice(i, i + chunkSize);
      parts.push(chunk.join(" "));
      i += chunkSize;
    }

    return parts;
  }

  /**
   * Plans and inserts video generation assets (VideoPartAsset) for all completed audio parts of a project.
   */
  async planVideoAssetsForProject(projectId: number): Promise<number> {
    const project = await prisma.videoProject.findUnique({
      where: { id: projectId },
      include: {
        persona: true,
        parts: {
          include: { assets: true },
          orderBy: { sequenceNumber: "asc" },
        },
      },
    });

    if (!project || !project.parts || project.parts.length === 0) return 0;

    const persona = project.persona;
    const partChapterMap = new Map<number, Record<string, unknown>>();
    const partPromptGenSecMap = new Map<number, number>();

    if (persona && persona.videoPromptPath && fs.existsSync(persona.videoPromptPath)) {
      let videoPromptGuidelines = "";
      if (persona.visualDnaPath && fs.existsSync(persona.visualDnaPath)) {
        const visualDna = fs.readFileSync(persona.visualDnaPath, "utf-8");
        videoPromptGuidelines += `Visual DNA Guidelines:\n${visualDna}\n\n`;
      }

      const videoPrompt = fs.readFileSync(persona.videoPromptPath, "utf-8");
      if (persona.visualDnaPath && fs.existsSync(persona.visualDnaPath)) {
        videoPromptGuidelines += `Video Prompt Guidelines:\n${videoPrompt}`;
      } else {
        videoPromptGuidelines += videoPrompt;
      }

      const BATCH_SIZE = 5;
      for (let i = 0; i < project.parts.length; i += BATCH_SIZE) {
        const batchParts = project.parts.slice(i, i + BATCH_SIZE);
        const scriptToPass = batchParts
          .map((p) => {
            const durationStr = p.audioDuration !== null && p.audioDuration !== undefined ? `${Math.round(p.audioDuration)}s` : "defined duration";
            let timestampBreakdown = "";
            if (p.wordTimestamps) {
              timestampBreakdown = formatWordTimestamps(p.wordTimestamps);
            }
            return `Chapter ${p.sequenceNumber}:\nText: ${p.partText}\nDefined Duration: ${durationStr}${timestampBreakdown ? `\nWord Level Timestamps:\n${timestampBreakdown}` : ""
              }`;
          })
          .join("\n\n");
        try {
          const batchStartTime = Date.now();
          const batchChapters = await llmClient.generateVideoChapters(scriptToPass, videoPromptGuidelines);
          const batchDurationSec = (Date.now() - batchStartTime) / 1000;
          const perPartGenSec = parseFloat((batchDurationSec / batchParts.length).toFixed(2));

          if (Array.isArray(batchChapters)) {
            for (let j = 0; j < batchParts.length; j++) {
              const part = batchParts[j];
              partPromptGenSecMap.set(part.id, perPartGenSec);
              if (batchChapters[j] && typeof batchChapters[j] === "object") {
                partChapterMap.set(part.id, batchChapters[j] as Record<string, unknown>);
              }
            }
          }
        } catch (err) {
          console.error(`[PipelineService]: Warning: generateVideoChapters failed for project ${projectId} (batch starting at index ${i}):`, err);
        }
      }
    }

    let createdCount = 0;
    for (let i = 0; i < project.parts.length; i++) {
      const part = project.parts[i];
      const hasVideoAsset = part.assets.some((a) => a.assetType === AssetType.VIDEO);
      if (!hasVideoAsset) {
        const chapterObj = partChapterMap.get(part.id);
        const chapterPromptStr = chapterObj ? JSON.stringify(chapterObj) : null;
        const promptGenSec = chapterPromptStr ? (partPromptGenSecMap.get(part.id) ?? 0) : 0;

        if (chapterPromptStr) {
          await prisma.videoPartAsset.create({
            data: {
              projectId: projectId,
              videoPartId: part.id,
              assetType: AssetType.VIDEO,
              prompt: chapterPromptStr,
              desiredDuration: part.audioDuration ?? null,
              promptGenSec: promptGenSec,
              status: PartAssetStatus.PENDING,
            },
          });
        } else {
          console.warn(
            `[PipelineService]: Video prompt generation failed for Project ${projectId} Part ${part.id} (Seq ${part.sequenceNumber}). Creating asset with FAILED status for manual intervention.`
          );
          await prisma.videoPartAsset.create({
            data: {
              projectId: projectId,
              videoPartId: part.id,
              assetType: AssetType.VIDEO,
              prompt: null,
              desiredDuration: part.audioDuration ?? null,
              promptGenSec: 0,
              status: PartAssetStatus.FAILED,
              retryCount: 0,
            },
          });
        }
        createdCount++;
      }
    }

    console.log(`[PipelineService]: Planned ${createdCount} video generation assets for Project ${projectId}.`);
    return createdCount;
  }

  /**
   * Retries video prompt generation via LLM for a sequential batch of up to 5 video assets missing prompts in a project.
   */
  async retryFailedVideoPromptsForProject(projectId: number): Promise<number> {
    const FAILED_COOLDOWN_MS = 60 * 1000;
    const now = Date.now();
    const failedRetryCutoff = new Date(now - FAILED_COOLDOWN_MS);

    const project = await prisma.videoProject.findUnique({
      where: { id: projectId },
      include: {
        persona: true,
      },
    });

    if (!project || !project.persona) {
      console.warn(`[PipelineService]: Project ${projectId} or persona not found for video prompt retry.`);
      return 0;
    }

    const candidateAssets = await prisma.videoPartAsset.findMany({
      where: {
        projectId,
        assetType: AssetType.VIDEO,
        status: PartAssetStatus.FAILED,
        updatedAt: { lt: failedRetryCutoff },
        OR: [{ prompt: null }, { prompt: "" }],
      },
      include: {
        videoPart: true,
      },
      orderBy: {
        videoPart: {
          sequenceNumber: "asc",
        },
      },
    });

    if (candidateAssets.length === 0) {
      return 0;
    }

    const BATCH_SIZE = 5;
    const batchAssets = candidateAssets.slice(0, BATCH_SIZE);
    const batchParts = batchAssets.map((a) => a.videoPart);

    const persona = project.persona;
    let videoPromptGuidelines = "";
    if (persona.visualDnaPath && fs.existsSync(persona.visualDnaPath)) {
      const visualDna = fs.readFileSync(persona.visualDnaPath, "utf-8");
      videoPromptGuidelines += `Visual DNA Guidelines:\n${visualDna}\n\n`;
    }

    if (persona.videoPromptPath && fs.existsSync(persona.videoPromptPath)) {
      const videoPrompt = fs.readFileSync(persona.videoPromptPath, "utf-8");
      if (persona.visualDnaPath && fs.existsSync(persona.visualDnaPath)) {
        videoPromptGuidelines += `Video Prompt Guidelines:\n${videoPrompt}`;
      } else {
        videoPromptGuidelines += videoPrompt;
      }
    }

    const scriptToPass = batchParts
      .map((p) => {
        const durationStr = p.audioDuration !== null && p.audioDuration !== undefined ? `${Math.round(p.audioDuration)}s` : "defined duration";
        let timestampBreakdown = "";
        if (p.wordTimestamps) {
          timestampBreakdown = formatWordTimestamps(p.wordTimestamps);
        }
        return `Chapter ${p.sequenceNumber}:\nText: ${p.partText}\nDefined Duration: ${durationStr}${timestampBreakdown ? `\nWord Level Timestamps:\n${timestampBreakdown}` : ""
          }`;
      })
      .join("\n\n");

    let updatedCount = 0;
    try {
      const batchStartTime = Date.now();
      const batchChapters = await llmClient.generateVideoChapters(scriptToPass, videoPromptGuidelines);
      const batchDurationSec = (Date.now() - batchStartTime) / 1000;
      const perPartGenSec = parseFloat((batchDurationSec / batchParts.length).toFixed(2));

      if (Array.isArray(batchChapters)) {
        for (let j = 0; j < batchAssets.length; j++) {
          const asset = batchAssets[j];
          if (batchChapters[j] && typeof batchChapters[j] === "object") {
            const chapterPromptStr = JSON.stringify(batchChapters[j]);
            await prisma.videoPartAsset.update({
              where: { id: asset.id },
              data: {
                prompt: chapterPromptStr,
                promptGenSec: perPartGenSec,
                status: PartAssetStatus.PENDING,
                retryCount: 0,
              },
            });
            updatedCount++;
          }
        }
      }
      console.log(`[PipelineService]: ✅ Retried and updated ${updatedCount} video generation asset prompts for Project ${projectId}.`);
    } catch (err) {
      console.error(`[PipelineService]: ❌ generateVideoChapters retry failed for Project ${projectId}:`, err);
      for (const asset of batchAssets) {
        await prisma.videoPartAsset.update({
          where: { id: asset.id },
          data: {
            status: PartAssetStatus.FAILED,
            retryCount: asset.retryCount + 1,
          },
        });
      }
      throw err;
    }

    return updatedCount;
  }

  /**
   * Creates talking head video assets (VideoPartAsset with assetType: TALKING_HEAD) for all parts of a TALKING_HEAD_VIDEO project,
   * bypassing LLM video prompt planning.
   */
  async createTalkingHeadAssetsForProject(projectId: number): Promise<number> {
    const project = await prisma.videoProject.findUnique({
      where: { id: projectId },
      include: {
        parts: {
          include: { assets: true },
          orderBy: { sequenceNumber: "asc" },
        },
      },
    });

    if (!project || !project.parts || project.parts.length === 0) return 0;

    let createdCount = 0;
    for (const part of project.parts) {
      const hasTalkingHeadAsset = part.assets.some((a) => a.assetType === AssetType.TALKING_HEAD);
      if (!hasTalkingHeadAsset) {
        await prisma.videoPartAsset.create({
          data: {
            projectId: projectId,
            videoPartId: part.id,
            assetType: AssetType.TALKING_HEAD,
            prompt: part.partText,
            desiredDuration: part.audioDuration ?? null,
            status: PartAssetStatus.PENDING,
          },
        });
        createdCount++;
      }
    }

    console.log(`[PipelineService]: Created ${createdCount} talking head assets directly for Project ${projectId}.`);
    return createdCount;
  }

  /**
   * Retrieves a project and its parts to check progress, optionally scoped to a team.
   */
  async getProjectDetails(
    projectId: number,
    teamId?: number
  ): Promise<{ project: VideoProject | null; parts: VideoPart[] }> {
    const project = teamId !== undefined
      ? await prisma.videoProject.findFirst({
          where: { id: projectId, teamId },
        })
      : await prisma.videoProject.findUnique({
          where: { id: projectId },
        });

    if (!project) {
      return { project: null, parts: [] };
    }

    const parts = await prisma.videoPart.findMany({
      where: { projectId, ...(teamId !== undefined ? { teamId } : {}) },
      include: { assets: true },
      orderBy: { sequenceNumber: "asc" },
    });

    return { project, parts };
  }

  /**
   * Updates mutable fields on an existing video project (e.g. publication status and published link),
   * verifying that the project belongs to the specified team when teamId is supplied.
   */
  async updateProject(
    projectId: number,
    teamIdOrData:
      | number
      | {
          isPublished?: boolean;
          publishedLink?: string | null;
          youtubeStatus?: UploadStatus | null;
          youtubeVideoId?: string | null;
          youtubeUrl?: string | null;
          youtubeStudioUrl?: string | null;
          youtubeUploadedAt?: Date | null;
          youtubeErrorMessage?: string | null;
        },
    dataParam?: {
      isPublished?: boolean;
      publishedLink?: string | null;
      youtubeStatus?: UploadStatus | null;
      youtubeVideoId?: string | null;
      youtubeUrl?: string | null;
      youtubeStudioUrl?: string | null;
      youtubeUploadedAt?: Date | null;
      youtubeErrorMessage?: string | null;
    }
  ): Promise<VideoProject> {
    let teamId: number | undefined;
    let data: {
      isPublished?: boolean;
      publishedLink?: string | null;
      youtubeStatus?: UploadStatus | null;
      youtubeVideoId?: string | null;
      youtubeUrl?: string | null;
      youtubeStudioUrl?: string | null;
      youtubeUploadedAt?: Date | null;
      youtubeErrorMessage?: string | null;
    };

    if (typeof teamIdOrData === "number") {
      teamId = teamIdOrData;
      data = dataParam || {};
    } else {
      teamId = undefined;
      data = teamIdOrData || {};
    }

    const existingProject = teamId !== undefined
      ? await prisma.videoProject.findFirst({
          where: { id: projectId, teamId },
        })
      : await prisma.videoProject.findUnique({
          where: { id: projectId },
        });

    if (!existingProject) {
      throw new Error(
        teamId !== undefined
          ? `Video project with ID ${projectId} not found in this team`
          : `Video project with ID ${projectId} not found`
      );
    }

    return await prisma.videoProject.update({
      where: { id: projectId },
      data,
    });
  }

  /**
   * Deletes a video project and cleans up its associated assets and directory,
   * verifying that the project belongs to the specified team when teamId is supplied.
   */
  async deleteProject(projectId: number, teamId?: number): Promise<VideoProject> {
    const existingProject = teamId !== undefined
      ? await prisma.videoProject.findFirst({
          where: { id: projectId, teamId },
        })
      : await prisma.videoProject.findUnique({
          where: { id: projectId },
        });

    if (!existingProject) {
      throw new Error(
        teamId !== undefined
          ? `Video project with ID ${projectId} not found in this team`
          : `Video project with ID ${projectId} not found`
      );
    }

    const deleted = await prisma.videoProject.delete({
      where: { id: projectId },
    });

    // Clean up filesystem storage directory if it exists
    try {
      const projectDir = path.resolve(config.ASSET_STORE_DIR, `project_${projectId}`);
      if (fs.existsSync(projectDir)) {
        fs.rmSync(projectDir, { recursive: true, force: true });
        console.log(`[PipelineService]: Cleaned up project asset directory: ${projectDir}`);
      }
    } catch (fsErr) {
      console.warn(`[PipelineService]: Warning: Failed to clean up asset directory for project ${projectId}:`, fsErr);
    }

    return deleted;
  }

  /**
   * Lists video parts with optional filtering by videoProjectId and teamId, with optional pagination.
   */
  async listVideoParts(
    videoProjectId?: number,
    teamId?: number,
    pagination?: PaginationParams
  ): Promise<VideoPart[] | PaginatedResponse<VideoPart>> {
    if (videoProjectId !== undefined && teamId !== undefined) {
      const vp = await prisma.videoProject.findFirst({
        where: { id: videoProjectId, teamId },
      });
      if (!vp) {
        throw new Error(`Video project with ID ${videoProjectId} not found in this team`);
      }
    }

    const where: Prisma.VideoPartWhereInput = {};
    if (teamId !== undefined) {
      where.teamId = teamId;
    }
    if (videoProjectId !== undefined) {
      where.projectId = videoProjectId;
    }

    if (!pagination) {
      return await prisma.videoPart.findMany({
        where: Object.keys(where).length > 0 ? where : undefined,
        include: { assets: true },
        orderBy: { sequenceNumber: "asc" },
      });
    }

    const [totalCount, parts] = await Promise.all([
      prisma.videoPart.count({ where: Object.keys(where).length > 0 ? where : undefined }),
      prisma.videoPart.findMany({
        where: Object.keys(where).length > 0 ? where : undefined,
        skip: pagination.skip,
        take: pagination.take,
        include: { assets: true },
        orderBy: { sequenceNumber: "asc" },
      }),
    ]);

    return formatPaginatedResponse(parts, totalCount, pagination);
  }

  /**
   * Retrieves a single VideoPart by ID, optionally scoped to a team.
   */
  async getVideoPart(id: number, teamId?: number): Promise<VideoPart | null> {
    if (teamId !== undefined) {
      return await prisma.videoPart.findFirst({
        where: { id, teamId },
        include: { assets: true },
      });
    }

    return await prisma.videoPart.findUnique({
      where: { id },
      include: { assets: true },
    });
  }

  /**
   * Lists video part assets with optional filtering by videoProjectId, videoPartId, and teamId, with optional pagination.
   */
  async listVideoPartAssets(
    videoProjectId?: number,
    videoPartId?: number,
    teamId?: number,
    pagination?: PaginationParams
  ): Promise<VideoPartAsset[] | PaginatedResponse<VideoPartAsset>> {
    if (videoProjectId !== undefined && teamId !== undefined) {
      const vp = await prisma.videoProject.findFirst({
        where: { id: videoProjectId, teamId },
      });
      if (!vp) {
        throw new Error(`Video project with ID ${videoProjectId} not found in this team`);
      }
    }

    if (videoPartId !== undefined && teamId !== undefined) {
      const part = await prisma.videoPart.findFirst({
        where: { id: videoPartId, teamId },
      });
      if (!part) {
        throw new Error(`Video part with ID ${videoPartId} not found in this team`);
      }
    }

    const where: Prisma.VideoPartAssetWhereInput = {};
    if (teamId !== undefined) {
      where.teamId = teamId;
    }
    if (videoProjectId !== undefined) {
      where.projectId = videoProjectId;
    }
    if (videoPartId !== undefined) {
      where.videoPartId = videoPartId;
    }

    if (!pagination) {
      return await prisma.videoPartAsset.findMany({
        where: Object.keys(where).length > 0 ? where : undefined,
        include: {
          videoPart: {
            select: {
              id: true,
              sequenceNumber: true,
              partText: true,
            },
          },
        },
        orderBy: { id: "asc" },
      });
    }

    const [totalCount, assets] = await Promise.all([
      prisma.videoPartAsset.count({ where: Object.keys(where).length > 0 ? where : undefined }),
      prisma.videoPartAsset.findMany({
        where: Object.keys(where).length > 0 ? where : undefined,
        skip: pagination.skip,
        take: pagination.take,
        include: {
          videoPart: {
            select: {
              id: true,
              sequenceNumber: true,
              partText: true,
            },
          },
        },
        orderBy: { id: "asc" },
      }),
    ]);

    return formatPaginatedResponse(assets, totalCount, pagination);
  }

  /**
   * Retrieves a single VideoPartAsset by ID, optionally scoped to a team.
   */
  async getVideoPartAsset(id: number, teamId?: number): Promise<VideoPartAsset | null> {
    if (teamId !== undefined) {
      return await prisma.videoPartAsset.findFirst({
        where: { id, teamId },
        include: {
          videoPart: {
            select: {
              id: true,
              sequenceNumber: true,
              partText: true,
            },
          },
        },
      });
    }

    return await prisma.videoPartAsset.findUnique({
      where: { id },
      include: {
        videoPart: {
          select: {
            id: true,
            sequenceNumber: true,
            partText: true,
          },
        },
      },
    });
  }

  /**
   * Lists script iteration logs with optional filtering by videoProjectId and teamId, with optional pagination.
   */
  async listScriptIterationLogs(
    videoProjectId?: number,
    teamId?: number,
    pagination?: PaginationParams
  ): Promise<ScriptIterationLog[] | PaginatedResponse<ScriptIterationLog>> {
    if (videoProjectId !== undefined && teamId !== undefined) {
      const vp = await prisma.videoProject.findFirst({
        where: { id: videoProjectId, teamId },
      });
      if (!vp) {
        throw new Error(`Video project with ID ${videoProjectId} not found in this team`);
      }
    }

    const where: Prisma.ScriptIterationLogWhereInput = {};
    if (teamId !== undefined) {
      where.teamId = teamId;
    }
    if (videoProjectId !== undefined) {
      where.projectId = videoProjectId;
    }

    if (!pagination) {
      return await prisma.scriptIterationLog.findMany({
        where: Object.keys(where).length > 0 ? where : undefined,
        orderBy: { attemptNumber: "asc" },
      });
    }

    const [totalCount, logs] = await Promise.all([
      prisma.scriptIterationLog.count({ where: Object.keys(where).length > 0 ? where : undefined }),
      prisma.scriptIterationLog.findMany({
        where: Object.keys(where).length > 0 ? where : undefined,
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { attemptNumber: "asc" },
      }),
    ]);

    return formatPaginatedResponse(logs, totalCount, pagination);
  }

  /**
   * Retrieves a single ScriptIterationLog by ID, optionally scoped to a team.
   */
  async getScriptIterationLog(id: number, teamId?: number): Promise<ScriptIterationLog | null> {
    if (teamId !== undefined) {
      return await prisma.scriptIterationLog.findFirst({
        where: { id, teamId },
      });
    }

    return await prisma.scriptIterationLog.findUnique({
      where: { id },
    });
  }

  /**
   * Directly uploads a completed video project to YouTube on-demand.
   */
  async uploadProject(
    projectId: number,
    teamId: number,
    input: {
      platform?: SocialPlatform;
      uploadType?: UploadType;
      customTitle?: string;
      customTags?: string[];
      titlePrefix?: string;
    } = {}
  ): Promise<YouTubeUploadResult> {
    const project = await prisma.videoProject.findFirst({
      where: { id: projectId, teamId },
      include: { persona: true },
    });

    if (!project) {
      throw new Error(`Video project #${projectId} not found in this team`);
    }

    if (project.status !== VideoProjectStatus.COMPLETED) {
      throw new Error(`Project #${projectId} is currently in '${project.status}' status. Only COMPLETED projects can be uploaded.`);
    }

    const platform = input.platform ?? SocialPlatform.YOUTUBE;
    if (platform !== SocialPlatform.YOUTUBE) {
      throw new Error(`Platform ${platform} is not supported for long-form video projects. Long-form video currently supports YOUTUBE.`);
    }

    if (project.youtubeStatus === UploadStatus.UPLOADING) {
      throw new Error(`Project #${projectId} is currently being uploaded.`);
    }

    const account = await prisma.personaSocialAccount.findUnique({
      where: {
        personaId_platform: {
          personaId: project.personaId,
          platform: SocialPlatform.YOUTUBE,
        },
      },
    });

    if (!account) {
      throw new Error(`No connected YouTube account found for Persona #${project.personaId}. Please connect a YouTube account in Social Integrations.`);
    }

    return await youtubeUploadService.uploadProjectDraft(project, {
      uploadType: input.uploadType ?? UploadType.DRAFT,
      customTitle: input.customTitle,
      customTags: input.customTags,
      titlePrefix: input.titlePrefix,
    });
  }
}

export const pipelineService = new PipelineService();
