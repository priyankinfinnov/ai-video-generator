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
  chunkLengthS?: number;
  strideLengthS?: number;
}

/**
 * Formats a saved wordTimestamps JSON string into a word-by-word timestamp breakdown text up to 2 decimal places.
 * E.g. 0.00s - 0.40s: word
 */
export function formatWordTimestamps(wordTimestampsJson: string): string {
  if (!wordTimestampsJson || wordTimestampsJson.trim() === "") {
    return "";
  }

  try {
    const data: AudioTranscriptionResult = JSON.parse(wordTimestampsJson);
    if (!data || !Array.isArray(data.words) || data.words.length === 0) {
      return "";
    }

    const lines: string[] = [];
    for (const w of data.words) {
      if (!w.word) continue;
      const startStr = (w.start ?? 0).toFixed(2);
      const endStr = (w.end ?? 0).toFixed(2);
      lines.push(`${startStr}s - ${endStr}s: ${w.word}`);
    }

    return lines.join("\n");
  } catch (err) {
    console.warn("[whisperTranscriber]: Failed to parse wordTimestamps JSON for formatting:", err);
    return "";
  }
}

export const formatWordTimestampsPerSecond = formatWordTimestamps;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const transcriberPipelines = new Map<string, Promise<any>>();

/**
 * Lazy loads and caches native Node.js Whisper ASR pipeline instances (@xenova/transformers).
 * Defaults to `Xenova/whisper-small` for significantly superior acoustic word-boundary precision
 * over whisper-tiny/base, while running efficiently via ONNX Runtime CPU.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getTranscriberPipeline(modelName?: string): Promise<any> {
  const resolvedModel = modelName || config.WHISPER_MODEL || "Xenova/whisper-small";
  let pipelinePromise = transcriberPipelines.get(resolvedModel);
  if (!pipelinePromise) {
    console.log(`[whisperTranscriber] Initializing native Node.js Whisper pipeline (${resolvedModel})...`);
    pipelinePromise = (async () => {
      const transformers = await (eval('import("@xenova/transformers")') as Promise<typeof import("@xenova/transformers")>);
      return transformers.pipeline("automatic-speech-recognition", resolvedModel);
    })();
    transcriberPipelines.set(resolvedModel, pipelinePromise);
  }
  return await pipelinePromise;
}

/**
 * Converts an arbitrary audio file (MP3, WAV, FLAC, etc.) to 16kHz mono WAV suitable for native Whisper processing.
 */
export async function convertTo16kHzWav(inputPath: string, outputPath: string): Promise<void> {
  const resolvedFfmpeg = (ffmpegPath as unknown as string) || config.FFMPEG_PATH || "ffmpeg";
  const args = ["-y", "-i", inputPath, "-vn", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", outputPath];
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

  const modelName = options?.modelName || config.WHISPER_MODEL || "Xenova/whisper-small";
  const tempWavPath = path.join(
    path.dirname(audioFilePath),
    `temp_whisper_${Date.now()}_${path.basename(audioFilePath, path.extname(audioFilePath))}.wav`
  );

  try {
    // Step 1: Pre-process audio into 16kHz mono WAV using ffmpeg-static
    await convertTo16kHzWav(audioFilePath, tempWavPath);

    // Step 2: Read audio as Float32 array
    const audioData = readWavAudioAsFloat32(tempWavPath);
    const audioDurationSec = Math.round((audioData.length / 16000) * 100) / 100;

    // Step 3: Run native ONNX Whisper ASR pipeline with word-level timestamps and chunking for long audio
    const transcriber = await getTranscriberPipeline(modelName);
    const output = (await transcriber(audioData as unknown as Float32Array, {
      return_timestamps: "word",
      chunk_length_s: options?.chunkLengthS ?? 30,
      stride_length_s: options?.strideLengthS ?? 4,
    })) as { text?: string; chunks?: Array<{ text?: string; timestamp?: [number, number] }> };

    const rawWords: WordTimestamp[] = [];
    const chunks = output.chunks || [];

    for (const chunk of chunks) {
      const wordText = (chunk.text || "").trim();
      if (!wordText) continue;

      let start = 0;
      let end = 0;

      if (Array.isArray(chunk.timestamp)) {
        if (typeof chunk.timestamp[0] === "number") {
          start = Math.max(0, Math.min(chunk.timestamp[0], audioDurationSec));
        }
        if (typeof chunk.timestamp[1] === "number") {
          end = Math.max(start, Math.min(chunk.timestamp[1], audioDurationSec));
        } else {
          end = Math.min(start + 0.2, audioDurationSec);
        }
      }

      rawWords.push({
        word: wordText,
        start: Math.round(start * 100) / 100,
        end: Math.round(end * 100) / 100,
        probability: 1.0,
      });
    }

    // Sort words strictly by start time (and end time as secondary tie-breaker)
    rawWords.sort((a, b) => a.start - b.start || a.end - b.end);

    // Filter duplicates/hallucination loops and guarantee strictly non-decreasing monotonic timestamps
    const words: WordTimestamp[] = [];
    let lastStart = 0;
    let lastWordText = "";
    for (const w of rawWords) {
      const text = (w.word || "").trim();
      if (!text) continue;

      // Filter out rapid duplicate token hallucinations (same word at exact same timestamp)
      if (text.toLowerCase() === lastWordText.toLowerCase() && Math.abs(w.start - lastStart) < 0.05) {
        continue;
      }

      const wordStart = Math.min(Math.max(lastStart, w.start), audioDurationSec);
      const wordEnd = Math.min(Math.max(wordStart + 0.05, w.end), audioDurationSec);
      words.push({
        word: text,
        start: Math.round(wordStart * 100) / 100,
        end: Math.round(wordEnd * 100) / 100,
        probability: w.probability ?? 1.0,
      });
      lastStart = wordStart;
      lastWordText = text;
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
