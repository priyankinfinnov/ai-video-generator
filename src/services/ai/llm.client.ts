import { config } from "../../config/env";

export class LlmClient {
  private apiUrl: string;
  private apiKey: string;
  private modelName: string;

  constructor() {
    this.apiUrl = config.LEMONADE_API_URL;
    this.apiKey = config.LEMONADE_API_KEY;
    this.modelName = process.env.LLM_MODEL || "lemonade-llm";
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
              content: `You are an expert TTS prompt engineer optimizing text for S2 Pro Text-To-Speech generation.
S2 Pro supports fine-grained inline control via natural language [tag] syntax to create emotional, realistic, human-like speech.

Rewrite the provided text by adding appropriate [tag] syntax instructions inline and refining punctuation:
- Embed natural inline emotional and delivery control tags like [pause], [short pause], [emphasis], [laughing], [chuckle], [sigh], [whisper], [excited], [low voice], [surprised], [delight], [volume up], [volume down], [clearing throat], [angry], [sad], [inhale], [exhale], etc., at natural positions in the text.
- Match tags dynamically to the emotional context of the text. Do NOT start output segments with a fixed tone header (e.g. do NOT prefix text with generic tags like [professional broadcast tone]).
- Keep tags minimal, conversational, and context-appropriate. Avoid over-tagging or repetitive tone declarations at the beginning of phrases.
- Adjust punctuation (; : , . ! ? — …) to optimize speech flow and natural intonation.
- Preserve all original spoken words without omitting core content.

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
              content: `You are an expert image prompt engineer. Write a detailed, vivid, high-quality visual image generation prompt describing a visual scene related to the given spoken text. Focus on visual composition, lighting, style, mood, and descriptive details suitable for an image generator. Output ONLY the image generation prompt text. Do not include extra commentary, explanation, speaker tags, quotes, or code block formatting.`,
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
}

export const llmClient = new LlmClient();
