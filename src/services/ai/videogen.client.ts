import fs from "fs";
import path from "path";
import { config } from "../../config/env";

export class VideoGenClient {
  private apiUrl: string;
  private defaultWorkflowPath: string;

  constructor() {
    this.apiUrl = config.COMFYUI_API_URL;
    this.defaultWorkflowPath = path.resolve(
      process.cwd(),
      "comfyui-minimax-h3",
      "workflows",
      "fin-api-in-ti-minimax_h3_i2v-gguf.json"
    );
  }

  /**
   * Resolves a reference image path or reference string to an existing file on local disk.
   */
  resolveReferencePath(refPath?: string | null): string | null {
    if (!refPath || typeof refPath !== "string") return null;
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
    return null;
  }

  /**
   * Uploads a local reference image to ComfyUI's /upload/image API endpoint.
   */
  async uploadImageToComfyUI(imagePath: string): Promise<string> {
    const fileBuffer = await fs.promises.readFile(imagePath);
    const filename = path.basename(imagePath);
    const ext = path.extname(imagePath).toLowerCase();
    const mimeType = ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : "image/png";

    const blob = new Blob([fileBuffer], { type: mimeType });
    const formData = new FormData();
    formData.append("image", blob, filename);
    formData.append("overwrite", "true");

    const uploadUrl = `${this.apiUrl.replace(/\/+$/, "")}/upload/image`;
    console.log(`[VideoGenClient]: Uploading reference image ${filename} to ${uploadUrl}`);

    const response = await fetch(uploadUrl, {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`ComfyUI upload/image error: ${response.status} ${response.statusText}`);
    }

    const data = (await response.json()) as { name?: string };
    if (!data.name) {
      throw new Error("ComfyUI image upload response missing image name");
    }

    return data.name;
  }

