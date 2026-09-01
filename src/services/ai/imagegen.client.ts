import fs from "fs";
import path from "path";
import { config } from "../../config/env";

export class ImageGenClient {
  private apiUrl: string;
  private apiKey: string;
  private modelName: string;
  private imageSize: string;
  private aspectRatio: string;
  private quality: string;

  constructor() {
    this.apiUrl = config.LEMONADE_API_URL;
    this.apiKey = config.LEMONADE_API_KEY;
    this.modelName = config.IMAGEGEN_MODEL;
    this.imageSize = config.IMAGEGEN_SIZE;
    this.aspectRatio = config.IMAGEGEN_ASPECT_RATIO;
    this.quality = config.IMAGEGEN_QUALITY;
  }

  /**
   * Resolves a character sheet path string or array to an existing file path on local disk.
   */
  private resolveReferencePath(refInput?: string | string[] | null): string | null {
    if (!refInput) return null;
    const refList: string[] = Array.isArray(refInput) ? refInput : [refInput];
    for (const refPath of refList) {
      if (!refPath || typeof refPath !== "string") continue;
      if (path.isAbsolute(refPath) && fs.existsSync(refPath)) {
        return refPath;
      }
      const fromCwd = path.resolve(process.cwd(), refPath);
      if (fs.existsSync(fromCwd)) {
        return fromCwd;
      }
      const fromStorage = path.resolve(process.cwd(), "storage", refPath);
      if (fs.existsSync(fromStorage)) {
        return fromStorage;
      }
    }
    return null;
  }

  /**
   * Generates an image and saves it to outputPath.
   * Leverages character sheet reference to maintain visual style consistency via Image-to-Image editing when available.
   */
  async generateImage(prompt: string, characterSheetPath: string | string[] | null | undefined, outputPath: string): Promise<void> {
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
      const validRefPath = this.resolveReferencePath(characterSheetPath);
      let response: Response;

      if (validRefPath) {
        // Image-to-Image editing via /v1/images/edits multipart/form-data
        const editEndpoint = `${this.apiUrl}/v1/images/edits`;
        console.log(`[ImageGenClient]: Dispatching HTTP POST (Image-to-Image edit) to ${editEndpoint} using ref image: ${path.basename(validRefPath)}`);

        const fileBuffer = await fs.promises.readFile(validRefPath);
        const ext = path.extname(validRefPath).toLowerCase();
        const mimeType = ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : "image/png";
        const blob = new Blob([fileBuffer], { type: mimeType });

        const formData = new FormData();
        formData.append("image", blob, path.basename(validRefPath));
        formData.append("prompt", prompt);
        formData.append("model", this.modelName);
        formData.append("size", this.imageSize);
        formData.append("aspect_ratio", this.aspectRatio);

        response = await fetch(editEndpoint, {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${this.apiKey}`,
          },
          body: formData,
        });
      } else {
        // Fallback to text-to-image generation via /v1/images/generations
        const genEndpoint = `${this.apiUrl}/v1/images/generations`;
        let enhancedPrompt = prompt;
        const refList = characterSheetPath ? (Array.isArray(characterSheetPath) ? characterSheetPath : [characterSheetPath]) : [];
        if (refList.length > 0) {
          const refStr = refList.map(img => path.basename(img)).join(", ");
          enhancedPrompt = `${prompt} (16:9 widescreen YouTube video aesthetic, maintaining exact character and style consistency with reference assets: ${refStr})`;
        }

        console.log(`[ImageGenClient]: Dispatching HTTP POST (Text-to-Image) to ${genEndpoint} (model: ${this.modelName}, size: ${this.imageSize})`);

        const [widthStr, heightStr] = this.imageSize.split("x");
        const width = parseInt(widthStr || "1024", 10);
        const height = parseInt(heightStr || "576", 10);

        response = await fetch(genEndpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${this.apiKey}`,
          },
          body: JSON.stringify({
            model: this.modelName,
            prompt: enhancedPrompt,
            n: 1,
            size: this.imageSize,
            aspect_ratio: this.aspectRatio,
            width: isNaN(width) ? 1024 : width,
            height: isNaN(height) ? 576 : height,
            quality: this.quality,
            response_format: "url",
            reference_images: refList,
          }),
        });
      }

      if (!response.ok) {
        throw new Error(`ImageGen API error: ${response.status} ${response.statusText}`);
      }

      console.log(`[ImageGenClient]: Received successful HTTP ${response.status} response from ImageGen server`);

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
