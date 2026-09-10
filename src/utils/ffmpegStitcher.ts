import { prisma } from "../config/db";
import { config } from "../config/env";
import { PartAssetStatus, AssetType } from "@prisma/client";
import path from "path";
import fs from "fs";
import { exec, spawn } from "child_process";
import { promisify } from "util";
import ffmpegStatic from "ffmpeg-static";

const execAsync = promisify(exec);

/**
 * Configurable concurrency limit for parallel FFmpeg segment rendering.
 * Change this value or set MAX_CONCURRENT_STITCHING_TASKS in env to adjust parallel runs.
 */
export const MAX_CONCURRENT_STITCHING_TASKS = parseInt(process.env.MAX_CONCURRENT_STITCHING_TASKS || "4", 10);

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let currentIndex = 0;

  const worker = async () => {
    while (currentIndex < items.length) {
      const index = currentIndex;
      currentIndex++;
      results[index] = await fn(items[index], index);
    }
  };

  const poolSize = Math.max(1, Math.min(limit, items.length));
  const workers = Array.from({ length: poolSize }, () => worker());
  await Promise.all(workers);
  return results;
}

/**
 * Uses ffmpeg to stitch all audio and video assets of a project into base 480p outputs
 * (`stitched_video_480p.mp4` and `stitched_video_only_480p.mp4`), establishing default
 * copies at `stitched_video.mp4` and `stitched_video_only.mp4` under the project asset directory.
 */