  /**
   * Generates a video from text prompt and reference image using ComfyUI API.
   * Saves the result to outputPath.
   */
  async generateVideo(
    prompt: string,
    referenceImage: string | null | undefined,
    outputPath: string,
    workflowPath?: string
  ): Promise<void> {
    // Ensure output directory exists
    await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });

    if (process.env.MOCK_AI === "true" || config.NODE_ENV === "test") {
      // Write mock video header (dummy MP4 container bytes for testing)
      const mockMp4 = Buffer.from([
        0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, // ftyp
        0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x02, 0x00,
        0x69, 0x73, 0x6f, 0x6d, 0x69, 0x73, 0x6f, 0x32,
        0x00, 0x00, 0x00, 0x08, 0x66, 0x72, 0x65, 0x65, // free
        0x00, 0x00, 0x00, 0x10, 0x6d, 0x64, 0x61, 0x74  // mdat
      ]);
      await fs.promises.writeFile(outputPath, mockMp4);
      return;
    }

    try {
      const targetWorkflow = workflowPath || this.defaultWorkflowPath;
      if (!fs.existsSync(targetWorkflow)) {
        throw new Error(`ComfyUI workflow JSON template not found at: ${targetWorkflow}`);
      }

      const workflowRaw = await fs.promises.readFile(targetWorkflow, "utf-8");
      const workflow = JSON.parse(workflowRaw);

      // Upload reference image if present
      let uploadedImageName = "ref_4.png";
      const validRefPath = this.resolveReferencePath(referenceImage);
      if (validRefPath) {
        uploadedImageName = await this.uploadImageToComfyUI(validRefPath);
      } else if (referenceImage && typeof referenceImage === "string") {
        uploadedImageName = path.basename(referenceImage);
      }

      // Inject variables into workflow JSON nodes
      // Node 133: MiniMaxH3ImageToVideo (prompt)
      if (workflow["133"] && workflow["133"].inputs) {
        workflow["133"].inputs.prompt = prompt;
      }
      // Node 114: LoadImage (First Frame)
      if (workflow["114"] && workflow["114"].inputs) {
        workflow["114"].inputs.image = uploadedImageName;
      }
      // Node 141: LoadImage (Last Frame if present in workflow)
      if (workflow["141"] && workflow["141"].inputs) {
        workflow["141"].inputs.image = uploadedImageName;
      }
      // Node 131: RandomNoise (seed)
      if (workflow["131"] && workflow["131"].inputs) {
        workflow["131"].inputs.noise_seed = Math.floor(Math.random() * 1e15);
      }

      const clientId = `videogen_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const promptUrl = `${this.apiUrl.replace(/\/+$/, "")}/prompt`;

      console.log(`[VideoGenClient]: Dispatching workflow execution to ${promptUrl}`);

      const response = await fetch(promptUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: workflow, client_id: clientId }),
      });

      if (!response.ok) {
        throw new Error(`ComfyUI POST /prompt error: ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as { prompt_id?: string };
      const promptId = data.prompt_id;
      if (!promptId) {
        throw new Error("ComfyUI prompt endpoint returned no prompt_id");
      }

      console.log(`[VideoGenClient]: Workflow queued with prompt_id ${promptId}. Polling for completion...`);

      // Poll /history/{prompt_id} until workflow is completed
      const historyUrl = `${this.apiUrl.replace(/\/+$/, "")}/history/${promptId}`;
      let completed = false;
      let outputVideoItem: { filename: string; subfolder?: string; type?: string } | null = null;
      let attempts = 0;
      const maxAttempts = 300; // 300 attempts * 3 seconds = 15 minutes timeout

      while (!completed && attempts < maxAttempts) {
        attempts++;
        await new Promise((resolve) => setTimeout(resolve, 3000));

        try {
          const histRes = await fetch(historyUrl);
          if (!histRes.ok) continue;

          const histData = (await histRes.json()) as Record<
            string,
            {
              status?: { completed?: boolean; status_str?: string };
              outputs?: Record<
                string,
                {
                  gifs?: Array<{ filename: string; subfolder?: string; type?: string }>;
                  videos?: Array<{ filename: string; subfolder?: string; type?: string }>;
                  images?: Array<{ filename: string; subfolder?: string; type?: string }>;
                }
              >;
            }
          >;

          const resultObj = histData[promptId];
          if (resultObj) {
            const statusObj = resultObj.status;
            if (statusObj && (statusObj.completed || statusObj.status_str === "success")) {
              completed = true;
              // Extract output video from outputs
              const outputs = resultObj.outputs || {};
              for (const nodeId of Object.keys(outputs)) {
                const nodeOutput = outputs[nodeId];
                const list = nodeOutput.videos || nodeOutput.gifs || nodeOutput.images;
                if (list && list.length > 0) {
                  outputVideoItem = list[0];
                  break;
                }
              }
            }
          }
        } catch (pollErr) {
          console.warn(`[VideoGenClient]: Polling history warning (Attempt ${attempts}):`, pollErr);
        }
      }

      if (!completed || !outputVideoItem) {
        throw new Error(`ComfyUI video generation timed out or returned no output video for prompt_id ${promptId}`);
      }

      // Download generated video from /view endpoint
      const viewUrl = new URL(`${this.apiUrl.replace(/\/+$/, "")}/view`);
      viewUrl.searchParams.set("filename", outputVideoItem.filename);
      if (outputVideoItem.subfolder) viewUrl.searchParams.set("subfolder", outputVideoItem.subfolder);
      if (outputVideoItem.type) viewUrl.searchParams.set("type", outputVideoItem.type);

      console.log(`[VideoGenClient]: Downloading output video from ${viewUrl.toString()}`);
      const videoRes = await fetch(viewUrl.toString());

      if (!videoRes.ok) {
        throw new Error(`Failed to download output video from ComfyUI: ${videoRes.status} ${videoRes.statusText}`);
      }

      const arrayBuffer = await videoRes.arrayBuffer();
      await fs.promises.writeFile(outputPath, Buffer.from(arrayBuffer));
      console.log(`[VideoGenClient]: Successfully saved generated video to ${outputPath}`);
    } catch (error) {
      console.error("[VideoGenClient generateVideo error]:", error);
      throw error;
    }
  }
}

export const videoGenClient = new VideoGenClient();
