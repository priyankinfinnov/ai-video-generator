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
  async generateScript(prompt: string, topics: string[]): Promise<string> {
    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      return `[Mock Generated Script] Topic: ${prompt}. Targeting Niche: ${topics.join(", ")}. This is a draft script that outlines the ideas and structure for the video content.`;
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
              content: `You are an expert video content creator. Generate a compelling, high-engaging, verbal video script based on the user's topics: ${topics.join(", ")}. Write only the script text. Avoid any scene directions, speaker tags (e.g. "[Speaker 1]"), or brackets. Output only the words to be spoken.`,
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
}

export const llmClient = new LlmClient();
