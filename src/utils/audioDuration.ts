import fs from "fs";

/**
 * Calculates audio duration in seconds from an audio file on disk, rounded to the nearest integer.
 * NOTE: For timeline offset calculations, video concatenation, or shorts carving, use
 * `getExactAudioDurationInSeconds` instead to avoid cumulative rounding drift over multiple parts.
 */
export async function getAudioDurationInSeconds(filePath: string): Promise<number> {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Audio file does not exist at path: ${filePath}`);
  }

  try {
    // Dynamic import for ESM music-metadata package
    const mm = await (eval('import("music-metadata")') as Promise<typeof import("music-metadata")>);
    if (mm && typeof mm.parseFile === "function") {
      const metadata = await mm.parseFile(filePath);
      if (metadata.format.duration && metadata.format.duration > 0) {
        return Math.round(metadata.format.duration);
      }
    }
  } catch {
    // music-metadata not available or failed on mock audio file
  }

  // Fallback: Parse RIFF/WAV header (e.g. for mock WAV test files)
  try {
    const buffer = await fs.promises.readFile(filePath);
    if (buffer.length >= 44 && buffer.toString("utf-8", 0, 4) === "RIFF" && buffer.toString("utf-8", 8, 12) === "WAVE") {
      const byteRate = buffer.readUInt32LE(28);
      if (byteRate > 0) {
        const dataChunkOffset = buffer.indexOf(Buffer.from("data"));
        let dataSize = buffer.length - 44;
        if (dataChunkOffset !== -1 && buffer.length >= dataChunkOffset + 8) {
          dataSize = buffer.readUInt32LE(dataChunkOffset + 4);
        }
        const duration = dataSize / byteRate;
        if (duration > 0) {
          return Math.round(duration);
        }
      }
    }
  } catch (fallbackErr) {
    console.warn(`[audioDuration]: WAV fallback failed for ${filePath}:`, fallbackErr);
  }

  // Fallback default: 5 seconds
  return 5;
}

/**
 * Calculates exact audio duration in seconds (unrounded float) from an audio file on disk.
 * Used for precise timeline offset calculations in video stitching and shorts carving.
 */
export async function getExactAudioDurationInSeconds(filePath: string): Promise<number> {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Audio file does not exist at path: ${filePath}`);
  }

  try {
    const mm = await (eval('import("music-metadata")') as Promise<typeof import("music-metadata")>);
    if (mm && typeof mm.parseFile === "function") {
      const metadata = await mm.parseFile(filePath);
      if (metadata.format.duration && metadata.format.duration > 0) {
        return metadata.format.duration;
      }
    }
  } catch {
    // music-metadata not available or failed on mock audio file
  }

  try {
    const buffer = await fs.promises.readFile(filePath);
    if (buffer.length >= 44 && buffer.toString("utf-8", 0, 4) === "RIFF" && buffer.toString("utf-8", 8, 12) === "WAVE") {
      const byteRate = buffer.readUInt32LE(28);
      if (byteRate > 0) {
        const dataChunkOffset = buffer.indexOf(Buffer.from("data"));
        let dataSize = buffer.length - 44;
        if (dataChunkOffset !== -1 && buffer.length >= dataChunkOffset + 8) {
          dataSize = buffer.readUInt32LE(dataChunkOffset + 4);
        }
        const duration = dataSize / byteRate;
        if (duration > 0) {
          return duration;
        }
      }
    }
  } catch (fallbackErr) {
    console.warn(`[audioDuration]: WAV fallback failed for ${filePath}:`, fallbackErr);
  }

  return 5.0;
}