export async function stitchProjectVideo(projectId: number, projectAssetDir: string): Promise<string> {
  const outputPath = path.join(projectAssetDir, "stitched_video_480p.mp4");
  const videoOnlyPath = path.join(projectAssetDir, "stitched_video_only_480p.mp4");
  const audioOnlyPath = path.join(projectAssetDir, "stitched_audio.mp3");
  const defaultVideoPath = path.join(projectAssetDir, "stitched_video.mp4");
  const defaultVideoOnlyPath = path.join(projectAssetDir, "stitched_video_only.mp4");

  // In test/mock mode, create mock stitched output files and return early
  if (process.env.MOCK_AI === "true") {
    if (!fs.existsSync(projectAssetDir)) {
      fs.mkdirSync(projectAssetDir, { recursive: true });
    }
    fs.writeFileSync(outputPath, "MOCK_STITCHED_VIDEO_CONTENT");
    fs.writeFileSync(audioOnlyPath, "MOCK_STITCHED_AUDIO_CONTENT");
    fs.writeFileSync(videoOnlyPath, "MOCK_STITCHED_VIDEO_ONLY_CONTENT");
    fs.writeFileSync(defaultVideoPath, "MOCK_STITCHED_VIDEO_CONTENT");
    fs.writeFileSync(defaultVideoOnlyPath, "MOCK_STITCHED_VIDEO_ONLY_CONTENT");
    console.log(`[VideoStitcher]: Mock mode enabled. Created mock stitched outputs at ${projectAssetDir}`);
    return outputPath;
  }

  const parts = await prisma.videoPart.findMany({
    where: { projectId },
    include: {
      assets: true,
    },
    orderBy: { sequenceNumber: "asc" },
  });

  if (parts.length === 0) {
    throw new Error(`No video parts found for project ${projectId}`);
  }

  if (!fs.existsSync(projectAssetDir)) {
    fs.mkdirSync(projectAssetDir, { recursive: true });
  }

  let ffmpegCmd = config.FFMPEG_PATH || "ffmpeg";
  if (ffmpegStatic && (ffmpegCmd === "ffmpeg" || !fs.existsSync(ffmpegCmd))) {
    ffmpegCmd = ffmpegStatic;
  }
  const tempSegmentFiles: string[] = new Array(parts.length);

  try {
    // Render video part segments concurrently with configurable concurrency limit
    console.log(`[VideoStitcher]: Stitching ${parts.length} segments with concurrency limit of ${MAX_CONCURRENT_STITCHING_TASKS}...`);
    await runWithConcurrency(parts, MAX_CONCURRENT_STITCHING_TASKS, async (part, i) => {
        const audioPath = part.audioPath;

        // Locate completed visual asset (prefer VIDEO / TALKING_HEAD, fallback to IMAGE)
        const visualAsset =
          part.assets.find((a) => a.assetType === AssetType.VIDEO && a.status === PartAssetStatus.COMPLETED && a.path) ||
          part.assets.find((a) => a.assetType === AssetType.TALKING_HEAD && a.status === PartAssetStatus.COMPLETED && a.path) ||
          part.assets.find((a) => a.assetType === AssetType.IMAGE && a.status === PartAssetStatus.COMPLETED && a.path);

        const visualPath = visualAsset?.path;
        const tempSegmentPath = path.join(projectAssetDir, `temp_segment_${part.sequenceNumber}_${Date.now()}_${i}.mp4`);
        tempSegmentFiles[i] = tempSegmentPath;

        const isImage = visualPath
          ? visualPath.endsWith(".png") || visualPath.endsWith(".jpg") || visualPath.endsWith(".jpeg") || visualAsset?.assetType === AssetType.IMAGE
          : false;

        const scaleFilter = `-vf "scale=864:480:force_original_aspect_ratio=decrease,pad=864:480:(ow-iw)/2:(oh-ih)/2,setsar=1"`;
        let cmd: string;
        if (visualPath && fs.existsSync(visualPath) && audioPath && fs.existsSync(audioPath)) {
          if (isImage) {
            cmd = `"${ffmpegCmd}" -y -loop 1 -i "${visualPath}" -i "${audioPath}" -map 0:v:0 -map 1:a:0 ${scaleFilter} -c:v libx264 -preset ultrafast -c:a aac -pix_fmt yuv420p -shortest "${tempSegmentPath}"`;
          } else {
            cmd = `"${ffmpegCmd}" -y -stream_loop -1 -i "${visualPath}" -i "${audioPath}" -map 0:v:0 -map 1:a:0 ${scaleFilter} -c:v libx264 -preset ultrafast -c:a aac -pix_fmt yuv420p -shortest "${tempSegmentPath}"`;
          }
        } else if (visualPath && fs.existsSync(visualPath)) {
          cmd = `"${ffmpegCmd}" -y -i "${visualPath}" -map 0:v:0 ${scaleFilter} -c:v libx264 -preset ultrafast -pix_fmt yuv420p "${tempSegmentPath}"`;
        } else if (audioPath && fs.existsSync(audioPath)) {
          cmd = `"${ffmpegCmd}" -y -f lavfi -i color=c=black:s=864x480:r=24 -i "${audioPath}" -map 0:v:0 -map 1:a:0 -c:v libx264 -preset ultrafast -c:a aac -pix_fmt yuv420p -shortest "${tempSegmentPath}"`;
        } else {
          throw new Error(`Part ${part.id} (seq ${part.sequenceNumber}) has neither valid audio nor visual asset.`);
        }

        console.log(`[VideoStitcher]: Combining segment ${part.sequenceNumber}/${parts.length} (Part ${part.id})...`);
        await execAsync(cmd);
      }
    );

    // Create concat text file for ffmpeg concat demuxer
    const concatListPath = path.join(projectAssetDir, `concat_list_${Date.now()}.txt`);
    const concatContent = tempSegmentFiles
      .map((file) => `file '${path.resolve(file).replace(/\\/g, "/")}'`)
      .join("\n");
    fs.writeFileSync(concatListPath, concatContent, "utf-8");

    // 1. Concatenate segments into stitched_video_480p.mp4 (Full Video + Audio)
    const concatCmd = `"${ffmpegCmd}" -y -f concat -safe 0 -i "${concatListPath}" -c copy "${outputPath}"`;
    console.log(`[VideoStitcher]: Concatenating ${tempSegmentFiles.length} segments into ${outputPath}...`);
    await execAsync(concatCmd);

    // 2. Generate stitched_video_only_480p.mp4 by stripping audio track (-an -c:v copy)
    const videoOnlyCmd = `"${ffmpegCmd}" -y -i "${outputPath}" -an -c:v copy "${videoOnlyPath}"`;
    console.log(`[VideoStitcher]: Creating video-only output at ${videoOnlyPath}...`);
    await execAsync(videoOnlyCmd);

    // 3. Establish default video copies (stitched_video.mp4 and stitched_video_only.mp4) for immediate playback
    fs.copyFileSync(outputPath, defaultVideoPath);
    fs.copyFileSync(videoOnlyPath, defaultVideoOnlyPath);

    // 4. Generate stitched_audio.mp3 by concatenating all audio parts
    const audioParts = parts.map((p) => p.audioPath).filter((p): p is string => !!p && fs.existsSync(p));
    if (audioParts.length > 0) {
      const concatAudioListPath = path.join(projectAssetDir, `concat_audio_list_${Date.now()}.txt`);
      const concatAudioContent = audioParts
        .map((file) => `file '${path.resolve(file).replace(/\\/g, "/")}'`)
        .join("\n");
      fs.writeFileSync(concatAudioListPath, concatAudioContent, "utf-8");

      const audioConcatCmd = `"${ffmpegCmd}" -y -f concat -safe 0 -i "${concatAudioListPath}" -c copy "${audioOnlyPath}"`;
      console.log(`[VideoStitcher]: Concatenating ${audioParts.length} audio parts into ${audioOnlyPath}...`);
      await execAsync(audioConcatCmd);

      if (fs.existsSync(concatAudioListPath)) {
        fs.unlinkSync(concatAudioListPath);
      }
    }

    // Clean up temporary files
    if (fs.existsSync(concatListPath)) {
      fs.unlinkSync(concatListPath);
    }
    for (const tempFile of tempSegmentFiles) {
      if (fs.existsSync(tempFile)) {
        fs.unlinkSync(tempFile);
      }
    }

    console.log(`[VideoStitcher]: ✅ All stitched outputs generated successfully in ${projectAssetDir}:`);
    console.log(`  - 480p Full Video:    ${outputPath}`);
    console.log(`  - 480p Video Only:    ${videoOnlyPath}`);
    console.log(`  - Default Video:      ${defaultVideoPath}`);
    console.log(`  - Default Video Only: ${defaultVideoOnlyPath}`);
    console.log(`  - Audio Only:         ${audioOnlyPath}`);
    return outputPath;
  } catch (err) {
    // Clean up temporary files on error
    for (const tempFile of tempSegmentFiles) {
      if (fs.existsSync(tempFile)) {
        try {
          fs.unlinkSync(tempFile);
        } catch (cleanupErr) {
          console.debug("[VideoStitcher]: Temporary file cleanup ignored error:", cleanupErr);
        }
      }
    }
    console.error(`[VideoStitcher]: ❌ Failed to stitch video for project ${projectId}:`, err);
    throw err;
  }
}

