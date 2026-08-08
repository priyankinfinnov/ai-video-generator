import { execFile } from "child_process";
import fs from "fs";
import path from "path";
import util from "util";
import ffmpegPath from "ffmpeg-static";
import { WaveFile } from "wavefile";
import { config } from "../config/env";

const execFileAsync = util.promisify(execFile);

export interface WordTimestamp {
  word: string;
  start: number;
  end: number;
  probability?: number;
}

export interface AudioTranscriptionResult {
  text: string;
  words: WordTimestamp[];
}

export interface WhisperTimestampOptions {
  modelName?: string;
}

/**
 * Formats a saved wordTimestamps JSON string into a per-second breakdown text.
 * Each line corresponds to a 1-second interval (e.g. Second 1 (0s-1s): words...).
 */
export function formatWordTimestampsPerSecond(wordTimestampsJson: string): string {
  if (!wordTimestampsJson || wordTimestampsJson.trim() === "") {
    return "";
  }

  try {
    const data: AudioTranscriptionResult = JSON.parse(wordTimestampsJson);
    if (!data || !Array.isArray(data.words) || data.words.length === 0) {
      return "";
    }

    // Determine total duration from max word end time
    const maxEndTime = data.words.reduce((max, w) => Math.max(max, w.end || 0), 0);
    const totalSeconds = Math.max(1, Math.ceil(maxEndTime));

    // Group words by integer start second
    const wordsBySecond: Map<number, string[]> = new Map();
    for (let s = 0; s < totalSeconds; s++) {
      wordsBySecond.set(s, []);
    }

    for (const w of data.words) {
      if (!w.word) continue;
      const startSec = Math.min(totalSeconds - 1, Math.max(0, Math.floor(w.start)));
      wordsBySecond.get(startSec)?.push(w.word);
    }

    const lines: string[] = [];
    for (let s = 0; s < totalSeconds; s++) {
      const secWords = wordsBySecond.get(s) || [];
      const wordsStr = secWords.length > 0 ? secWords.join(" ") : "[pause]";
      lines.push(`Second ${s + 1} (${s}s-${s + 1}s): ${wordsStr}`);
    }

    return lines.join("\n");
  } catch (err) {
    console.warn("[whisperTranscriber]: Failed to parse wordTimestamps JSON for formatting:", err);
    return "";
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let transcriberPipelinePromise: Promise<any> | null = null;

/**
 * Lazy loads and caches the native Node.js Whisper ASR pipeline instance (@xenova/transformers).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getTranscriberPipeline(modelName: string = "Xenova/whisper-tiny"): Promise<any> {
  if (!transcriberPipelinePromise) {
    console.log(`[whisperTranscriber] Initializing native Node.js Whisper pipeline (${modelName})...`);
    transcriberPipelinePromise = (async () => {
      const transformers = await (eval('import("@xenova/transformers")') as Promise<typeof import("@xenova/transformers")>);
      return transformers.pipeline("automatic-speech-recognition", modelName);
    })();
  }
  return await transcriberPipelinePromise;
}

/**
 * Converts an arbitrary audio file (MP3, WAV, FLAC, etc.) to 16kHz mono WAV suitable for native Whisper processing.
 */
export async function convertTo16kHzWav(inputPath: string, outputPath: string): Promise<void> {
  const resolvedFfmpeg = (ffmpegPath as unknown as string) || config.FFMPEG_PATH || "ffmpeg";
  const args = ["-y", "-i", inputPath, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", outputPath];
  await execFileAsync(resolvedFfmpeg, args);
}

/**
 * Reads a 16kHz WAV file and returns 32-bit float audio samples for ONNX model inference.
 */
export function readWavAudioAsFloat32(wavFilePath: string): Float32Array {
  const buffer = fs.readFileSync(wavFilePath);
  const wav = new WaveFile(buffer);
  wav.toBitDepth("32f");
  wav.toSampleRate(16000);

  const rawSamples = wav.getSamples(false, Float32Array) as unknown;
  if (Array.isArray(rawSamples)) {
    const channelSamples = rawSamples as Float32Array[];
    const mono = new Float32Array(channelSamples[0].length);
    for (let i = 0; i < channelSamples[0].length; i++) {
      let sum = 0;
      for (let j = 0; j < channelSamples.length; j++) {
        sum += channelSamples[j][i];
      }
      mono[i] = sum / channelSamples.length;
    }
    return mono;
  }
  return rawSamples as Float32Array;
}

/**
 * Extracts word-level timestamps from an audio file using native Node.js Whisper ONNX pipeline (@xenova/transformers).
 * Throws an Error if file does not exist or transcription fails (no fallback estimation).
 */
export async function extractWordTimestamps(
  audioFilePath: string,
  options?: WhisperTimestampOptions
): Promise<AudioTranscriptionResult> {
  if (!fs.existsSync(audioFilePath)) {
    throw new Error(`Audio file does not exist at path: ${audioFilePath}`);
  }

  const modelName = options?.modelName || "Xenova/whisper-tiny";
  const tempWavPath = path.join(
    path.dirname(audioFilePath),
    `temp_whisper_${Date.now()}_${path.basename(audioFilePath, path.extname(audioFilePath))}.wav`
  );

  try {
    // Step 1: Pre-process audio into 16kHz mono WAV using ffmpeg-static
    await convertTo16kHzWav(audioFilePath, tempWavPath);

    // Step 2: Read audio as Float32 array
    const audioData = readWavAudioAsFloat32(tempWavPath);

    // Step 3: Run native ONNX Whisper ASR pipeline with word-level timestamps
    const transcriber = await getTranscriberPipeline(modelName);
    const output = (await transcriber(audioData as unknown as Float32Array, {
      return_timestamps: "word",
    })) as { text?: string; chunks?: Array<{ text?: string; timestamp?: [number, number] }> };

    const words: WordTimestamp[] = [];
    const chunks = output.chunks || [];

    for (const chunk of chunks) {
      const wordText = (chunk.text || "").trim();
      if (!wordText) continue;

      let start = 0;
      let end = 0;

      if (Array.isArray(chunk.timestamp)) {
        if (typeof chunk.timestamp[0] === "number") {
          start = chunk.timestamp[0];
        }
        if (typeof chunk.timestamp[1] === "number") {
          end = chunk.timestamp[1];
        } else {
          end = start;
        }
      }

      words.push({
        word: wordText,
        start: Math.round(start * 100) / 100,
        end: Math.round(end * 100) / 100,
        probability: 1.0,
      });
    }

    return {
      text: (output.text || "").trim(),
      words,
    };
  } catch (err) {
    throw new Error(`Whisper transcription failed for ${audioFilePath}: ${(err as Error).message}`);
  } finally {
    if (fs.existsSync(tempWavPath)) {
      try {
        await fs.promises.unlink(tempWavPath);
      } catch {
        // Ignore cleanup error
      }
    }
  }
}
