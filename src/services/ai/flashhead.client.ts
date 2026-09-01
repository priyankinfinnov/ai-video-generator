import fs from "fs";
import path from "path";
import { config } from "../../config/env";

export class FlashHeadClient {
  private getApiUrl(): string {
    return config.COMFYUI_FLASHHEAD_API_URL;
  }

  private getDefaultWorkflowPath(): string {
    return path.resolve(
      process.cwd(),
      "comfyui-flashhead",
      "workflows",
      "flashhead_pro_workflow_api.json"
    );
  }

  /**
   * Resolves a reference image path or array of reference image paths to an existing file on local disk.
   */
  resolveReferencePath(refInput?: string | string[] | null): string | null {
    if (!refInput) return null;
    const pathsToCheck: string[] = Array.isArray(refInput) ? refInput : [refInput];

    for (const refPath of pathsToCheck) {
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
   * Resolves a reference audio path to an existing file on local disk.
   */
  resolveAudioPath(audioInput?: string | null): string | null {
    if (!audioInput || typeof audioInput !== "string") return null;
    if (path.isAbsolute(audioInput) && fs.existsSync(audioInput)) {
      return audioInput;
    }
    const fromCwd = path.resolve(process.cwd(), audioInput);
    if (fs.existsSync(fromCwd)) {
      return fromCwd;
    }
    const fromStorage = path.resolve(process.cwd(), "storage", audioInput);
    if (fs.existsSync(fromStorage)) {
      return fromStorage;
    }
    return null;
  }

  /**
   * Uploads a local image file to ComfyUI FlashHead's /upload/image API endpoint.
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

    const uploadUrl = `${this.getApiUrl().replace(/\/+$/, "")}/upload/image`;
    console.log(`[FlashHeadClient]: Uploading reference image ${filename} to ${uploadUrl}`);

    const response = await fetch(uploadUrl, {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`ComfyUI FlashHead upload/image error: ${response.status} ${response.statusText}`);
    }

    const data = (await response.json()) as { name?: string };
    if (!data.name) {
      throw new Error("ComfyUI FlashHead image upload response missing image name");
    }

    return data.name;
  }

  /**
   * Uploads a local audio file to ComfyUI FlashHead's /upload/image API endpoint.
   */
  async uploadAudioToComfyUI(audioPath: string): Promise<string> {
    const fileBuffer = await fs.promises.readFile(audioPath);
    const filename = path.basename(audioPath);
    const ext = path.extname(audioPath).toLowerCase();
    const mimeType = ext === ".wav" ? "audio/wav" : "audio/mpeg";

    const blob = new Blob([fileBuffer], { type: mimeType });
    const formData = new FormData();
    formData.append("image", blob, filename);
    formData.append("overwrite", "true");

    const uploadUrl = `${this.getApiUrl().replace(/\/+$/, "")}/upload/image`;
    console.log(`[FlashHeadClient]: Uploading reference audio ${filename} to ${uploadUrl}`);

    const response = await fetch(uploadUrl, {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`ComfyUI FlashHead upload audio error: ${response.status} ${response.statusText}`);
    }

    const data = (await response.json()) as { name?: string };
    if (!data.name) {
      throw new Error("ComfyUI FlashHead audio upload response missing audio name");
    }

    return data.name;
  }

  /**
   * Generates a talking head video using SoulX FlashHead ComfyUI workflow.
   * Saves the output video to outputPath.
   */
  async generateVideo(
    referenceImage: string | string[] | null | undefined,
    referenceAudio: string | null | undefined,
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
      const targetWorkflow = workflowPath || this.getDefaultWorkflowPath();
      if (!fs.existsSync(targetWorkflow)) {
        throw new Error(`ComfyUI FlashHead workflow JSON template not found at: ${targetWorkflow}`);
      }

      const workflowRaw = await fs.promises.readFile(targetWorkflow, "utf-8");
      const workflow = JSON.parse(workflowRaw);

      // Upload reference image if present
      let uploadedImageName = "ref_1.png";
      const validRefPath = this.resolveReferencePath(referenceImage);
      if (validRefPath) {
        uploadedImageName = await this.uploadImageToComfyUI(validRefPath);
      } else if (referenceImage) {
        const firstRef = Array.isArray(referenceImage) ? referenceImage[0] : referenceImage;
        if (firstRef && typeof firstRef === "string") {
          uploadedImageName = path.basename(firstRef);
        }
      }

      // Upload reference audio if present
      let uploadedAudioName = "aud_001.mp3";
      const validAudioPath = this.resolveAudioPath(referenceAudio);
      if (validAudioPath) {
        uploadedAudioName = await this.uploadAudioToComfyUI(validAudioPath);
      } else if (referenceAudio) {
        uploadedAudioName = path.basename(referenceAudio);
      }

      // Update workflow JSON nodes
      const noiseSeed = Math.floor(Math.random() * 1e15);
      this.updateWorkflowNodes(workflow, uploadedImageName, uploadedAudioName, noiseSeed);

      const clientId = `flashhead_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const promptUrl = `${this.getApiUrl().replace(/\/+$/, "")}/prompt`;

      console.log(`[FlashHeadClient]: Dispatching workflow execution to ${promptUrl}`);

      const response = await fetch(promptUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: workflow, client_id: clientId }),
      });

      if (!response.ok) {
        throw new Error(`ComfyUI FlashHead POST /prompt error: ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as { prompt_id?: string };
      const promptId = data.prompt_id;
      if (!promptId) {
        throw new Error("ComfyUI FlashHead prompt endpoint returned no prompt_id");
      }

      console.log(`[FlashHeadClient]: Workflow queued with prompt_id ${promptId}. Polling for completion...`);

      // Poll /history/{prompt_id} until workflow is completed
      const historyUrl = `${this.getApiUrl().replace(/\/+$/, "")}/history/${promptId}`;
      let completed = false;
      let outputVideoItem: { filename: string; subfolder?: string; type?: string } | null = null;
      let attempts = 0;
      const maxAttempts = 300; // 15 minutes timeout
      const promptStartTime = Date.now();

      while (!completed && attempts < maxAttempts) {
        attempts++;
        await new Promise((resolve) => setTimeout(resolve, 3000));

        try {
          const histRes = await fetch(historyUrl);
          if (!histRes.ok) continue;

          const histData = (await histRes.json()) as Record<
            string,
            {
              status?: { completed?: boolean; status_str?: string; messages?: unknown[] };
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
            if (statusObj && statusObj.status_str === "error") {
              throw new Error(`ComfyUI FlashHead execution failed: ${JSON.stringify(statusObj.messages || [])}`);
            }
            if (statusObj && (statusObj.completed || statusObj.status_str === "success")) {
              completed = true;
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
        } catch (pollErr: unknown) {
          if (pollErr instanceof Error && pollErr.message.includes("ComfyUI FlashHead execution failed")) {
            throw pollErr;
          }
          console.warn(`[FlashHeadClient]: Polling history warning (Attempt ${attempts}):`, pollErr);
        }
      }

      if (!completed) {
        throw new Error(`ComfyUI FlashHead generation timed out for prompt_id ${promptId}`);
      }

      if (outputVideoItem) {
        // Download generated video from /view endpoint
        const viewUrl = new URL(`${this.getApiUrl().replace(/\/+$/, "")}/view`);
        viewUrl.searchParams.set("filename", outputVideoItem.filename);
        if (outputVideoItem.subfolder) viewUrl.searchParams.set("subfolder", outputVideoItem.subfolder);
        if (outputVideoItem.type) viewUrl.searchParams.set("type", outputVideoItem.type);

        console.log(`[FlashHeadClient]: Downloading output video from ${viewUrl.toString()}`);
        const videoRes = await fetch(viewUrl.toString());

        if (!videoRes.ok) {
          throw new Error(`Failed to download output video from ComfyUI FlashHead: ${videoRes.status} ${videoRes.statusText}`);
        }

        const arrayBuffer = await videoRes.arrayBuffer();
        await fs.promises.writeFile(outputPath, Buffer.from(arrayBuffer));
        console.log(`[FlashHeadClient]: Successfully saved generated talking head video to ${outputPath}`);
      } else {
        // Fallback: search host output directory (E:\Comfy_Data\output)
        const hostOutputDir = process.env.COMFY_OUTPUT_DIR || path.resolve("E:/Comfy_Data/output");
        if (fs.existsSync(hostOutputDir)) {
          const files = await fs.promises.readdir(hostOutputDir);
          const mp4Files = files
            .filter((f) => f.startsWith("flashtalk_video") && f.endsWith(".mp4") && !f.startsWith("flashtalk_temp"))
            .map((f) => {
              const fullPath = path.join(hostOutputDir, f);
              const stat = fs.statSync(fullPath);
              return { file: f, path: fullPath, mtime: stat.mtimeMs };
            })
            .sort((a, b) => b.mtime - a.mtime);

          if (mp4Files.length > 0 && mp4Files[0].mtime >= promptStartTime - 10000) {
            console.log(`[FlashHeadClient]: Found generated video file in host output dir: ${mp4Files[0].path}`);
            await fs.promises.copyFile(mp4Files[0].path, outputPath);
            console.log(`[FlashHeadClient]: Successfully copied generated talking head video to ${outputPath}`);
            return;
          }
        }
        throw new Error(`ComfyUI FlashHead generation succeeded for prompt_id ${promptId} but output video file was not found`);
      }
    } catch (error) {
      console.error("[FlashHeadClient generateVideo error]:", error);
      throw error;
    }
  }

  /**
   * Scans loaded FlashHead workflow JSON to update LoadImage, LoadAudio, and Sampler seed nodes.
   */
  updateWorkflowNodes(
    workflow: Record<string, { class_type?: string; _meta?: { title?: string }; inputs?: Record<string, unknown> }>,
    uploadedImageName: string,
    uploadedAudioName: string,
    seed: number
  ): void {
    for (const nodeId of Object.keys(workflow)) {
      const node = workflow[nodeId];
      if (!node || !node.inputs) continue;

      if (node.class_type === "LoadImage" && typeof node.inputs.image === "string") {
        node.inputs.image = uploadedImageName;
      }
      if (node.class_type === "LoadAudio" && typeof node.inputs.audio === "string") {
        node.inputs.audio = uploadedAudioName;
      }
      if (node.class_type === "RunningHub SoulX-FlashHead Sampler" && typeof node.inputs.seed === "number") {
        node.inputs.seed = seed;
      }
    }
  }
}

export const flashHeadClient = new FlashHeadClient();