/**
 * Uses ffmpeg to stitch all audio parts of an AUDIOBOOK project into a single audio file
 * named `stitched_audio.mp3` under the project asset directory.
 */
export async function stitchProjectAudio(projectId: number, projectAssetDir: string): Promise<string> {
  const outputPath = path.join(projectAssetDir, "stitched_audio.mp3");

  // In test/mock mode, create mock stitched audio output file and return early
  if (process.env.MOCK_AI === "true") {
    if (!fs.existsSync(projectAssetDir)) {
      fs.mkdirSync(projectAssetDir, { recursive: true });
    }
    fs.writeFileSync(outputPath, "MOCK_STITCHED_AUDIO_CONTENT");
    console.log(`[AudioStitcher]: Mock mode enabled. Created mock stitched audio output at ${projectAssetDir}`);
    return outputPath;
  }

  const parts = await prisma.videoPart.findMany({
    where: { projectId },
    orderBy: { sequenceNumber: "asc" },
  });

  if (parts.length === 0) {
    throw new Error(`No video parts found for project ${projectId}`);
  }

  if (!fs.existsSync(projectAssetDir)) {
    fs.mkdirSync(projectAssetDir, { recursive: true });
  }

  let ffmpegCmd = config.FFMPEG_PATH || "ffmpeg";
  if (ffmpegStatic && (ffmpegCmd === "ffmpeg" || !fs.existsSync(ffmpegCmd))) {
    ffmpegCmd = ffmpegStatic;
  }

  const audioParts = parts.map((p) => p.audioPath).filter((p): p is string => !!p && fs.existsSync(p));
  if (audioParts.length === 0) {
    throw new Error(`No valid audio files found for project ${projectId}`);
  }

  const concatAudioListPath = path.join(projectAssetDir, `concat_audio_list_${Date.now()}.txt`);
  const concatAudioContent = audioParts
    .map((file) => `file '${path.resolve(file).replace(/\\/g, "/")}'`)
    .join("\n");
  fs.writeFileSync(concatAudioListPath, concatAudioContent, "utf-8");

  try {
    const audioConcatCmd = `"${ffmpegCmd}" -y -f concat -safe 0 -i "${concatAudioListPath}" -c copy "${outputPath}"`;
    console.log(`[AudioStitcher]: Concatenating ${audioParts.length} audio parts into ${outputPath}...`);
    await execAsync(audioConcatCmd);
    console.log(`[AudioStitcher]: ✅ Stitched audio output generated successfully at ${outputPath}`);
    return outputPath;
  } catch (err) {
    console.error(`[AudioStitcher]: ❌ Failed to stitch audio for project ${projectId}:`, err);
    throw err;
  } finally {
    if (fs.existsSync(concatAudioListPath)) {
      fs.unlinkSync(concatAudioListPath);
    }
  }
}

