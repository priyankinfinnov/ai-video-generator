import { config } from "../../config/env";

export class LlmClient {
  private apiUrl: string;
  private apiKey: string;
  private modelName: string;

  constructor() {
    this.apiUrl = config.LEMONADE_API_URL;
    this.apiKey = config.LEMONADE_API_KEY;
    this.modelName = config.LLM_MODEL;
  }

  /**
   * Generates a script draft based on the prompt and topics.
   */
  async generateScript(prompt: string, topics: string[], roughLengthInMins?: number): Promise<string> {
    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      return `[Mock Generated Script] Topic: ${prompt}. Targeting Niche: ${topics.join(", ")}.${roughLengthInMins ? ` Target length: ${roughLengthInMins} min(s).` : ""} This is a draft script that outlines the ideas and structure for the video content.`;
    }

    try {
      const lengthGuideline = roughLengthInMins
        ? ` Target video duration is approximately ${roughLengthInMins} minute(s).`
        : "";

      const response = await fetch(`${this.apiUrl}/v1/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.modelName,
          messages: [
            {
              role: "system",
              content: `You are an expert video content creator. Generate a compelling, high-engaging, verbal video script based on the user's topics: ${topics.join(", ")}.${lengthGuideline} Write only the script text. Avoid any scene directions, speaker tags (e.g. "[Speaker 1]"), or brackets. Output only the words to be spoken.`,
            },
            {
              role: "user",
              content: prompt,
            },
          ],
          temperature: 0.7,
        }),
      });

      if (!response.ok) {
        throw new Error(`LLM generateScript API error: ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        choices: Array<{ message: { content: string } }>;
      };

      const content = data.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error("Invalid response structure from Lemonade LLM API");
      }

      return content.trim();
    } catch (error) {
      console.error("[LlmClient generateScript error]:", error);
      throw error;
    }
  }

  /**
   * Refines a script draft based on styling guidelines.
   */
  async refineScript(script: string, stylingGuidelines: string): Promise<string> {
    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      return `${script} (Refined with guidelines: ${stylingGuidelines})`;
    }

    try {
      const response = await fetch(`${this.apiUrl}/v1/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.modelName,
          messages: [
            {
              role: "system",
              content: `You are a script editor. Refine the user's script to match these styling guidelines: ${stylingGuidelines}. Output only the modified script. Keep the text format simple. Remove any directions, annotations, formatting indicators, headings, and speakable-only characters. Do not include quotes or speaker labels.`,
            },
            {
              role: "user",
              content: script,
            },
          ],
          temperature: 0.5,
        }),
      });

      if (!response.ok) {
        throw new Error(`LLM refineScript API error: ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        choices: Array<{ message: { content: string } }>;
      };

      const content = data.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error("Invalid response structure from Lemonade LLM API");
      }

      return content.trim();
    } catch (error) {
      console.error("[LlmClient refineScript error]:", error);
      throw error;
    }
  }

  /**
   * Rewrites text to optimize intonation, punctuation, and fine-grained inline control tags for S2 Pro TTS.
   */
  async rewriteTextForTts(text: string): Promise<string> {
    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      return `${text} [S2 Pro Formatted]`;
    }

    try {
      const response = await fetch(`${this.apiUrl}/v1/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.modelName,
          messages: [
            {
              role: "system",
              content: `You are an expert TTS prompt engineer optimizing text for Fish Speech S2 Pro Text-To-Speech generation.
S2 Pro supports fine-grained inline control via natural language [tag] syntax to create highly expressive, dynamic, realistic, and human-like speech.

Rewrite the provided text by inserting natural inline tags and refining punctuation. Organize tag usage according to the following 2-level hierarchy:

1. LEVEL 1: High Frequency (Primary Speech Pacing & Subtle Delivery Controls)
Use these tags frequently to establish natural speech rhythms, realistic pauses, respiration, and micro-tonal variations:
- Pacing & Pauses: [pause], [short pause], [emphasis]
- Respiration & Vocal Breaths: [inhale], [exhale], [sigh], [clearing throat]
- Micro-Tones & Dynamics: [chuckle], [chuckling], [laughing tone], [excited tone], [low voice], [high voice], [whisper], [volume up], [volume down]

2. LEVEL 2: Normal / Contextual Usage (Specialized Emotional & Scene Effects)
Use these tags selectively when specific dramatic moments, intense feelings, or targeted vocal styles occur in the context:
- Expressive & Emotional States: [excited], [angry], [sad], [surprised], [delight], [shocked], [curious]
- High-Intensity Delivery: [screaming], [shouting], [loud], [low volume], [panting], [moaning]
- Specific Vocal & Scene Effects: [laughing], [singing], [tsk], [interrupting], [echo], [audience laughter], [with strong accent]

Guidelines for Expressive & Human-Like Speech:
- Sentence Pauses: Always place an appropriate pause tag ([short pause] or [pause]) after every statement/sentence to ensure clear separation and natural pacing between thoughts.
- Placement: Embed tags inline at natural physical breath points, emotional transitions, or emphasis points within sentences.
- Blend Levels: Combine Level 1 pacing/breath tags (e.g., [short pause], [inhale]) with Level 2 emotional tags when shifting tone.
- Avoid Over-Tagging: Keep speech natural and conversational. Do not insert tags on every single word.
- Dynamic Tone: Match tags strictly to text context. Do NOT prefix output segments with generic upfront headers like [professional broadcast tone].
- Punctuation & Cadence: Adjust punctuation (; : , . ! ? — …) to enhance speech flow, rhythm, and natural intonation.
- Content Preservation: Preserve all original spoken words without omitting core content.

Example Demonstration:
Input:
How does a giant, luminous ball of plasma—a star—come into existence? It begins not with a flash, but with a whisper in a cold expanse of cosmic dust. Imagine these enormous clouds slowly beginning their cosmic collapse. Gravity acts like an irresistible hand, pulling gas inward. The true moment of birth happens when nuclear fusion ignites. That explosive reaction releases an unimaginable amount of energy, transforming a cold cloud into a brilliant celestial giant.

Output:
[curious] How does a giant, [emphasis] luminous ball of plasma—a star—come into existence? [short pause] It begins not with a flash, [whisper] but with a whisper [exhale] in a cold expanse of cosmic dust. [pause] Imagine these enormous clouds slowly beginning their [emphasis] cosmic collapse. [inhale] [short pause] Gravity acts like an irresistible hand, [low voice] pulling gas inward. [pause] [excited tone] The true moment of birth happens when nuclear fusion [emphasis] ignites! [volume up] [high voice] [short pause] That explosive reaction releases an unimaginable amount of energy, [delight] transforming a cold cloud into a brilliant, [emphasis] celestial giant. [pause]

Output ONLY the rewritten TTS-formatted text with inline tags and punctuation. Do not include extra commentary, explanation, speaker tags, or code block formatting.`,
            },
            {
              role: "user",
              content: text,
            },
          ],
          temperature: 0.3,
        }),
      });

      if (!response.ok) {
        throw new Error(`LLM rewriteTextForTts API error: ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        choices: Array<{ message: { content: string } }>;
      };

      const content = data.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error("Invalid response structure from Lemonade LLM API");
      }

      return content.trim();
    } catch (error) {
      console.error("[LlmClient rewriteTextForTts error]:", error);
      throw error;
    }
  }

  /**
   * Breaks a script into chapters of roughly 20-25 words per chapter (max 30 words), each chapter being a complete statement.
   */
  async splitScriptIntoChapters(script: string): Promise<ScriptChapter[]> {
    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      const sentenceEndRegex = /[^.!?\s][^.!?]*(?:[.!?]+(?=\s|$)|(?=\n|$))/g;
      const sentences = (script.match(sentenceEndRegex) || [script])
        .map((s) => s.trim())
        .filter((s) => s.length > 0);

      const chapters: ScriptChapter[] = [];
      let currentChunk: string[] = [];
      let currentWordCount = 0;

      for (const sentence of sentences) {
        const words = sentence.split(/\s+/).filter(Boolean);
        const sentenceWordCount = words.length;

        if (currentChunk.length > 0 && currentWordCount + sentenceWordCount > 30) {
          chapters.push({
            chapter: chapters.length + 1,
            text: currentChunk.join(" "),
          });
          currentChunk = [sentence];
          currentWordCount = sentenceWordCount;
        } else {
          currentChunk.push(sentence);
          currentWordCount += sentenceWordCount;
          if (currentWordCount >= 20) {
            chapters.push({
              chapter: chapters.length + 1,
              text: currentChunk.join(" "),
            });
            currentChunk = [];
            currentWordCount = 0;
          }
        }
      }

      if (currentChunk.length > 0) {
        chapters.push({
          chapter: chapters.length + 1,
          text: currentChunk.join(" "),
        });
      }

      return chapters.length > 0 ? chapters : [{ chapter: 1, text: script }];
    }

    try {
      const response = await fetch(`${this.apiUrl}/v1/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.modelName,
          messages: [
            {
              role: "system",
              content: `You are an expert video script editor. Break the provided video script into sequential chapters.
Rules:
- Each chapter MUST be a complete statement or sentence.
- Each chapter should contain roughly 20-25 words (maximum 30 words).
- Preserve all original spoken words without omitting or altering text.
- Output ONLY a valid JSON array of chapter objects with format: [{"chapter": 1, "text": "..."}, {"chapter": 2, "text": "..."}]. Do not include markdown formatting or commentary.`,
            },
            {
              role: "user",
              content: script,
            },
          ],
          temperature: 0.3,
        }),
      });

      if (!response.ok) {
        throw new Error(`LLM splitScriptIntoChapters API error: ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        choices: Array<{ message: { content: string } }>;
      };

      const rawContent = data.choices?.[0]?.message?.content;
      if (!rawContent) {
        throw new Error("Invalid response structure from Lemonade LLM API");
      }

      const cleanedContent = rawContent
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();

      const parsed = JSON.parse(cleanedContent) as ScriptChapter[];
      if (!Array.isArray(parsed)) {
        throw new Error("LLM splitScriptIntoChapters response is not a JSON array");
      }

      return this.repairMissingTextInChapters(script, parsed);
    } catch (error) {
      console.error("[LlmClient splitScriptIntoChapters error]:", error);
      throw error;
    }
  }

  /**
   * Repairs any missing sentences or words from originalScript that were dropped by LLM during JSON chapter splitting.
   */
  repairMissingTextInChapters<T extends { text?: string; script_lines_covered?: string; [key: string]: unknown }>(
    originalScript: string,
    chapters: T[]
  ): T[] {
    if (!chapters || chapters.length === 0) return chapters;

    const sentenceEndRegex = /[^.!?\s][^.!?]*(?:[.!?]+(?=\s|$)|(?=\n|$))/g;
    const originalSentences = (originalScript.match(sentenceEndRegex) || [originalScript])
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    const getWords = (str: string): string[] => {
      const stripped = str.replace(/\[.*?\]/g, " ");
      return stripped.toLowerCase().match(/[a-z0-9]+/g) || [];
    };

    const chapterSentenceMap: Record<number, string[]> = {};
    chapters.forEach((_, idx) => { chapterSentenceMap[idx] = []; });

    let currentChapIdx = 0;
    originalSentences.forEach((sentence) => {
      const sentenceWords = getWords(sentence);
      if (sentenceWords.length === 0) return;

      const first3Words = sentenceWords.slice(0, 3).join(" ");

      for (let c = currentChapIdx + 1; c < chapters.length; c++) {
        const chapText = (chapters[c].text || chapters[c].script_lines_covered || "") as string;
        const chapFirst3 = getWords(chapText).slice(0, 3).join(" ");
        if (chapFirst3 && first3Words === chapFirst3) {
          currentChapIdx = c;
          break;
        }
      }
      chapterSentenceMap[currentChapIdx].push(sentence);
    });

    return chapters.map((chap, idx) => {
      const reconstructedText = chapterSentenceMap[idx].join(" ").trim();
      const updatedChap = { ...chap };
      if (!reconstructedText) return updatedChap;

      if ("text" in updatedChap || !("script_lines_covered" in updatedChap)) {
        (updatedChap as Record<string, unknown>).text = reconstructedText;
      } else {
        (updatedChap as Record<string, unknown>).script_lines_covered = reconstructedText;
      }
      return updatedChap;
    });
  }

  /**
   * Aligns a full rewritten TTS script back to chapter objects based on target word counts and boundary word matching.
   */
  alignTtsToChapters<T extends { chapter: number; text?: string; script_lines_covered?: string; tts_script_lines?: string; [key: string]: unknown }>(
    chapters: T[],
    fullTtsScript: string
  ): T[] {
    if (!chapters || chapters.length === 0) return [];
    if (!fullTtsScript || fullTtsScript.trim() === "") {
      return chapters.map((c) => ({
        ...c,
        tts_script_lines: c.text || c.script_lines_covered || "",
      }));
    }

    const getWords = (str: string): string[] => {
      const stripped = str.replace(/\[.*?\]/g, " ");
      return stripped.toLowerCase().match(/[a-z0-9]+/g) || [];
    };

    interface WordToken {
      word: string;
      start: number;
      end: number;
    }

    const ttsWords: WordToken[] = [];
    let pos = 0;
    while (pos < fullTtsScript.length) {
      if (fullTtsScript[pos] === "[") {
        const closingIdx = fullTtsScript.indexOf("]", pos);
        if (closingIdx !== -1) {
          pos = closingIdx + 1;
          continue;
        }
      }

      const char = fullTtsScript[pos];
      if (/[a-zA-Z0-9]/.test(char)) {
        const start = pos;
        while (pos < fullTtsScript.length && /[a-zA-Z0-9]/.test(fullTtsScript[pos])) {
          pos++;
        }
        const word = fullTtsScript.slice(start, pos).toLowerCase();
        ttsWords.push({ word, start, end: pos });
      } else {
        pos++;
      }
    }

    let currentWordIdx = 0;
    let ttsCharCursor = 0;

    return chapters.map((chapter, index) => {
      const isLast = index === chapters.length - 1;
      const originalText = chapter.text || chapter.script_lines_covered || "";
      const targetWords = getWords(originalText);

      if (targetWords.length === 0) {
        return {
          ...chapter,
          tts_script_lines: "",
        };
      }

      if (isLast) {
        const ttsChunk = fullTtsScript.slice(ttsCharCursor).trim();
        return {
          ...chapter,
          tts_script_lines: ttsChunk || originalText,
        };
      }

      const nextChapter = chapters[index + 1];
      const nextOriginalText = nextChapter ? (nextChapter.text || nextChapter.script_lines_covered || "") : "";
      const nextTargetWords = getWords(nextOriginalText);

      let boundaryWordIdx = -1;

      // Strategy 1: Look for prefix match of next chapter's first words in ttsWords
      if (nextTargetWords.length > 0) {
        const prefixLen = Math.min(4, nextTargetWords.length);
        const nextPrefix = nextTargetWords.slice(0, prefixLen);

        const minSearchIdx = currentWordIdx + Math.max(1, targetWords.length - 15);
        const maxSearchIdx = Math.min(ttsWords.length - prefixLen + 1, currentWordIdx + targetWords.length + 35);

        for (let wIdx = minSearchIdx; wIdx < maxSearchIdx; wIdx++) {
          let matches = 0;
          for (let pIdx = 0; pIdx < prefixLen; pIdx++) {
            if (ttsWords[wIdx + pIdx].word === nextPrefix[pIdx]) {
              matches++;
            }
          }
          if (matches >= Math.ceil(prefixLen * 0.75)) {
            boundaryWordIdx = wIdx;
            break;
          }
        }
      }

      // Strategy 2: Look for suffix match of current chapter's last words in ttsWords
      if (boundaryWordIdx === -1) {
        const suffixLen = Math.min(4, targetWords.length);
        const targetSuffix = targetWords.slice(targetWords.length - suffixLen);

        const minSearchIdx = currentWordIdx + Math.max(1, targetWords.length - 15);
        const maxSearchIdx = Math.min(ttsWords.length, currentWordIdx + targetWords.length + 35);

        for (let wIdx = minSearchIdx; wIdx < maxSearchIdx; wIdx++) {
          let matches = 0;
          for (let sIdx = 0; sIdx < suffixLen; sIdx++) {
            if (wIdx - (suffixLen - 1) + sIdx >= currentWordIdx && wIdx - (suffixLen - 1) + sIdx < ttsWords.length) {
              if (ttsWords[wIdx - (suffixLen - 1) + sIdx].word === targetSuffix[sIdx]) {
                matches++;
              }
            }
          }
          if (matches >= Math.ceil(suffixLen * 0.75)) {
            boundaryWordIdx = wIdx + 1;
          }
        }
      }

      if (boundaryWordIdx !== -1 && boundaryWordIdx > currentWordIdx) {
        currentWordIdx = boundaryWordIdx;
        const sliceEnd = ttsWords[boundaryWordIdx].start;
        const ttsChunk = fullTtsScript.slice(ttsCharCursor, sliceEnd).trim();
        ttsCharCursor = sliceEnd;
        return {
          ...chapter,
          tts_script_lines: ttsChunk || originalText,
        };
      }

      // Fallback: word count
      let matchedCount = 0;
      let endCharPos = ttsCharCursor;

      while (currentWordIdx < ttsWords.length && matchedCount < targetWords.length) {
        endCharPos = ttsWords[currentWordIdx].end;
        currentWordIdx++;
        matchedCount++;
      }

      let sliceEnd = endCharPos;
      if (currentWordIdx < ttsWords.length) {
        sliceEnd = ttsWords[currentWordIdx].start;
      } else {
        sliceEnd = fullTtsScript.length;
      }

      const ttsChunk = fullTtsScript.slice(ttsCharCursor, sliceEnd).trim();
      ttsCharCursor = sliceEnd;

      return {
        ...chapter,
        tts_script_lines: ttsChunk || originalText,
      };
    });
  }

  /**
   * Generates a descriptive image prompt based on the spoken text.
   */
  async generateImagePrompt(text: string): Promise<string> {
    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      return `${text} [Image Prompt]`;
    }

    try {
      const response = await fetch(`${this.apiUrl}/v1/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.modelName,
          messages: [
            {
              role: "system",
              content: `You are an expert image prompt engineer specializing in visual assets for high-production YouTube videos and thumbnails. Write a detailed, vivid, cinematic image generation prompt describing a visual scene related to the given spoken text. Ensure the scene is framed for a 16:9 widescreen landscape view with clear subject placement, dynamic cinematic lighting, depth of field, rich textures, vibrant color grading, and eye-catching visual composition suitable for AI image generators. Output ONLY the image generation prompt text. Do not include extra commentary, explanation, speaker tags, quotes, or code block formatting.`,
            },
            {
              role: "user",
              content: text,
            },
          ],
          temperature: 0.7,
        }),
      });

      if (!response.ok) {
        throw new Error(`LLM generateImagePrompt API error: ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        choices: Array<{ message: { content: string } }>;
      };

      const content = data.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error("Invalid response structure from Lemonade LLM API");
      }

      return content.trim();
    } catch (error) {
      console.error("[LlmClient generateImagePrompt error]:", error);
      throw error;
    }
  }

  /**
   * Generates video chapter prompts (as an array of JSON objects) for a script based on persona video prompt guidelines.
   */
  async generateVideoChapters(script: string, videoPromptGuidelines: string): Promise<VideoChapter[]> {
    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      return [
        {
          chapter: 1,
          target_duration: "~14s",
          script_lines_covered: script,
          character_lock: "Mock character lock prose",
          style_anchor: "Mock style anchor",
          environment_lock: "Mock environment lock",
          beats: [
            {
              timestamp: "00:00–00:05",
              category: "DAILY",
              tag: "SCROLLING",
              visual_description: "Mock visual beat description",
              sfx: "[keyboard tap]",
              ambient: "[room tone]",
              music: "[warm lo-fi]"
            }
          ],
          negative_prompt: "photorealistic, 3D render",
          handoff: {
            pattern_name: "pose_match",
            match_frame: "character in standing pose",
            transition: "Cross-dissolve 0.5s in editor"
          }
        }
      ];
    }

    try {
      const response = await fetch(`${this.apiUrl}/v1/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.modelName,
          messages: [
            {
              role: "system",
              content: `You are an expert video animator and prompt engineer. Your job is to take pre-split script chapters with defined durations and generate chapter video animation prompts strictly matching the guidelines and schema provided. Return ONLY a valid JSON array of chapter objects. Do not include markdown formatting or commentary.`,
            },
            {
              role: "user",
              content: `Pre-Split Script Chapters:\n${script}\n\nGuidelines and JSON Schema:\n${videoPromptGuidelines}`,
            },
          ],
          temperature: 0.5,
        }),
      });

      if (!response.ok) {
        throw new Error(`LLM generateVideoChapters API error: ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        choices: Array<{ message: { content: string } }>;
      };

      const rawContent = data.choices?.[0]?.message?.content;
      if (!rawContent) {
        throw new Error("Invalid response structure from Lemonade LLM API");
      }

      const cleanedContent = rawContent
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();

      const parsed = JSON.parse(cleanedContent) as VideoChapter[];
      if (!Array.isArray(parsed)) {
        throw new Error("LLM generateVideoChapters response is not a JSON array");
      }

      return parsed;
    } catch (error) {
      console.error("[LlmClient generateVideoChapters error]:", error);
      throw error;
    }
  }
}

export interface ScriptChapter {
  chapter: number;
  text: string;
  [key: string]: unknown;
}

export interface VideoChapter {
  chapter: number;
  target_duration?: string;
  script_lines_covered: string;
  character_lock?: string;
  style_anchor?: string;
  environment_lock?: string;
  beats?: Array<{
    timestamp?: string;
    category?: string;
    tag?: string;
    visual_description?: string;
    sfx?: string;
    ambient?: string;
    music?: string;
    [key: string]: unknown;
  }>;
  negative_prompt?: string;
  handoff?: {
    pattern_name?: string;
    match_frame?: string;
    transition?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export const llmClient = new LlmClient();
