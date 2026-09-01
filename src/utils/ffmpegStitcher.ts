import { prisma } from "../config/db";
import { config } from "../config/env";
import { PartAssetStatus, AssetType } from "@prisma/client";
import path from "path";
import fs from "fs";
import { exec } from "child_process";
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
 * Uses ffmpeg to stitch all audio and video assets of a project into a single final video
 * named `stitched_video.mp4` under the project asset directory.
 */
export async function stitchProjectVideo(projectId: number, projectAssetDir: string): Promise<string> {
  const outputPath = path.join(projectAssetDir, "stitched_video.mp4");

  // In test/mock mode, create mock stitched output files and return early
  if (process.env.MOCK_AI === "true") {
    if (!fs.existsSync(projectAssetDir)) {
      fs.mkdirSync(projectAssetDir, { recursive: true });
    }
    fs.writeFileSync(outputPath, "MOCK_STITCHED_VIDEO_CONTENT");
    fs.writeFileSync(path.join(projectAssetDir, "stitched_audio.mp3"), "MOCK_STITCHED_AUDIO_CONTENT");
    fs.writeFileSync(path.join(projectAssetDir, "stitched_video_only.mp4"), "MOCK_STITCHED_VIDEO_ONLY_CONTENT");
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

        let cmd: string;
        if (visualPath && fs.existsSync(visualPath) && audioPath && fs.existsSync(audioPath)) {
          if (isImage) {
            cmd = `"${ffmpegCmd}" -y -loop 1 -i "${visualPath}" -i "${audioPath}" -map 0:v:0 -map 1:a:0 -c:v libx264 -preset ultrafast -c:a aac -pix_fmt yuv420p -shortest "${tempSegmentPath}"`;
          } else {
            cmd = `"${ffmpegCmd}" -y -stream_loop -1 -i "${visualPath}" -i "${audioPath}" -map 0:v:0 -map 1:a:0 -c:v libx264 -preset ultrafast -c:a aac -pix_fmt yuv420p -shortest "${tempSegmentPath}"`;
          }
        } else if (visualPath && fs.existsSync(visualPath)) {
          cmd = `"${ffmpegCmd}" -y -i "${visualPath}" -map 0:v:0 -c:v libx264 -preset ultrafast -pix_fmt yuv420p "${tempSegmentPath}"`;
        } else if (audioPath && fs.existsSync(audioPath)) {
          cmd = `"${ffmpegCmd}" -y -f lavfi -i color=c=black:s=1920x1080:r=30 -i "${audioPath}" -map 0:v:0 -map 1:a:0 -c:v libx264 -preset ultrafast -c:a aac -pix_fmt yuv420p -shortest "${tempSegmentPath}"`;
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

    // 1. Concatenate segments into stitched_video.mp4 (Full Video + Audio)
    const concatCmd = `"${ffmpegCmd}" -y -f concat -safe 0 -i "${concatListPath}" -c copy "${outputPath}"`;
    console.log(`[VideoStitcher]: Concatenating ${tempSegmentFiles.length} segments into ${outputPath}...`);
    await execAsync(concatCmd);

    // 2. Generate stitched_video_only.mp4 by stripping audio track (-an -c:v copy)
    const videoOnlyPath = path.join(projectAssetDir, "stitched_video_only.mp4");
    const videoOnlyCmd = `"${ffmpegCmd}" -y -i "${outputPath}" -an -c:v copy "${videoOnlyPath}"`;
    console.log(`[VideoStitcher]: Creating video-only output at ${videoOnlyPath}...`);
    await execAsync(videoOnlyCmd);

    // 3. Generate stitched_audio.mp3 by concatenating all audio parts
    const audioOnlyPath = path.join(projectAssetDir, "stitched_audio.mp3");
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
    console.log(`  - Full Video: ${outputPath}`);
    console.log(`  - Video Only: ${videoOnlyPath}`);
    console.log(`  - Audio Only: ${audioOnlyPath}`);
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

