import fs from "fs";
import path from "path";
import { config } from "../../config/env";

export class TtsClient {
  private apiUrl: string;
  private apiKey: string;
  private modelName: string;

  constructor() {
    this.apiUrl = config.LEMONADE_API_URL;
    this.apiKey = config.LEMONADE_API_KEY;
    this.modelName = process.env.TTS_MODEL || "lemonade-tts";
  }

  /**
   * Generates audio from text and saves it to outputPath.
   */
  async generateAudio(text: string, outputPath: string): Promise<void> {
    // Ensure parent directory exists
    await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });

    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      // Write mock audio (dummy bytes)
      const dummyHeader = Buffer.from([
        0x52, 0x49, 0x46, 0x46, // "RIFF"
        0x24, 0x08, 0x00, 0x00, // file size - 8
        0x57, 0x41, 0x56, 0x45, // "WAVE"
        0x66, 0x6d, 0x74, 0x20, // "fmt "
        0x10, 0x00, 0x00, 0x00, // chunk size
        0x01, 0x00, 0x01, 0x00, // audio format, channels
        0x44, 0xac, 0x00, 0x00, // sample rate (44100)
        0x88, 0x58, 0x01, 0x00, // byte rate
        0x02, 0x00, 0x10, 0x00, // block align, bits per sample
        0x64, 0x61, 0x74, 0x61, // "data"
        0x00, 0x08, 0x00, 0x00  // subchunk size
      ]);
      await fs.promises.writeFile(outputPath, dummyHeader);
      return;
    }

    try {
      const response = await fetch(`${this.apiUrl}/v1/audio/speech`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.modelName,
          input: text,
          voice: "alloy",
        }),
      });

      if (!response.ok) {
        throw new Error(`TTS API error: ${response.status} ${response.statusText}`);
      }

      const arrayBuffer = await response.arrayBuffer();
      await fs.promises.writeFile(outputPath, Buffer.from(arrayBuffer));
    } catch (error) {
      console.error("[TtsClient generateAudio error]:", error);
      throw error;
    }
  }
}

export const ttsClient = new TtsClient();
