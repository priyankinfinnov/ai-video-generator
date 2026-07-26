import fs from "fs";
import path from "path";
import { config } from "../../config/env";

export class ImageGenClient {
  private apiUrl: string;
  private apiKey: string;
  private modelName: string;

  constructor() {
    this.apiUrl = config.LEMONADE_API_URL;
    this.apiKey = config.LEMONADE_API_KEY;
    this.modelName = process.env.IMAGEGEN_MODEL || "lemonade-image";
  }

  /**
   * Generates an image and saves it to outputPath.
   * Leverages reference images to maintain visual style consistency.
   */
  async generateImage(prompt: string, referenceImages: string[], outputPath: string): Promise<void> {
    // Ensure parent directory exists
    await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });

    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      // Write mock image (dummy 1x1 transparent PNG bytes)
      const mockPng = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
        0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
        0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
        0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0xda, 0x63, 0x60, 0x18, 0x61, 0x00,
        0x00, 0x02, 0x07, 0x01, 0x02, 0x95, 0x22, 0xe5, 0x2f, 0x00, 0x00, 0x00,
        0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82
      ]);
      await fs.promises.writeFile(outputPath, mockPng);
      return;
    }

    try {
      // Build prompt that incorporates references to guide consistency
      let enhancedPrompt = prompt;
      if (referenceImages && referenceImages.length > 0) {
        const refList = referenceImages.map(img => path.basename(img)).join(", ");
        enhancedPrompt = `${prompt} (maintaining exact character and style consistency with reference assets: ${refList})`;
      }

      const response = await fetch(`${this.apiUrl}/v1/images/generations`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.modelName,
          prompt: enhancedPrompt,
          n: 1,
          size: "1024x1024",
          response_format: "url", // default to url, fallback supported below
          reference_images: referenceImages, // Custom parameter for style reference
        }),
      });

      if (!response.ok) {
        throw new Error(`ImageGen API error: ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as {
        data: Array<{ url?: string; b64_json?: string }>;
      };

      const result = data.data?.[0];
      if (!result) {
        throw new Error("No image data returned from Lemonade ImageGen API");
      }

      if (result.b64_json) {
        // Save base64 image data
        const imageBuffer = Buffer.from(result.b64_json, "base64");
        await fs.promises.writeFile(outputPath, imageBuffer);
      } else if (result.url) {
        // Fetch image from URL and save
        const imageRes = await fetch(result.url);
        if (!imageRes.ok) {
          throw new Error(`Failed to download generated image from URL: ${imageRes.statusText}`);
        }
        const arrayBuffer = await imageRes.arrayBuffer();
        await fs.promises.writeFile(outputPath, Buffer.from(arrayBuffer));
      } else {
        throw new Error("Invalid image result format (neither url nor b64_json present)");
      }
    } catch (error) {
      console.error("[ImageGenClient generateImage error]:", error);
      throw error;
    }
  }
}

export const imageGenClient = new ImageGenClient();