/**
 * Post-stitch video upscaling function:
 * Reads `stitched_video_480p.mp4` and runs SRVGGNetCompact (realesr-general-x4v3.pth) + GPU 1440p interpolation
 * in the dedicated `video_upscaler_api` Docker container to generate a 1440p master video (`stitched_video_1440p.mp4` and `stitched_video_only_1440p.mp4`),
 * copied to `stitched_video.mp4` and `stitched_video_only.mp4`.
 */
export async function upscaleProjectVideo(
  projectId: number,
  projectAssetDir: string,
  batchSize: number = 16
): Promise<string> {
  const hostInput480pPath = path.join(projectAssetDir, "stitched_video_480p.mp4");
  const hostBaseBackupPath = path.join(projectAssetDir, "stitched_video_base.mp4");
  const hostDefaultVideoPath = path.join(projectAssetDir, "stitched_video.mp4");
  const hostUpscaled1440pPath = path.join(projectAssetDir, "stitched_video_1440p.mp4");
  const hostUpscaledOnly1440pPath = path.join(projectAssetDir, "stitched_video_only_1440p.mp4");
  const hostVideoOnlyPath = path.join(projectAssetDir, "stitched_video_only.mp4");

  if (process.env.MOCK_AI === "true") {
    console.log(`[VideoUpscaler Mock]: Mock upscaling for project ${projectId}...`);
    if (!fs.existsSync(projectAssetDir)) {
      fs.mkdirSync(projectAssetDir, { recursive: true });
    }
    fs.writeFileSync(hostUpscaled1440pPath, "MOCK_UPSCALED_1440P_VIDEO");
    fs.writeFileSync(hostUpscaledOnly1440pPath, "MOCK_UPSCALED_1440P_VIDEO_ONLY");
    fs.writeFileSync(hostDefaultVideoPath, "MOCK_UPSCALED_1440P_VIDEO");
    fs.writeFileSync(hostVideoOnlyPath, "MOCK_UPSCALED_1440P_VIDEO_ONLY");
    return hostUpscaled1440pPath;
  }

  // Determine source video file: stitched_video_480p.mp4 is primary
  let hostInputVideo = hostInput480pPath;
  if (!fs.existsSync(hostInputVideo)) {
    if (fs.existsSync(hostBaseBackupPath)) {
      hostInputVideo = hostBaseBackupPath;
    } else if (fs.existsSync(hostDefaultVideoPath)) {
      hostInputVideo = hostDefaultVideoPath;
    } else {
      throw new Error(
        `Cannot upscale: No stitched video found in ${projectAssetDir} (checked stitched_video_480p.mp4, stitched_video_base.mp4, stitched_video.mp4)`
      );
    }
  }

  // Map host path to container path (/app/storage/assets/project_<id>/...)
  const resolvedHostVideo = path.resolve(hostInputVideo).replace(/\\/g, "/");
  const storageIndex = resolvedHostVideo.indexOf("/storage/");
  if (storageIndex === -1) {
    throw new Error(`Cannot map host video path to container storage: ${hostInputVideo}`);
  }
  const relativeStoragePath = resolvedHostVideo.substring(storageIndex);
  const containerInputPath = `/app${relativeStoragePath}`;
  const containerOutputDir = path.dirname(containerInputPath).replace(/\\/g, "/");
  const containerOutputPath = `${containerOutputDir}/stitched_video_1440p.mp4`;

  const containerName = config.UPSCALER_CONTAINER || "video_upscaler_api";
  console.log(`[VideoUpscaler]: 🚀 Launching 1440p AI upscaler for project ${projectId} in ${containerName}...`);
  console.log(`  Source Input:  ${hostInputVideo} -> ${containerInputPath}`);
  console.log(`  Target Output: ${hostUpscaled1440pPath} -> ${containerOutputPath}`);

  // Clean up any previous stale upscale processes inside the container
  try {
    await execAsync(`docker exec ${containerName} pkill -f upscale_video.py`);
  } catch {
    // Expected when no prior upscale process exists
  }

  // Execute upscaler with live stdout progress streaming
  await new Promise<void>((resolve, reject) => {
    const proc = spawn("docker", [
      "exec",
      containerName,
      "python",
      "/app/scripts/upscale_video.py",
      "--input",
      containerInputPath,
      "--output",
      containerOutputPath,
      "--model",
      "/app/models/realesr-general-x4v3.pth",
      "--batch-size",
      String(batchSize),
    ]);

    const cleanup = () => {
      try {
        proc.kill();
        exec(`docker exec ${containerName} pkill -f upscale_video.py`);
      } catch {
        // Ignored on teardown
      }
    };

    process.once("SIGINT", cleanup);
    process.once("SIGTERM", cleanup);

    proc.stdout.on("data", (chunk: Buffer) => {
      process.stdout.write(chunk.toString());
    });

    proc.stderr.on("data", (chunk: Buffer) => {
      process.stderr.write(chunk.toString());
    });

    proc.on("close", (code: number | null) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Docker upscaler failed with exit code ${code}`));
      }
    });

    proc.on("error", (err: Error) => {
      reject(err);
    });
  });

  if (!fs.existsSync(hostUpscaled1440pPath)) {
    throw new Error(`Upscaled output file not found at ${hostUpscaled1440pPath}`);
  }

  // Generate stitched_video_only_1440p.mp4 by stripping audio
  let ffmpegCmd = config.FFMPEG_PATH || "ffmpeg";
  if (ffmpegStatic && (ffmpegCmd === "ffmpeg" || !fs.existsSync(ffmpegCmd))) {
    ffmpegCmd = ffmpegStatic;
  }
  try {
    const videoOnlyCmd = `"${ffmpegCmd}" -y -i "${hostUpscaled1440pPath}" -an -c:v copy "${hostUpscaledOnly1440pPath}"`;
    await execAsync(videoOnlyCmd);
    console.log(`[VideoUpscaler]: ✅ Generated 1440p video-only track at ${hostUpscaledOnly1440pPath}`);
  } catch (err) {
    console.warn(`[VideoUpscaler]: Warning: Could not generate stitched_video_only_1440p.mp4:`, err);
  }

  // Establish 1440p master copies as stitched_video.mp4 and stitched_video_only.mp4
  fs.copyFileSync(hostUpscaled1440pPath, hostDefaultVideoPath);
  if (fs.existsSync(hostUpscaledOnly1440pPath)) {
    fs.copyFileSync(hostUpscaledOnly1440pPath, hostVideoOnlyPath);
  }

  console.log(`[VideoUpscaler]: ✅ Established 1440p master outputs:`);
  console.log(`  - 1440p Master Video:      ${hostUpscaled1440pPath}`);
  console.log(`  - 1440p Video-Only:        ${hostUpscaledOnly1440pPath}`);
  console.log(`  - Default Video Copy:      ${hostDefaultVideoPath}`);
  console.log(`  - Default Video-Only Copy: ${hostVideoOnlyPath}`);

  return hostUpscaled1440pPath;
}


