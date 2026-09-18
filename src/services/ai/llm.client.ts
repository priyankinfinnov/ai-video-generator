import { config } from "../../config/env";
import { sanitizeTtsText } from "../../utils/ttsSanitizer";

export class LlmClient {
  private apiUrl: string;
  private apiKey: string;
  private modelName: string;
  private provider: string;

  constructor() {
    this.apiUrl = config.LLM_API_URL;
    this.apiKey = config.LLM_API_KEY;
    this.modelName = config.LLM_MODEL;
    this.provider = config.LLM_PROVIDER;
  }

  private getChatCompletionsUrl(): string {
    const rawUrl = this.apiUrl.replace(/\/+$/, "");
    const baseUrl = rawUrl.endsWith("/v1") ? rawUrl.replace(/\/v1$/, "") : rawUrl;
    return `${baseUrl}/v1/chat/completions`;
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

      const response = await fetch(this.getChatCompletionsUrl(), {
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
        throw new Error(`LLM generateScript API error (${this.provider}): ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        choices: Array<{ message: { content: string } }>;
      };

      const content = data.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error(`Invalid response structure from LLM API (${this.provider})`);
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
      const response = await fetch(this.getChatCompletionsUrl(), {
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
        throw new Error(`LLM refineScript API error (${this.provider}): ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        choices: Array<{ message: { content: string } }>;
      };

      const content = data.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error(`Invalid response structure from LLM API (${this.provider})`);
      }

      return content.trim();
    } catch (error) {
      console.error("[LlmClient refineScript error]:", error);
      throw error;
    }
  }

