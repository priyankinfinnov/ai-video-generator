import { prisma } from "../config/db";
import { llmClient } from "./ai/llm.client";
import { VideoProject, VideoProjectStatus, VideoPart, PartAssetStatus } from "@prisma/client";

export class PipelineService {
  /**
   * Initiates a new video project and triggers the orchestration pipeline.
   * Runs the generation, refining, and script splitting steps, updating DB status progressively.
   */
  async initiateProject(personaId: number, rawInputText: string, roughLengthInMins?: number): Promise<{ project: VideoProject; partsCount: number }> {
    // 1. Retrieve persona
    const persona = await prisma.persona.findUnique({
      where: { id: personaId },
    });
    if (!persona) {
      throw new Error(`Persona with ID ${personaId} not found`);
    }

    // 2. Create Project in PENDING state
    let project = await prisma.videoProject.create({
      data: {
        personaId,
        rawInputText,
        roughLengthInMins: roughLengthInMins ?? null,
        status: VideoProjectStatus.PENDING,
      },
    });

    // Run the pipeline asynchronously or synchronously? 
    // The prompt says: "The initial pipeline (steps 1–3) is triggered via an orchestrator endpoint. 
    // Return Project Details & Initial parts."
    // Let's run it inline (synchronously for the request) so we return the project and its split parts to the user.
    try {
      // 3. Update status: SCRIPT_GENERATION_IN_PROGRESS
      project = await prisma.videoProject.update({
        where: { id: project.id },
        data: { status: VideoProjectStatus.SCRIPT_GENERATION_IN_PROGRESS },
      });

      // 4. Generate initial script draft
      const topicsText = persona.topics.length > 0 ? persona.topics.join(", ") : "general content";
      const lengthPrompt = roughLengthInMins ? ` Target length: approximately ${roughLengthInMins} minute(s).` : "";
      const prompt = `Write a video script about: ${rawInputText}. Focus area/niche: ${topicsText}.${lengthPrompt}`;
      const draftScript = await llmClient.generateScript(prompt, persona.topics, roughLengthInMins);

      // 5. Refine script draft with persona styling guidelines
      // We can use a combination of topics and generic guidelines or name of the persona for style
      const stylingGuidelines = `Tone: engaging and informative. Custom styling: styled for creator ${persona.name}.`;
      const refinedScript = await llmClient.refineScript(draftScript, stylingGuidelines);

      // 5b. Rewrite text for TTS with inline tags and intonation before splitting
      const ttsScript = await llmClient.rewriteTextForTts(refinedScript);

      // 6. Update Project with generatedScript & status: PARTS_SPLITTING_IN_PROGRESS
      project = await prisma.videoProject.update({
        where: { id: project.id },
        data: {
          generatedScript: ttsScript,
          status: VideoProjectStatus.PARTS_SPLITTING_IN_PROGRESS,
        },
      });

      // 7. Split script into sentences/parts
      const parts = this.splitIntoSentences(ttsScript);
      if (parts.length === 0) {
        throw new Error("Generated script could not be split into any parts");
      }

      // 8. Bulk insert parts
      const partsData = parts.map((partText, index) => ({
        projectId: project.id,
        personaId,
        sequenceNumber: index + 1,
        partText,
        ttsText: partText,
        audioStatus: PartAssetStatus.PENDING,
        imageStatus: PartAssetStatus.PENDING,
      }));

      await prisma.videoPart.createMany({
        data: partsData,
      });

      // 9. Update Project status: PARTS_SPLITTING_COMPLETED
      project = await prisma.videoProject.update({
        where: { id: project.id },
        data: {
          status: VideoProjectStatus.PARTS_SPLITTING_COMPLETED,
        },
      });

      return { project, partsCount: parts.length };
    } catch (error) {
      console.error(`Pipeline failure for project ${project.id}:`, error);

      // Update status to FAILED in database
      await prisma.videoProject.update({
        where: { id: project.id },
        data: { status: VideoProjectStatus.FAILED },
      }).catch(err => console.error("Failed to update status to FAILED:", err));

      throw error;
    }
  }

  /**
   * Helper to split a script text into sentences and group them into bigger parts (2-3 sentences each by default).
   */
  splitIntoSentences(text: string, minSentencesPerPart = 2, maxSentencesPerPart = 3): string[] {
    if (!text || text.trim() === "") {
      return [];
    }

    // Split by common sentence delimiters: . ! ? followed by space, newline or end of line
    const sentenceEndRegex = /[^.!?\s][^.!?]*(?:[.!?]+(?=\s|$)|(?=\n|$))/g;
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
   * Retrieves a project and its parts to check progress.
   */
  async getProjectDetails(projectId: number): Promise<{ project: VideoProject | null; parts: VideoPart[] }> {
    const project = await prisma.videoProject.findUnique({
      where: { id: projectId },
    });

    const parts = await prisma.videoPart.findMany({
      where: { projectId },
      orderBy: { sequenceNumber: "asc" },
    });

    return { project, parts };
  }
}

export const pipelineService = new PipelineService();
