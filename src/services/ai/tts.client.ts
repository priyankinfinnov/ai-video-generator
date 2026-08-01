import fs from "fs";
import path from "path";
import { config } from "../../config/env";

export class TtsClient {
  private apiUrl: string;
  private apiKey: string;
  private modelName: string;

  constructor() {
    this.apiUrl = config.TTS_API_URL || config.LEMONADE_API_URL;
    this.apiKey = config.LEMONADE_API_KEY;
    this.modelName = process.env.TTS_MODEL || "s2-pro";
  }

  /**
   * Generates audio from text and saves it to outputPath using optional reference audio for voice cloning.
   */
  async generateAudio(
    text: string,
    outputPath: string,
    referenceAudioPath?: string,
    referenceText?: string
  ): Promise<void> {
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
      // Read reference audio for voice cloning if available
      const refPath = referenceAudioPath || config.REFERENCE_AUDIO_PATH;
      let references: Array<{ audio: string; text: string }> = [];

      if (refPath && fs.existsSync(refPath)) {
        try {
          const audioBuffer = await fs.promises.readFile(refPath);
          references = [
            {
              audio: audioBuffer.toString("base64"),
              text: referenceText || "",
            },
          ];
        } catch (readErr) {
          console.warn(`[TtsClient] Warning: Failed to read reference audio file at ${refPath}:`, readErr);
        }
      }

      // Primary: Try Fish Speech native API endpoint (/v1/tts)
      const ttsEndpoint = `${this.apiUrl}/v1/tts`;
      console.log(`[TtsClient]: Dispatching HTTP POST to ${ttsEndpoint} (text length: ${text.length} chars, references: ${references.length})`);
      
      let response = await fetch(ttsEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          text: text,
          format: "mp3",
          chunk_length: 200,
          normalize: true,
          references: references,
          reference_id: null,
        }),
      });

      // Fallback: OpenAI-compatible endpoint (/v1/audio/speech) if /v1/tts returns 404
      if (response.status === 404) {
        const fallbackEndpoint = `${this.apiUrl}/v1/audio/speech`;
        console.log(`[TtsClient]: Native /v1/tts returned 404. Trying fallback endpoint: ${fallbackEndpoint}`);
        response = await fetch(fallbackEndpoint, {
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
      }

      if (!response.ok) {
        throw new Error(`TTS API error: ${response.status} ${response.statusText}`);
      }

      const arrayBuffer = await response.arrayBuffer();
      console.log(`[TtsClient]: Received successful HTTP ${response.status} response from TTS server (${arrayBuffer.byteLength} bytes audio)`);
      await fs.promises.writeFile(outputPath, Buffer.from(arrayBuffer));
    } catch (error) {
      console.error("[TtsClient generateAudio error]:", error);
      throw error;
    }
  }
}

export const ttsClient = new TtsClient();
