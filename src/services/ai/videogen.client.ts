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
      "h3-singularity-SLA-API.json"
    );
  }

  /**
   * Resolves a character sheet path or array of character sheet paths (e.g. persona.characterSheetPath)
   * to an existing file on local disk.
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
   * Uploads a local reference audio to ComfyUI's /upload/image API endpoint.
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

    const uploadUrl = `${this.apiUrl.replace(/\/+$/, "")}/upload/image`;
    console.log(`[VideoGenClient]: Uploading reference audio ${filename} to ${uploadUrl}`);

    const response = await fetch(uploadUrl, {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`ComfyUI upload audio error: ${response.status} ${response.statusText}`);
    }

    const data = (await response.json()) as { name?: string };
    if (!data.name) {
      throw new Error("ComfyUI audio upload response missing audio name");
    }

    return data.name;
  }

  /**
   * Generates a video from text prompt, reference image, and optional reference audio using ComfyUI API.
   * Saves the result to outputPath.
   */
  async generateVideo(
    prompt: string,
    referenceImage: string | string[] | null | undefined,
    outputPath: string,
    workflowPath?: string,
    duration?: number,
    referenceAudio?: string | null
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
      } else if (referenceImage) {
        const firstRef = Array.isArray(referenceImage) ? referenceImage[0] : referenceImage;
        if (firstRef && typeof firstRef === "string") {
          uploadedImageName = path.basename(firstRef);
        }
      }

      // Upload reference audio if present
      let uploadedAudioName: string | null = null;
      const validAudioPath = this.resolveAudioPath(referenceAudio);
      if (validAudioPath) {
        uploadedAudioName = await this.uploadAudioToComfyUI(validAudioPath);
      } else if (referenceAudio) {
        uploadedAudioName = path.basename(referenceAudio);
      }

      // Scan loaded workflow JSON to update prompt, seed, optional image/audio parameters, and duration
      const noiseSeed = Math.floor(Math.random() * 1e15);
      this.updateWorkflowNodes(workflow, prompt, noiseSeed, uploadedImageName, duration, uploadedAudioName);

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
                  video?: { filename: string; subfolder?: string; type?: string } | Array<{ filename: string; subfolder?: string; type?: string }>;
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
                const nodeOutput = outputs[nodeId] as Record<string, Array<{ filename: string; subfolder?: string; type?: string }> | { filename: string }>;
                const rawList =
                  nodeOutput.h3_video ||
                  nodeOutput.videos ||
                  (nodeOutput.video ? (Array.isArray(nodeOutput.video) ? nodeOutput.video : [nodeOutput.video]) : null) ||
                  nodeOutput.gifs ||
                  nodeOutput.images;
                if (rawList && Array.isArray(rawList) && rawList.length > 0) {
                  outputVideoItem = rawList[0];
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

  /**
   * Scans loaded workflow JSON to update prompt, seed, reference image, reference audio, and duration parameters.
   */
  updateWorkflowNodes(
    workflow: Record<string, { class_type?: string; _meta?: { title?: string }; inputs?: Record<string, unknown> }>,
    prompt: string,
    noiseSeed: number,
    uploadedImageName: string,
    duration?: number,
    uploadedAudioName?: string | null
  ): void {
    for (const nodeId of Object.keys(workflow)) {
      const node = workflow[nodeId];
      if (!node || !node.inputs) continue;

      // Direct Primitive String / Prompt node (Node "138" PrimitiveStringMultiline in h3-singularity-SLA-API)
      if (
        node.class_type === "PrimitiveStringMultiline" ||
        node.class_type === "PrimitiveString" ||
        (typeof node.inputs.value === "string" && node._meta?.title?.toLowerCase().includes("prompt"))
      ) {
        node.inputs.value = prompt;
      }

      // Prompt parameter on MiniMaxH3 node (Node "129" in T2V, Node "133" in I2V, Node "131" in Turbo, Node "142" in Ref2VA, Node "136" in SLA-API)
      if (
        node.class_type === "MiniMaxH3ImageToVideo" ||
        node.class_type === "MiniMaxH3TextToVideo" ||
        node.class_type === "MiniMaxH3ReferenceToVideo"
      ) {
        if (Array.isArray(node.inputs.prompt)) {
          const [linkedNodeId] = node.inputs.prompt as [string, number];
          if (workflow[linkedNodeId]?.inputs) {
            if ("value" in workflow[linkedNodeId].inputs) {
              workflow[linkedNodeId].inputs.value = prompt;
            } else if ("text" in workflow[linkedNodeId].inputs) {
              workflow[linkedNodeId].inputs.text = prompt;
            }
          }
        } else {
          node.inputs.prompt = prompt;
        }
      } else if (typeof node.inputs.prompt === "string") {
        node.inputs.prompt = prompt;
      }

      // Noise seed parameter on RandomNoise node (Node "129" in SLA-API & Turbo, Node "127" in T2V, Node "131" in I2V)
      if (node.class_type === "RandomNoise" || typeof node.inputs.noise_seed === "number") {
        node.inputs.noise_seed = noiseSeed;
      }

      // Reference image parameter on LoadImage node (Node "137" in SLA-API, Node "114" / "141" in I2V, Node "139" in Turbo)
      if (node.class_type === "LoadImage" && typeof node.inputs.image === "string" && uploadedImageName) {
        node.inputs.image = uploadedImageName;
      }

      // Duration parameter on PrimitiveFloat node (Node "132" in SLA-API, Node "134" / "133" in MiniMax H3 workflows)
      // Note: Only target PrimitiveFloat or nodes explicitly titled duration to avoid overwriting PrimitiveInt step counts (e.g. Nodes 143/144)
      if (
        (node.class_type === "PrimitiveFloat" ||
          (typeof node.inputs.value === "number" && node._meta?.title?.toLowerCase().includes("duration"))) &&
        duration !== undefined &&
        duration !== null
      ) {
        node.inputs.value = Number(duration);
      }

      // Support for MiniMaxH3MasterExtender clips_json configuration
      if (node.class_type === "MiniMaxH3MasterExtender") {
        try {
          const rawClips = typeof node.inputs.clips_json === "string" ? node.inputs.clips_json : "[]";
          const clips = JSON.parse(rawClips);
          if (Array.isArray(clips) && clips.length > 0) {
            clips[0].prompt = prompt;
            if (duration !== undefined && duration !== null) {
              clips[0].duration = Number(duration);
            }
            clips[0].seed = noiseSeed;
            clips[0].validated = false;
            node.inputs.clips_json = JSON.stringify(clips);
          }
        } catch (clipErr) {
          console.warn("[VideoGenClient]: Could not update clips_json on MiniMaxH3MasterExtender:", clipErr);
        }
      }
    }

    // Handle reference audio
    const refVideoNode = Object.values(workflow).find((n) => n?.class_type === "MiniMaxH3ReferenceToVideo");

    if (uploadedAudioName) {
      let existingLoadAudioId = Object.keys(workflow).find((id) => workflow[id]?.class_type === "LoadAudio");
      const existingNode = existingLoadAudioId ? workflow[existingLoadAudioId] : undefined;
      if (existingLoadAudioId && existingNode) {
        if (!existingNode.inputs) {
          existingNode.inputs = {};
        }
        existingNode.inputs.audio = uploadedAudioName;
      } else {
        const maxId = Math.max(...Object.keys(workflow).map(Number).filter((n) => !isNaN(n)), 0);
        existingLoadAudioId = String(maxId + 1);
        workflow[existingLoadAudioId] = {
          inputs: { audio: uploadedAudioName },
          class_type: "LoadAudio",
          _meta: { title: "Load Audio" },
        };
      }

      if (refVideoNode && refVideoNode.inputs) {
        refVideoNode.inputs["ref_audios.ref_audio_0"] = [existingLoadAudioId, 0];
      }
    } else {
      // If reference audio is NOT provided, remove ref_audios.ref_audio_0 and LoadAudio node if present
      if (refVideoNode && refVideoNode.inputs && refVideoNode.inputs["ref_audios.ref_audio_0"]) {
        delete refVideoNode.inputs["ref_audios.ref_audio_0"];
      }
      for (const nodeId of Object.keys(workflow)) {
        if (workflow[nodeId]?.class_type === "LoadAudio") {
          delete workflow[nodeId];
        }
      }
    }
  }
}

export const videoGenClient = new VideoGenClient();