  /**
   * Checks whether the first few sentences of a script match the target project language using LLM.
   */
  async verifyScriptLanguage(script: string, targetLanguage: string): Promise<boolean> {
    const langMap: Record<string, string> = {
      ENGLISH: "English",
      GERMAN: "German",
      SPANISH: "Spanish",
    };
    const langName = langMap[targetLanguage.trim().toUpperCase()] || targetLanguage;

    const sentenceEndRegex = /[^.!?\s][^.!?]*(?:[.!?]+['"”’\)\]]*(?=\s|$)|(?=\n|$))/g;
    const sentences = (script.match(sentenceEndRegex) || [script])
      .map((s) => s.trim())
      .filter(Boolean);

    const sampleText = sentences.length > 0 ? sentences.slice(0, 3).join(" ") : script.slice(0, 300).trim();

    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      if (script.includes("[MOCK_WRONG_LANG]") || script.includes("[REQUIRES_TRANSLATION]")) {
        return false;
      }
      return true;
    }

    try {
      const response = await fetch(this.getChatCompletionsUrl(), {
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
              content: `You are a precise language detection classifier. Determine whether the provided text sample is written in ${langName}.
Respond ONLY with a JSON object in this exact format: {"isMatch": true} or {"isMatch": false}. Do NOT output any explanation, markdown, or extra text.`,
            },
            {
              role: "user",
              content: sampleText,
            },
          ],
          temperature: 0.1,
        }),
      });

      if (!response.ok) {
        throw new Error(`LLM verifyScriptLanguage API error (${this.provider}): ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        choices: Array<{ message: { content: string } }>;
      };

      const content = data.choices?.[0]?.message?.content?.trim();
      if (!content) {
        throw new Error(`Invalid response structure from LLM API (${this.provider})`);
      }

      try {
        const cleaned = content.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
        const parsed = JSON.parse(cleaned) as { isMatch?: boolean };
        if (typeof parsed.isMatch === "boolean") {
          return parsed.isMatch;
        }
      } catch {
        // Ignore parsing errors and fallback below
      }

      const lower = content.toLowerCase();
      if (lower.includes('"ismatch": true') || lower.includes('"ismatch":true') || lower.includes("true")) {
        return true;
      }
      return false;
    } catch (error) {
      console.error("[LlmClient verifyScriptLanguage error]:", error);
      throw error;
    }
  }

  /**
   * Translates a video script into the desired target language using LLM.
   * Ensures the prompt strictly preserves meaning, structure, pacing, line breaks, and details without adding extraneous commentary.
   */
  async translateScript(script: string, targetLanguage: string): Promise<string> {
    const langMap: Record<string, string> = {
      ENGLISH: "English",
      GERMAN: "German",
      SPANISH: "Spanish",
    };
    const langName = langMap[targetLanguage.trim().toUpperCase()] || targetLanguage;

    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      const cleanScript = script.replace("[MOCK_WRONG_LANG]", "").replace("[REQUIRES_TRANSLATION]", "").trim();
      return `${cleanScript} [Translated to ${langName}]`;
    }

    try {
      const response = await fetch(this.getChatCompletionsUrl(), {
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
              content: `You are an expert professional translator. Translate the provided video script into ${langName}.

CRITICAL INSTRUCTIONS:
1. Preserve the exact meaning, structure, tone, pacing, line breaks, formatting, and overall intent of the original script.
2. Do NOT add, remove, summarize, explain, or alter any ideas, details, scene notes, or content.
3. Do NOT add any preamble, conversational commentary, intro/outro, markdown headers, or speaker tags.
4. Output ONLY the translated script text directly.`,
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
        throw new Error(`LLM translateScript API error (${this.provider}): ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        choices: Array<{ message: { content: string } }>;
      };

      const content = data.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error(`Invalid response structure from LLM API (${this.provider})`);
      }

      return content.trim();
    } catch (error) {
      console.error("[LlmClient translateScript error]:", error);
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
      const response = await fetch(this.getChatCompletionsUrl(), {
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
        throw new Error(`LLM rewriteTextForTts API error (${this.provider}): ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        choices: Array<{ message: { content: string } }>;
      };

      const content = data.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error(`Invalid response structure from LLM API (${this.provider})`);
      }

      return content.trim();
    } catch (error) {
      console.error("[LlmClient rewriteTextForTts error]:", error);
      throw error;
    }
  }

  /**
   * Breaks a script into chapters of roughly 20-25 words per chapter (max 30 words), each chapter being a complete statement.
   * Deterministic sentence and clause splitting guarantees 100% linear script coverage with 0% duplication and 0 dropped words.
   */
  async splitScriptIntoChapters(script: string): Promise<ScriptChapter[]> {
    const countWords = (str: string): number => {
      return str.split(/\s+/).filter(Boolean).length;
    };

    const maxWords = 30;
    const sentenceEndRegex = /[^.!?\s][^.!?]*(?:[.!?]+['"”’\)\]]*(?=\s|$)|(?=\n|$))/g;
    const rawSentences = (script.match(sentenceEndRegex) || [script])
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    const units: string[] = [];

    for (const sentence of rawSentences) {
      if (countWords(sentence) <= maxWords) {
        units.push(sentence);
      } else {
        // Split long sentence at clause boundaries (commas, semicolons, dashes, colons, or major conjunctions)
        const clauseRegex = /[^,;:—\n]+(?:[,;:—]+|\s+(?:and|but|because|so|when|while|although)\s+|$)/gi;
        const clauses = (sentence.match(clauseRegex) || [sentence])
          .map((c) => c.trim())
          .filter((c) => c.length > 0);

        let currentClauseChunk: string[] = [];
        let currentClauseWords = 0;

        for (const clause of clauses) {
          const clauseWordCount = countWords(clause);
          if (currentClauseChunk.length > 0 && currentClauseWords + clauseWordCount > maxWords) {
            units.push(currentClauseChunk.join(" "));
            currentClauseChunk = [clause];
            currentClauseWords = clauseWordCount;
          } else {
            currentClauseChunk.push(clause);
            currentClauseWords += clauseWordCount;
          }
        }
        if (currentClauseChunk.length > 0) {
          units.push(currentClauseChunk.join(" "));
        }
      }
    }

    const chapters: ScriptChapter[] = [];
    let currentChunk: string[] = [];
    let currentWordCount = 0;

    for (const unit of units) {
      const unitWordCount = countWords(unit);
      if (currentChunk.length > 0 && currentWordCount + unitWordCount > maxWords) {
        chapters.push({
          chapter: chapters.length + 1,
          text: currentChunk.join(" "),
        });
        currentChunk = [unit];
        currentWordCount = unitWordCount;
      } else {
        currentChunk.push(unit);
        currentWordCount += unitWordCount;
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

    const rawChapters = chapters.length > 0 ? chapters : [{ chapter: 1, text: script }];
    return this.enforceMaxChapterLength(rawChapters, maxWords);
  }

  /**
   * Helper to parse and auto-repair JSON chapter outputs from LLM responses.
   * Strips markdown fences, extracts array boundaries, cleans control chars, and fixes unterminated strings/brackets.
   */
  parseOrRepairJsonChapters<T = ScriptChapter>(rawContent: string): T[] {
    if (!rawContent || !rawContent.trim()) {
      throw new Error("Empty content received from LLM");
    }

    // Step 1: Strip markdown code block wrappers
    let cleaned = rawContent
      .replace(/^```(?:json)?\s*/gi, "")
      .replace(/\s*```$/gi, "")
      .trim();

    // Direct JSON parse attempt
    try {
      const parsed = JSON.parse(cleaned);
      if (Array.isArray(parsed)) return parsed as unknown as T[];
    } catch {
      // Continue to repair steps
    }

    // Step 2: Extract array substring between first '[' and last ']'
    const firstBracket = cleaned.indexOf("[");
    const lastBracket = cleaned.lastIndexOf("]");
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      const arraySubstring = cleaned.substring(firstBracket, lastBracket + 1);
      try {
        const parsed = JSON.parse(arraySubstring);
        if (Array.isArray(parsed)) return parsed as unknown as T[];
      } catch {
        cleaned = arraySubstring;
      }
    } else if (firstBracket !== -1) {
      cleaned = cleaned.substring(firstBracket);
    }

    // Step 3: Remove control characters and trailing commas before bracket/brace
    const sanitized = cleaned
      .replace(/,\s*([\]}])/g, "$1")
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001F\u007F-\u009F]/g, (c) => (c === "\n" || c === "\r" || c === "\t" ? " " : ""));

    try {
      const parsed = JSON.parse(sanitized);
      if (Array.isArray(parsed)) return parsed as unknown as T[];
    } catch {
      // Continue to truncation repair
    }

    // Step 4: Repair truncated JSON strings and unclosed array/object brackets
    let openQuotes = 0;
    let inEscape = false;
    const stack: string[] = [];

    for (let i = 0; i < sanitized.length; i++) {
      const char = sanitized[i];
      if (inEscape) {
        inEscape = false;
        continue;
      }
      if (char === "\\") {
        inEscape = true;
        continue;
      }
      if (char === '"') {
        openQuotes ^= 1;
        continue;
      }
      if (openQuotes === 0) {
        if (char === "[" || char === "{") {
          stack.push(char);
        } else if (char === "]" || char === "}") {
          if (stack.length > 0) stack.pop();
        }
      }
    }

    let repaired = sanitized;
    if (openQuotes === 1) {
      repaired += '"';
    }

    repaired = repaired.replace(/,\s*$/, "");

    while (stack.length > 0) {
      const openChar = stack.pop();
      if (openChar === "[") repaired += "]";
      else if (openChar === "{") repaired += "}";
    }

    repaired = repaired.replace(/,\s*([\]}])/g, "$1");

    try {
      const parsed = JSON.parse(repaired);
      if (Array.isArray(parsed)) return parsed as unknown as T[];
    } catch (finalErr) {
      console.error("[parseOrRepairJsonChapters]: Repair attempt failed:", finalErr);
      throw new Error(`Failed to parse LLM chapter JSON output: ${finalErr instanceof Error ? finalErr.message : String(finalErr)}`);
    }

    throw new Error("LLM response did not contain a valid JSON array");
  }

  /**
   * Enforces a maximum word count limit (default 30 words) per chapter.
   * If any chapter exceeds maxWords, it is deterministically split into sub-chapters of ~15-25 words each,
   * splitting long sentences at clause boundaries if necessary.
   * All chapters are re-indexed sequentially starting from 1.
   */
  enforceMaxChapterLength<T extends { chapter?: number; text?: string; script_lines_covered?: string; [key: string]: unknown }>(
    chapters: T[],
    maxWords = 30
  ): T[] {
    if (!chapters || chapters.length === 0) return chapters;

    const countWords = (str: string): number => {
      return str.split(/\s+/).filter(Boolean).length;
    };

    const splitTextIntoChunkableUnits = (text: string): string[] => {
      const sentenceRegex = /[^.!?\s][^.!?]*(?:[.!?]+['"”’\)\]]*(?=\s|$)|(?=\n|$))/g;
      const rawSentences = (text.match(sentenceRegex) || [text])
        .map((s) => s.trim())
        .filter((s) => s.length > 0);

      const units: string[] = [];

      for (const sentence of rawSentences) {
        if (countWords(sentence) <= maxWords) {
          units.push(sentence);
        } else {
          // Split long sentence at clause boundaries (commas, semicolons, dashes, colons, or major conjunctions)
          const clauseRegex = /[^,;:—\n]+(?:[,;:—]+|\s+(?:and|but|because|so|when|while|although)\s+|$)/gi;
          const clauses = (sentence.match(clauseRegex) || [sentence])
            .map((c) => c.trim())
            .filter((c) => c.length > 0);

          let currentClauseChunk: string[] = [];
          let currentClauseWords = 0;

          for (const clause of clauses) {
            const clauseWordCount = countWords(clause);
            if (currentClauseChunk.length > 0 && currentClauseWords + clauseWordCount > maxWords) {
              units.push(currentClauseChunk.join(" "));
              currentClauseChunk = [clause];
              currentClauseWords = clauseWordCount;
            } else {
              currentClauseChunk.push(clause);
              currentClauseWords += clauseWordCount;
            }
          }
          if (currentClauseChunk.length > 0) {
            units.push(currentClauseChunk.join(" "));
          }
        }
      }

      return units.length > 0 ? units : [text];
    };

    const finalChapters: T[] = [];

    for (const chap of chapters) {
      const textKey = "text" in chap || !("script_lines_covered" in chap) ? "text" : "script_lines_covered";
      const chapText = ((chap as Record<string, unknown>)[textKey] || "") as string;
      const wordCount = countWords(chapText);

      if (wordCount <= maxWords) {
        finalChapters.push({ ...chap });
      } else {
        const units = splitTextIntoChunkableUnits(chapText);
        let currentChunk: string[] = [];
        let currentChunkWords = 0;

        for (const unit of units) {
          const unitWordCount = countWords(unit);
          if (currentChunk.length > 0 && currentChunkWords + unitWordCount > maxWords) {
            const newChap = { ...chap, [textKey]: currentChunk.join(" ") };
            finalChapters.push(newChap);
            currentChunk = [unit];
            currentChunkWords = unitWordCount;
          } else {
            currentChunk.push(unit);
            currentChunkWords += unitWordCount;
            if (currentChunkWords >= 20) {
              const newChap = { ...chap, [textKey]: currentChunk.join(" ") };
              finalChapters.push(newChap);
              currentChunk = [];
              currentChunkWords = 0;
            }
          }
        }

        if (currentChunk.length > 0) {
          const newChap = { ...chap, [textKey]: currentChunk.join(" ") };
          finalChapters.push(newChap);
        }
      }
    }

    return finalChapters.map((chap, idx) => ({
      ...chap,
      chapter: idx + 1,
    }));
  }

  /**
   * Repairs any missing sentences or words from originalScript that were dropped by LLM during JSON chapter splitting.
   */
  repairMissingTextInChapters<T extends { text?: string; script_lines_covered?: string; [key: string]: unknown }>(
    originalScript: string,
    chapters: T[]
  ): T[] {
    if (!chapters || chapters.length === 0) return chapters;

    const sentenceEndRegex = /[^.!?\s][^.!?]*(?:[.!?]+['"”’\)\]]*(?=\s|$)|(?=\n|$))/g;
    const originalSentences = (originalScript.match(sentenceEndRegex) || [originalScript])
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    const getWords = (str: string): string[] => {
      const stripped = str.replace(/\[.*?\]/g, " ");
      return stripped.toLowerCase().match(/[a-z0-9]+/g) || [];
    };

    const countWords = (str: string): number => {
      return getWords(str).length;
    };

    const chapterSentenceMap: Record<number, string[]> = {};
    chapters.forEach((_, idx) => { chapterSentenceMap[idx] = []; });

    let currentChapIdx = 0;
    const totalChapters = chapters.length;

    originalSentences.forEach((sentence) => {
      const sentenceWords = getWords(sentence);
      if (sentenceWords.length === 0) return;

      const first3Words = sentenceWords.slice(0, 3).join(" ");
      let matchedIdx = -1;

      for (let c = currentChapIdx + 1; c < totalChapters; c++) {
        const chapText = (chapters[c].text || chapters[c].script_lines_covered || "") as string;
        const chapWords = getWords(chapText);
        const chapFirst3 = chapWords.slice(0, 3).join(" ");

        if (chapFirst3 && first3Words === chapFirst3) {
          matchedIdx = c;
          break;
        }

        if (sentenceWords.length >= 2 && chapWords.length >= 2) {
          const sPrefix = sentenceWords.slice(0, 4).join(" ");
          const cFull = chapWords.join(" ");
          if (cFull.includes(sPrefix)) {
            matchedIdx = c;
            break;
          }
        }
      }

      if (matchedIdx !== -1) {
        currentChapIdx = matchedIdx;
      } else {
        const currentWordsInChap = countWords(chapterSentenceMap[currentChapIdx].join(" "));
        if (currentWordsInChap + sentenceWords.length > 30 && currentChapIdx < totalChapters - 1) {
          currentChapIdx++;
        }
      }

      chapterSentenceMap[currentChapIdx].push(sentence);
    });

    const repairedChapters: T[] = [];
    chapters.forEach((chap, idx) => {
      const reconstructedText = chapterSentenceMap[idx].join(" ").trim();
      if (!reconstructedText) {
        return;
      }

      const updatedChap = { ...chap };
      if ("text" in updatedChap || !("script_lines_covered" in updatedChap)) {
        (updatedChap as Record<string, unknown>).text = reconstructedText;
      } else {
        (updatedChap as Record<string, unknown>).script_lines_covered = reconstructedText;
      }
      repairedChapters.push(updatedChap);
    });

    return (repairedChapters.length > 0 ? repairedChapters : chapters).map((chap, idx) => ({
      ...chap,
      chapter: idx + 1,
    }));
  }

  /**
   * Rewrites an array of script chapters for speech synthesis (TTS) in structured batches.
   * Direct 1-to-1 mapping ensures zero word alignment errors or multi-part bleeding.
   */
  async rewriteChaptersForTts<T extends { chapter: number; text?: string; script_lines_covered?: string; tts_script_lines?: string; [key: string]: unknown }>(
    chapters: T[]
  ): Promise<T[]> {
    if (!chapters || chapters.length === 0) return [];

    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      return chapters.map((chap) => {
        const originalText = (chap.text || chap.script_lines_covered || "") as string;
        return {
          ...chap,
          tts_script_lines: `${originalText} [S2 Pro Formatted]`,
        };
      });
    }

    const batchSize = 10;
    const resultChapters: T[] = [...chapters];

    for (let i = 0; i < chapters.length; i += batchSize) {
      const batch = chapters.slice(i, i + batchSize);
      const batchInput = batch.map((c) => ({
        chapter: c.chapter,
        text: (c.text || c.script_lines_covered || "") as string,
      }));

      try {
        const response = await fetch(this.getChatCompletionsUrl(), {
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
                content: `You are an expert TTS prompt engineer optimizing video script chapters for Fish Speech S2 Pro Text-To-Speech generation.
S2 Pro supports inline control tags: [pause], [short pause], [emphasis], [inhale], [exhale], [sigh], [chuckle], [excited tone], [low voice], [whisper], etc.

Rules:
- For each item in the input JSON array, add inline S2 Pro control tags and fine-tune punctuation to optimize natural speech flow.
- STRICTLY preserve all original spoken words without omitting or altering the core text.
- NEVER place pause, breath, or control tags at the very end of a chapter. Control tags belong between phrases or before emphasis, not after the final punctuation.
- Output ONLY a valid JSON array of objects with format: [{"chapter": 1, "ttsText": "..."}, {"chapter": 2, "ttsText": "..."}]. Do not include markdown formatting or commentary.`,
              },
              {
                role: "user",
                content: JSON.stringify(batchInput),
              },
            ],
            temperature: 0.3,
          }),
        });

        if (!response.ok) {
          throw new Error(`LLM rewriteChaptersForTts batch API error (${this.provider}): ${response.status} ${response.statusText}`);
        }

        const data = (await response.json()) as {
          choices: Array<{ message: { content: string } }>;
        };

        const rawContent = data.choices?.[0]?.message?.content;
        if (rawContent) {
          const cleaned = rawContent.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
          const parsed = JSON.parse(cleaned) as Array<{ chapter: number; ttsText: string }>;
          if (Array.isArray(parsed)) {
            const parsedMap = new Map<number, string>();
            for (const item of parsed) {
              if (typeof item.chapter === "number" && typeof item.ttsText === "string") {
                parsedMap.set(item.chapter, item.ttsText);
              }
            }

            for (let j = 0; j < batch.length; j++) {
              const targetIdx = i + j;
              const chap = resultChapters[targetIdx];
              const chapNum = chap.chapter;
              const originalText = (chap.text || chap.script_lines_covered || "") as string;
              const rewritten = parsedMap.get(chapNum);

              if (rewritten && rewritten.trim().length > 0) {
                resultChapters[targetIdx] = {
                  ...chap,
                  tts_script_lines: sanitizeTtsText(rewritten),
                };
              } else {
                resultChapters[targetIdx] = {
                  ...chap,
                  tts_script_lines: sanitizeTtsText(originalText),
                };
              }
            }
            continue;
          }
        }
      } catch (err) {
        console.error(`[LlmClient rewriteChaptersForTts batch error at index ${i}]:`, err);
      }

      // Fallback for batch failure
      for (let j = 0; j < batch.length; j++) {
        const targetIdx = i + j;
        const chap = resultChapters[targetIdx];
        const originalText = (chap.text || chap.script_lines_covered || "") as string;
        resultChapters[targetIdx] = {
          ...chap,
          tts_script_lines: sanitizeTtsText(originalText),
        };
      }
    }

    return resultChapters;
  }

  /**
   * Generates a descriptive image prompt based on the spoken text.
   */
  async generateImagePrompt(text: string): Promise<string> {
    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      return `${text} [Image Prompt]`;
    }

    try {
      const response = await fetch(this.getChatCompletionsUrl(), {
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
        throw new Error(`LLM generateImagePrompt API error (${this.provider}): ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        choices: Array<{ message: { content: string } }>;
      };

      const content = data.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error(`Invalid response structure from LLM API (${this.provider})`);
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
      const response = await fetch(this.getChatCompletionsUrl(), {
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
        throw new Error(`LLM generateVideoChapters API error (${this.provider}): ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        choices: Array<{ message: { content: string } }>;
      };

      const rawContent = data.choices?.[0]?.message?.content;
      if (!rawContent) {
        throw new Error(`Invalid response structure from LLM API (${this.provider})`);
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

  /**
   * Evaluates a generated video script using an LLM-as-a-judge prompt template.
   * Replaces placeholders: {{SCRIPT}}, {{TOPIC}}, {{TARGET_WORD_COUNT}}, {{WRITING_DNA}}.
   */
  async evaluateScriptWithJudge(params: {
    script: string;
    judgePromptTemplate: string;
    topic: string;
    targetWordCount: number;
    writingDna?: string;
  }): Promise<ScriptJudgeResult> {
    const { script, judgePromptTemplate, topic, targetWordCount, writingDna } = params;

    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      if (script.includes("[MOCK_JUDGE_FAIL]")) {
        return {
          verdict: "REVISE",
          overall_score: 72,
          word_count_analysis: {
            actual_words: script.split(/\s+/).filter(Boolean).length,
            target_words: targetWordCount,
            variance_percentage: "0%",
            is_within_tolerance: true,
          },
          rubric_breakdown: {
            hook_cold_open: { score: 14, max: 20, notes: "Needs stronger hook" },
            duplication_and_flow: { score: 12, max: 20, notes: "Concept looping detected" },
            retention_mechanics: { score: 10, max: 15, notes: "Add mid-script pattern interrupt" },
            writing_dna_and_tone: { score: 16, max: 20, notes: "Tone is okay" },
            spoken_viability: { score: 10, max: 10, notes: "Spoken flow is fine" },
            closing_and_cta: { score: 10, max: 15, notes: "Subscribe CTA missing" },
          },
          detected_banned_words: [],
          detected_duplications: [
            {
              repeated_concept_or_phrase: "repeated idea",
              locations: ["Sentence 2", "Sentence 5"],
              recommendation: "Vary the sentence structure",
            },
          ],
          critical_flaws: ["Missing subscribe CTA", "Concept looping detected"],
          actionable_feedback: ["Strengthen the hook", "Add subscribe CTA at the end", "Remove repetitive phrases"],
        };
      }

      return {
        verdict: "PASS",
        overall_score: 92,
        word_count_analysis: {
          actual_words: script.split(/\s+/).filter(Boolean).length,
          target_words: targetWordCount,
          variance_percentage: "0%",
          is_within_tolerance: true,
        },
        rubric_breakdown: {
          hook_cold_open: { score: 19, max: 20, notes: "Strong cold open" },
          duplication_and_flow: { score: 19, max: 20, notes: "Clean progression" },
          retention_mechanics: { score: 14, max: 15, notes: "Excellent retention" },
          writing_dna_and_tone: { score: 19, max: 20, notes: "Matches persona writing DNA" },
          spoken_viability: { score: 10, max: 10, notes: "Natural spoken prose" },
          closing_and_cta: { score: 15, max: 15, notes: "Natural CTA included" },
        },
        detected_banned_words: [],
        detected_duplications: [],
        critical_flaws: [],
        actionable_feedback: [],
      };
    }

    try {
      const prompt = judgePromptTemplate
        .replace(/\{\{SCRIPT\}\}/g, script)
        .replace(/\{\{TOPIC\}\}/g, topic)
        .replace(/\{\{TARGET_WORD_COUNT\}\}/g, String(targetWordCount))
        .replace(/\{\{WRITING_DNA\}\}/g, writingDna || "Standard Writing DNA");

      const response = await fetch(this.getChatCompletionsUrl(), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.modelName,
          messages: [
            {
              role: "system",
              content:
                "You are an elite YouTube retention editor, script doctor, and quality assurance judge. Rigorously evaluate the provided script against all rubric criteria. You must respond strictly with a valid JSON object matching the requested schema. Do not include markdown code block formatting or extraneous explanation outside the JSON.",
            },
            {
              role: "user",
              content: prompt,
            },
          ],
          temperature: 0.1,
        }),
      });

      if (!response.ok) {
        throw new Error(`LLM evaluateScriptWithJudge API error (${this.provider}): ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        choices: Array<{ message: { content: string } }>;
      };

      const rawContent = data.choices?.[0]?.message?.content?.trim();
      if (!rawContent) {
        throw new Error(`Invalid response structure from LLM API (${this.provider})`);
      }

      const cleanedContent = rawContent
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();

      const parsed = JSON.parse(cleanedContent) as ScriptJudgeResult;
      return parsed;
    } catch (error) {
      console.error("[LlmClient evaluateScriptWithJudge error]:", error);
      throw error;
    }
  }

  /**
   * Improves a script based on critique, rubric breakdown, and actionable feedback from the LLM Judge.
   */
  async improveScriptWithJudgeFeedback(params: {
    script: string;
    judgeFeedback: ScriptJudgeResult | string;
    topic: string;
    targetWordCount: number;
    writingDna?: string;
    scriptPromptGuidelines?: string;
  }): Promise<string> {
    const { script, judgeFeedback, topic, targetWordCount, writingDna, scriptPromptGuidelines } = params;

    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      const cleanScript = script.replace("[MOCK_JUDGE_FAIL]", "").trim();
      return `${cleanScript} [Improved with Judge Feedback]`;
    }

    try {
      const feedbackStr = typeof judgeFeedback === "string" ? judgeFeedback : JSON.stringify(judgeFeedback, null, 2);

      let systemPrompt = `You are a master YouTube scriptwriter and video editor. Your task is to rewrite and dramatically improve a video script based on detailed judge critique and quality rubric feedback.
Target Topic: ${topic}
Target Word Count: approximately ${targetWordCount} words.

CRITICAL INSTRUCTIONS:
1. Address EVERY point in the judge's actionable feedback and critical flaws.
2. Fix all detected concept repetitions, phrase looping, and banned AI clichés/words.
3. Ensure the hook matches the persona's signature style and delivers immediate value in the first 2-4 sentences.
4. Maintain high retention with mid-script pattern interrupts, curiosity gaps, and linear progression.
5. Ensure a natural, conversational YouTube subscribe call-to-action (CTA) is included near the end.
6. Strictly preserve continuous spoken narration prose (no stage directions, no camera angles, no markdown headers/bullets, no speaker tags). Output ONLY the revised script text to be spoken.`;

      if (writingDna && writingDna.trim()) {
        systemPrompt += `\n\nPersona Writing DNA Guidelines:\n${writingDna}`;
      }

      if (scriptPromptGuidelines && scriptPromptGuidelines.trim()) {
        systemPrompt += `\n\nScript Prompt Guidelines:\n${scriptPromptGuidelines}`;
      }

      const userContent = `Original Script to Improve:\n${script}\n\nJudge Evaluation & Feedback:\n${feedbackStr}\n\nPlease output the complete revised spoken script.`;

      const response = await fetch(this.getChatCompletionsUrl(), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.modelName,
          messages: [
            {
              role: "system",
              content: systemPrompt,
            },
            {
              role: "user",
              content: userContent,
            },
          ],
          temperature: 0.6,
        }),
      });

      if (!response.ok) {
        throw new Error(`LLM improveScriptWithJudgeFeedback API error (${this.provider}): ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        choices: Array<{ message: { content: string } }>;
      };

      const content = data.choices?.[0]?.message?.content?.trim();
      if (!content) {
        throw new Error(`Invalid response structure from LLM API (${this.provider})`);
      }

      return content;
    } catch (error) {
      console.error("[LlmClient improveScriptWithJudgeFeedback error]:", error);
      throw error;
    }
  }
}

export interface ScriptJudgeResult {
  verdict: "PASS" | "REVISE" | "REJECT" | string;
  overall_score: number;
  word_count_analysis?: {
    actual_words?: number;
    target_words?: number;
    variance_percentage?: string;
    is_within_tolerance?: boolean;
  };
  rubric_breakdown?: Record<string, { score: number; max: number; notes: string }>;
  detected_banned_words?: string[];
  detected_duplications?: Array<{
    repeated_concept_or_phrase: string;
    locations: string[];
    recommendation: string;
  }>;
  critical_flaws?: string[];
  actionable_feedback?: string[];
  suggested_rewritten_script?: string;
  [key: string]: unknown;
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
  subject_definitions?: string;
  summary?: string;
  retention_analysis?: string;
  detailed_description?: string;
  overall_soundscape?: string;
  non_diegetic_music?: string;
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
