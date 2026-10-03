import fs from "fs";
import path from "path";
import { execFile } from "child_process";
import util from "util";
import ffmpegStatic from "ffmpeg-static";
import { config } from "../config/env";
import { extractWordTimestamps, WordTimestamp } from "./whisperTranscriber";

const execFileAsync = util.promisify(execFile);

export type SubtitleStylePreset =
  | "youtube"
  | "youtube-box"
  | "yellow"
  | "tiktok"
  | "classic"
  | "shorts-box"
  | "shorts-yellow"
  | "shorts-clean";

export interface SubtitleStyleOptions {
  preset?: SubtitleStylePreset;
  aspectRatio?: "16:9" | "9:16";
  fontName?: string;
  fontSize?: number;
  primaryColor?: string; // ASS BGR/ABGR format e.g. &H00FFFFFF (white)
  outlineColor?: string; // ASS BGR/ABGR format e.g. &H00000000 (black)
  outline?: number;
  shadow?: number;
  marginV?: number;
  alignment?: number; // 2 = bottom-center, 5 = top-center, 10 = middle-center
  borderStyle?: number; // 1 = outline + shadow, 3 = opaque / translucent box
}

export interface BurnSubtitlesOptions {
  /** Path to the source video file (will remain completely untouched). */
  videoPath: string;
  /** Optional path to an existing .srt, .ass, or .vtt subtitle file. If omitted, auto-transcribes with Whisper. */
  subtitlesPath?: string;
  /** Optional custom output video file path. Defaults to <dirname>/<basename><suffix>.<ext> in the same folder. */
  outputPath?: string;
  /** Suffix appended to the original filename if outputPath is not explicitly passed. Defaults to "_subtitled". */
  suffix?: string;
  /** Subtitle styling configuration or preset. Defaults to "youtube". */
  style?: SubtitleStyleOptions | SubtitleStylePreset;
  /** Target aspect ratio. If '9:16', configures vertical canvas (1080x1920) and safe zone margins. Defaults to '16:9'. */
  aspectRatio?: "16:9" | "9:16";
  /** Whether to highlight each word dynamically as it is spoken (defaults to true for auto-transcription). */
  highlightWords?: boolean;
  /** Highlight color name ('yellow', 'green', 'cyan', 'orange', 'pink') or hex '#RRGGBB' or ASS '&H00BBGGRR&'. Defaults to 'yellow'. */
  highlightColor?: string;
  /** Force Whisper re-transcription even if a local subtitle file exists. */
  forceTranscribe?: boolean;
  /** Whisper model name to use if auto-transcribing. Defaults to config.WHISPER_MODEL or "Xenova/whisper-small". */
  whisperModelName?: string;
  /** Maximum words per subtitle cue when auto-generating subtitles. Defaults to 7 (or 4 for 9:16). */
  maxWordsPerCue?: number;
  /** Maximum duration in seconds per subtitle cue. Defaults to 3.5 (or 2.2 for 9:16). */
  maxDurationPerCue?: number;
  /** Optional pre-computed word-level timestamps to bypass Whisper transcription. */
  wordTimestamps?: WordTimestamp[];
  /** Constant Rate Factor (CRF) for video encoding quality (0-51). Lower is higher quality. Defaults to 18 (visually lossless high quality). */
  crf?: number;
}

export interface BurnSubtitlesResult {
  inputVideoPath: string;
  outputVideoPath: string;
  subtitlesPath: string;
  wasAutoTranscribed: boolean;
  durationSec: number;
}

export interface SubtitleCue {
  index: number;
  startTime: number; // in seconds
  endTime: number; // in seconds
  text: string;
}

export interface SentenceChunk {
  index: number;
  startTime: number;
  endTime: number;
  words: WordTimestamp[];
}

/**
 * Formats seconds into standard SRT timestamp format: HH:MM:SS,mmm
 */
export function formatSrtTimestamp(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = Math.floor(clamped % 60);
  const milliseconds = Math.min(999, Math.round((clamped - Math.floor(clamped)) * 1000));

  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  const mmm = String(milliseconds).padStart(3, "0");

  return `${hh}:${mm}:${ss},${mmm}`;
}

/**
 * Formats seconds into ASS timestamp format: H:MM:SS.cc (centiseconds)
 */
export function formatAssTimestamp(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = Math.floor(clamped % 60);
  const centiseconds = Math.min(99, Math.round((clamped - Math.floor(clamped)) * 100));

  const hh = String(hours);
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  const cc = String(centiseconds).padStart(2, "0");

  return `${hh}:${mm}:${ss}.${cc}`;
}

/**
 * Converts a color name, hex (#RRGGBB), or ASS color string into a valid ASS BGR color string (&H00BBGGRR&).
 */
export function normalizeAssColor(colorStr?: string, defaultColor = "&H0000FFFF&"): string {
  if (!colorStr) return defaultColor;

  const lower = colorStr.trim().toLowerCase();

  const namedColors: Record<string, string> = {
    yellow: "&H0000FFFF&",
    green: "&H0000FF00&",
    "neon-green": "&H0000FF66&",
    cyan: "&H00FFFF00&",
    blue: "&H00FF9900&",
    orange: "&H000088FF&",
    pink: "&H00FF00FF&",
    magenta: "&H00FF00FF&",
    white: "&H00FFFFFF&",
    red: "&H000000FF&",
  };

  if (namedColors[lower]) {
    return namedColors[lower];
  }

  // Handle #RRGGBB or #RGB hex
  if (lower.startsWith("#")) {
    let hex = lower.slice(1);
    if (hex.length === 3) {
      hex = hex.split("").map((c) => c + c).join("");
    }
    if (hex.length === 6) {
      const r = hex.substring(0, 2);
      const g = hex.substring(2, 4);
      const b = hex.substring(4, 6);
      return `&H00${b}${g}${r}&`.toUpperCase();
    }
  }

  // Handle raw ASS color e.g. &H00... or &H...
  if (colorStr.startsWith("&H") || colorStr.startsWith("&h")) {
    return colorStr.endsWith("&") ? colorStr : `${colorStr}&`;
  }

  return defaultColor;
}

/**
 * Groups word timestamps into sentence chunks for word-level highlighting.
 */
export function groupWordsIntoSentenceChunks(
  words: WordTimestamp[],
  options?: { maxWords?: number; maxDuration?: number }
): SentenceChunk[] {
  if (!words || words.length === 0) {
    return [];
  }

  const cleanWords = [...words]
    .filter((w) => w && (w.word || "").trim().length > 0)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  if (cleanWords.length === 0) {
    return [];
  }

  const maxWords = options?.maxWords ?? 7;
  const maxDuration = options?.maxDuration ?? 3.5;
  const minCueDuration = 0.8;

  const rawChunks: SentenceChunk[] = [];
  let currentWords: WordTimestamp[] = [];
  let chunkStartTime = cleanWords[0].start;

  for (let i = 0; i < cleanWords.length; i++) {
    const wordObj = cleanWords[i];
    const wordText = wordObj.word.trim();

    if (currentWords.length === 0) {
      chunkStartTime = wordObj.start;
    }

    currentWords.push(wordObj);

    const isLastWord = i === cleanWords.length - 1;
    const durationSoFar = wordObj.end - chunkStartTime;
    const endsWithSentencePunctuation = /[.?!]$/.test(wordText);
    const endsWithClausePunctuation = /[,;:]$/.test(wordText);
    const pauseBeforeNextWord = !isLastWord && cleanWords[i + 1].start - wordObj.end > 0.45;

    const shouldBreak =
      isLastWord ||
      currentWords.length >= maxWords ||
      durationSoFar >= maxDuration ||
      endsWithSentencePunctuation ||
      (endsWithClausePunctuation && currentWords.length >= 3) ||
      pauseBeforeNextWord;

    if (shouldBreak) {
      let endTime = Math.max(wordObj.end, chunkStartTime + minCueDuration);
      if (!isLastWord && endTime > cleanWords[i + 1].start) {
        endTime = cleanWords[i + 1].start;
      }

      rawChunks.push({
        index: rawChunks.length + 1,
        startTime: chunkStartTime,
        endTime: Math.max(endTime, chunkStartTime + 0.3),
        words: currentWords,
      });

      currentWords = [];
    }
  }

  // Post-process chunks to guarantee strictly non-overlapping, increasing boundaries
  const chunks: SentenceChunk[] = [];
  let prevChunkEnd = 0;

  for (let c = 0; c < rawChunks.length; c++) {
    const chunk = rawChunks[c];
    const start = Math.max(prevChunkEnd, chunk.startTime);
    let end = Math.max(start + 0.2, chunk.endTime);

    if (c < rawChunks.length - 1) {
      const nextRawStart = rawChunks[c + 1].startTime;
      if (end > nextRawStart) {
        end = Math.max(start + 0.1, nextRawStart);
      }
    }

    chunks.push({
      index: c + 1,
      startTime: Math.round(start * 100) / 100,
      endTime: Math.round(end * 100) / 100,
      words: chunk.words,
    });

    prevChunkEnd = end;
  }

  return chunks;
}

/**
 * Groups word timestamps into readable subtitle cues (SRT format).
 */
export function groupWordsIntoSubtitleCues(
  words: WordTimestamp[],
  options?: { maxWords?: number; maxDuration?: number }
): SubtitleCue[] {
  const chunks = groupWordsIntoSentenceChunks(words, options);
  return chunks.map((chunk) => ({
    index: chunk.index,
    startTime: chunk.startTime,
    endTime: chunk.endTime,
    text: chunk.words.map((w) => w.word.trim()).join(" "),
  }));
}

/**
 * Generates valid SubRip (.srt) format string from subtitle cues.
 */
export function generateSrtContent(cues: SubtitleCue[]): string {
  if (cues.length === 0) return "";

  const blocks: string[] = [];
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    const startStr = formatSrtTimestamp(cue.startTime);
    const endStr = formatSrtTimestamp(cue.endTime);
    blocks.push(`${i + 1}\n${startStr} --> ${endStr}\n${cue.text}\n`);
  }

  return blocks.join("\n");
}

/**
 * Generates Advanced SubStation Alpha (.ass) subtitles where the entire sentence
 * is visible and the exact active word is highlighted dynamically as it is spoken.
 */
export function generateAssContentWithWordHighlights(
  chunks: SentenceChunk[],
  options?: {
    style?: SubtitleStyleOptions | SubtitleStylePreset;
    highlightColor?: string;
  }
): string {
  if (chunks.length === 0) return "";

  const configObj: SubtitleStyleOptions =
    typeof options?.style === "string" ? { preset: options.style } : options?.style || { preset: "youtube" };

  const preset = configObj.preset || "youtube";
  const fontName = configObj.fontName || "Arial";
  const isVertical = configObj.aspectRatio === "9:16" || preset.startsWith("shorts-");

  const playResX = isVertical ? 1080 : 1920;
  const playResY = isVertical ? 1920 : 1080;

  // Scale font size appropriately for canvas (increased ~20% for high mobile visibility)
  let fontSize = configObj.fontSize ?? (isVertical ? 65 : 58);
  if (!isVertical && fontSize < 30) {
    fontSize = Math.round(fontSize * 2.2);
  }

  let baseColor = normalizeAssColor(configObj.primaryColor, "&H00FFFFFF&"); // White
  const highlightColor = normalizeAssColor(options?.highlightColor, "&H0000FFFF&"); // Default: Vibrant Yellow
  let outlineColor = "&H00000000&"; // Black
  let backColor = "&H80000000&"; // Semi-transparent black shadow/box
  let outline = configObj.outline ?? (isVertical ? 4.5 : 3.5);
  let shadow = configObj.shadow ?? (isVertical ? 1.0 : 1.5);
  let borderStyle = configObj.borderStyle ?? 1;
  const alignment = configObj.alignment ?? 2; // Bottom-center
  let marginV = configObj.marginV ?? (isVertical ? 440 : 65);

  if (preset === "youtube-box" || preset === "shorts-box") {
    borderStyle = 3;
    outlineColor = "&H80000000&";
    backColor = "&HA0000000&";
    shadow = 0;
    outline = 3;
  } else if (preset === "shorts-yellow") {
    baseColor = "&H0000FFFF&";
    outline = 4.5;
    shadow = 1.0;
  } else if (preset === "shorts-clean") {
    baseColor = "&H00FFFFFF&";
    outline = 4.0;
    shadow = 1.0;
  } else if (preset === "tiktok") {
    fontSize = Math.max(fontSize, isVertical ? 72 : 68);
    marginV = isVertical ? 440 : 90;
    outline = 4.5;
  }

  const header = [
    `[Script Info]`,
    `Title: Dynamic Subtitles`,
    `ScriptType: v4.00+`,
    `PlayResX: ${playResX}`,
    `PlayResY: ${playResY}`,
    `WrapStyle: 0`,
    `ScaledBorderAndShadow: yes`,
    ``,
    `[V4+ Styles]`,
    `Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding`,
    `Style: Default,${fontName},${fontSize},${baseColor},&H00000000,${outlineColor},${backColor},-1,0,0,0,100,100,0,0,${borderStyle},${outline},${shadow},${alignment},40,40,${marginV},1`,
    ``,
    `[Events]`,
    `Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text`,
  ].join("\n");

  const dialogueLines: string[] = [];
  let lastEmittedEnd = 0;

  for (let c = 0; c < chunks.length; c++) {
    const chunk = chunks[c];
    const words = chunk.words;
    if (words.length === 0) continue;

    const nextChunkStart = c < chunks.length - 1 ? chunks[c + 1].startTime : Infinity;

    // 1. Optional lead-in before the first word: show entire sentence in base color
    const firstWordRawStart = words[0].start;
    const leadInStart = Math.max(lastEmittedEnd, chunk.startTime);
    const leadInEnd = Math.min(firstWordRawStart, nextChunkStart);

    if (leadInEnd - leadInStart >= 0.08) {
      const sentenceText = words.map((w) => w.word.trim()).join(" ");
      const startStr = formatAssTimestamp(leadInStart);
      const endStr = formatAssTimestamp(leadInEnd);
      dialogueLines.push(`Dialogue: 0,${startStr},${endStr},Default,,0,0,0,,${sentenceText}`);
      lastEmittedEnd = leadInEnd;
    }

    // 2. Emit an event for each word where only that active word is highlighted
    for (let i = 0; i < words.length; i++) {
      const currentWord = words[i];
      // Ensure monotonic progression: word cannot start before the previous event ended
      const wordStart = Math.max(lastEmittedEnd, currentWord.start);

      // Determine nominal end time:
      // If there is a next word in this chunk, end when next word starts (or at least wordStart + 0.05)
      // If this is the last word in the chunk, end at chunk.endTime (capped at next chunk's start time)
      let wordEnd: number;
      if (i < words.length - 1) {
        wordEnd = words[i + 1].start;
      } else {
        wordEnd = Math.min(chunk.endTime, nextChunkStart);
      }

      if (wordEnd <= wordStart) {
        wordEnd = wordStart + 0.12;
      }

      // Cap at next chunk's start time
      if (wordEnd > nextChunkStart && nextChunkStart > wordStart) {
        wordEnd = nextChunkStart;
      }

      // Format sentence with active word highlighted
      const formattedWords = words.map((w, idx) => {
        const text = w.word.trim();
        if (idx === i) {
          // Highlight active word
          return `{\\c${highlightColor}}${text}{\\c${baseColor}}`;
        }
        return text;
      });

      const lineText = formattedWords.join(" ");
      const startStr = formatAssTimestamp(wordStart);
      const endStr = formatAssTimestamp(wordEnd);

      dialogueLines.push(`Dialogue: 0,${startStr},${endStr},Default,,0,0,0,,${lineText}`);
      lastEmittedEnd = wordEnd;
    }
  }

  return `${header}\n${dialogueLines.join("\n")}\n`;
}

/**
 * Properly escapes file paths for FFmpeg libass/subtitles filter.
 */
export function escapeFilterPath(filePath: string): string {
  return path.resolve(filePath).replace(/\\/g, "/").replace(/:/g, "\\:");
}

/**
 * Builds the libass force_style parameter string for YouTube-like caption rendering (SRT mode).
 */
export function buildForceStyleString(styleConfig?: SubtitleStyleOptions | SubtitleStylePreset): string {
  const configObj: SubtitleStyleOptions =
    typeof styleConfig === "string" ? { preset: styleConfig } : styleConfig || { preset: "youtube" };

  const preset = configObj.preset || "youtube";

  const isVertical = configObj.aspectRatio === "9:16" || preset.startsWith("shorts-");
  let fontName = configObj.fontName || (isVertical ? "Trebuchet MS" : "Arial");
  let fontSize = configObj.fontSize ?? (isVertical ? 34 : 26);
  let primaryColor = configObj.primaryColor || "&H00FFFFFF"; // White
  let outlineColor = configObj.outlineColor || "&H00000000"; // Black
  let outline = configObj.outline ?? (isVertical ? 3.5 : 2.0);
  let shadow = configObj.shadow ?? 1.0;
  let borderStyle = configObj.borderStyle ?? 1;
  let alignment = configObj.alignment ?? 2;
  let marginV = configObj.marginV ?? (isVertical ? 440 : 28);

  switch (preset) {
    case "shorts-box":
    case "youtube-box":
      borderStyle = 3;
      outlineColor = "&H80000000";
      outline = 2.5;
      shadow = 0;
      break;

    case "shorts-yellow":
    case "yellow":
      primaryColor = "&H0000FFFF";
      outlineColor = "&H00000000";
      outline = isVertical ? 4.0 : 2.5;
      shadow = 1.0;
      break;

    case "shorts-clean":
      primaryColor = "&H00FFFFFF";
      outlineColor = "&H00000000";
      outline = 3.5;
      shadow = 1.0;
      break;

    case "tiktok":
      fontSize = configObj.fontSize ?? (isVertical ? 38 : 31);
      fontName = configObj.fontName || "Trebuchet MS";
      outline = 3.5;
      marginV = isVertical ? 440 : 45;
      break;

    case "classic":
      outline = 1.5;
      shadow = 0.5;
      fontSize = configObj.fontSize ?? 20;
      break;

    case "youtube":
    default:
      outline = 2.0;
      shadow = 1.0;
      borderStyle = 1;
      break;
  }

  if (configObj.fontSize !== undefined) fontSize = configObj.fontSize;
  if (configObj.fontName !== undefined) fontName = configObj.fontName;
  if (configObj.primaryColor !== undefined) primaryColor = configObj.primaryColor;
  if (configObj.outlineColor !== undefined) outlineColor = configObj.outlineColor;
  if (configObj.outline !== undefined) outline = configObj.outline;
  if (configObj.shadow !== undefined) shadow = configObj.shadow;
  if (configObj.borderStyle !== undefined) borderStyle = configObj.borderStyle;
  if (configObj.alignment !== undefined) alignment = configObj.alignment;
  if (configObj.marginV !== undefined) marginV = configObj.marginV;

  return [
    `FontName=${fontName}`,
    `FontSize=${fontSize}`,
    `PrimaryColour=${primaryColor}`,
    `OutlineColour=${outlineColor}`,
    `BorderStyle=${borderStyle}`,
    `Outline=${outline}`,
    `Shadow=${shadow}`,
    `MarginV=${marginV}`,
    `Alignment=${alignment}`,
    `Bold=1`,
  ].join(",");
}

/**
 * Resolves the path to the ffmpeg executable.
 */
export function getFfmpegBinary(): string {
  let ffmpegCmd = config.FFMPEG_PATH || "ffmpeg";
  if (ffmpegStatic && (ffmpegCmd === "ffmpeg" || !fs.existsSync(ffmpegCmd))) {
    ffmpegCmd = ffmpegStatic;
  }
  return ffmpegCmd;
}

/**
 * Burns subtitles onto an existing video without modifying the original.
 * Creates a new subtitled video file in the exact same directory.
 * If highlightWords is true (default for auto-transcription), highlights each spoken word in real time!
 */
export async function burnSubtitlesToVideo(options: BurnSubtitlesOptions): Promise<BurnSubtitlesResult> {
  const { videoPath, suffix = "_subtitled", highlightWords = true, highlightColor = "yellow" } = options;

  if (process.env.MOCK_AI === "true") {
    const resolvedVideoPath = path.resolve(videoPath);
    const videoDir = path.dirname(resolvedVideoPath);
    const ext = path.extname(resolvedVideoPath);
    const baseName = path.basename(resolvedVideoPath, ext);
    const resolvedOutputPath = options.outputPath
      ? path.resolve(options.outputPath)
      : path.join(videoDir, `${baseName}${suffix}${ext}`);
    const finalSubtitlesPath = options.subtitlesPath
      ? path.resolve(options.subtitlesPath)
      : path.join(videoDir, `${baseName}_subtitles.srt`);
    return {
      inputVideoPath: resolvedVideoPath,
      outputVideoPath: resolvedOutputPath,
      subtitlesPath: finalSubtitlesPath,
      wasAutoTranscribed: true,
      durationSec: 1.0,
    };
  }

  if (!fs.existsSync(videoPath)) {
    throw new Error(`Source video not found at path: ${videoPath}`);
  }

  const resolvedVideoPath = path.resolve(videoPath);
  const videoDir = path.dirname(resolvedVideoPath);
  const ext = path.extname(resolvedVideoPath);
  const baseName = path.basename(resolvedVideoPath, ext);

  const resolvedOutputPath = options.outputPath
    ? path.resolve(options.outputPath)
    : path.join(videoDir, `${baseName}${suffix}${ext}`);

  if (resolvedOutputPath === resolvedVideoPath) {
    throw new Error("Output video path cannot be identical to the source video path. The original must be preserved.");
  }

  let finalSubtitlesPath = options.subtitlesPath ? path.resolve(options.subtitlesPath) : "";
  let wasAutoTranscribed = false;
  let isAssSubtitles = false;

  // If forceTranscribe is requested or pre-computed wordTimestamps are passed, bypass cached subtitle files on disk
  const forceFreshGeneration = Boolean(options.forceTranscribe || (options.wordTimestamps && options.wordTimestamps.length > 0));

  if (!forceFreshGeneration && (!finalSubtitlesPath || !fs.existsSync(finalSubtitlesPath))) {
    const candidateAssPaths = [
      path.join(videoDir, `${baseName}_subtitles.ass`),
      path.join(videoDir, `${baseName}.ass`),
    ];
    const candidateSrtPaths = [
      path.join(videoDir, `${baseName}_subtitles.srt`),
      path.join(videoDir, `${baseName}.srt`),
    ];

    const foundAss = candidateAssPaths.find((p) => fs.existsSync(p));
    const foundSrt = candidateSrtPaths.find((p) => fs.existsSync(p));

    if (foundAss) {
      finalSubtitlesPath = foundAss;
      isAssSubtitles = true;
    } else if (foundSrt) {
      finalSubtitlesPath = foundSrt;
      isAssSubtitles = false;
    }
  } else if (finalSubtitlesPath) {
    isAssSubtitles = finalSubtitlesPath.endsWith(".ass");
  }

  // If still no subtitles, use pre-computed wordTimestamps or auto-transcribe using Whisper
  if (!finalSubtitlesPath || !fs.existsSync(finalSubtitlesPath)) {
    let wordsToUse: WordTimestamp[] = [];
    if (options.wordTimestamps && options.wordTimestamps.length > 0) {
      console.log(`[SubtitleBurner]: 🎯 Using ${options.wordTimestamps.length} pre-computed word timestamps for: ${resolvedVideoPath}`);
      wordsToUse = options.wordTimestamps;
    } else {
      const modelToUse = options.whisperModelName || config.WHISPER_MODEL || "Xenova/whisper-small";
      console.log(`[SubtitleBurner]: No subtitle file provided. Auto-transcribing audio with Whisper (${modelToUse}) for: ${resolvedVideoPath}...`);
      const transcription = await extractWordTimestamps(resolvedVideoPath, {
        modelName: modelToUse,
      });

      if (!transcription.words || transcription.words.length === 0) {
        throw new Error(`Audio transcription yielded no words for video: ${resolvedVideoPath}`);
      }
      wordsToUse = transcription.words;
    }

    const isVertical = options.aspectRatio === "9:16" || (typeof options.style === "string" && (options.style.startsWith("shorts-") || options.style === "tiktok"));
    const effectiveMaxWords = options.maxWordsPerCue ?? (isVertical ? 3 : 7);
    const effectiveMaxDuration = options.maxDurationPerCue ?? (isVertical ? 2.2 : 3.5);

    console.log(`[SubtitleBurner]: Processing ${wordsToUse.length} words. Building sentence cues (maxWords: ${effectiveMaxWords}, maxDuration: ${effectiveMaxDuration}s)...`);
    const sentenceChunks = groupWordsIntoSentenceChunks(wordsToUse, {
      maxWords: effectiveMaxWords,
      maxDuration: effectiveMaxDuration,
    });

    // Also write .srt format file so the user has standard SRT subtitles for YouTube upload
    const srtCues: SubtitleCue[] = sentenceChunks.map((chunk) => ({
      index: chunk.index,
      startTime: chunk.startTime,
      endTime: chunk.endTime,
      text: chunk.words.map((w) => w.word.trim()).join(" "),
    }));
    const srtContent = generateSrtContent(srtCues);
    const autoSrtPath = path.join(videoDir, `${baseName}_subtitles.srt`);
    fs.writeFileSync(autoSrtPath, srtContent, "utf-8");

    const resolvedStyle: SubtitleStyleOptions =
      typeof options.style === "string"
        ? { preset: options.style, aspectRatio: options.aspectRatio }
        : { ...options.style, aspectRatio: options.aspectRatio ?? options.style?.aspectRatio };

    if (highlightWords) {
      // Generate ASS subtitles with real-time per-word dynamic highlighting!
      const assContent = generateAssContentWithWordHighlights(sentenceChunks, {
        style: resolvedStyle,
        highlightColor,
      });
      const autoAssPath = path.join(videoDir, `${baseName}_subtitles.ass`);
      fs.writeFileSync(autoAssPath, assContent, "utf-8");

      finalSubtitlesPath = autoAssPath;
      isAssSubtitles = true;
      console.log(`[SubtitleBurner]: Generated dynamic word-highlight ASS subtitles at: ${autoAssPath}`);
    } else {
      finalSubtitlesPath = autoSrtPath;
      isAssSubtitles = false;
    }

    wasAutoTranscribed = true;
  }

  const ffmpegCmd = getFfmpegBinary();
  const escapedSubPath = escapeFilterPath(finalSubtitlesPath);

  const resolvedStyle: SubtitleStyleOptions =
    typeof options.style === "string"
      ? { preset: options.style, aspectRatio: options.aspectRatio }
      : { ...options.style, aspectRatio: options.aspectRatio ?? options.style?.aspectRatio };

  // For ASS subtitles, libass uses the styles embedded directly inside the ASS file.
  // For SRT subtitles, force_style is applied.
  const filterArg = isAssSubtitles
    ? `subtitles='${escapedSubPath}'`
    : `subtitles='${escapedSubPath}':force_style='${buildForceStyleString(resolvedStyle)}'`;

  console.log(`[SubtitleBurner]: Burning subtitles to ${resolvedOutputPath}...`);
  const startTime = Date.now();

  const ffmpegArgs = [
    "-y",
    "-i",
    resolvedVideoPath,
    "-vf",
    filterArg,
    "-c:v",
    "libx264",
    "-preset",
    "fast",
    "-crf",
    String(options.crf ?? 18),
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "copy",
    resolvedOutputPath,
  ];

  try {
    await execFileAsync(ffmpegCmd, ffmpegArgs);
  } catch (burnErr) {
    console.warn("[SubtitleBurner]: Video burn with '-c:a copy' failed, retrying with AAC audio re-encoding...", burnErr);
    ffmpegArgs[ffmpegArgs.indexOf("-c:a") + 1] = "aac";
    await execFileAsync(ffmpegCmd, ffmpegArgs);
  }

  if (!fs.existsSync(resolvedOutputPath)) {
    throw new Error(`FFmpeg finished but output file was not found at: ${resolvedOutputPath}`);
  }

  const durationSec = (Date.now() - startTime) / 1000;
  console.log(`[SubtitleBurner]: ✅ Successfully burned subtitles in ${durationSec.toFixed(2)}s`);
  console.log(`  - Original (untouched): ${resolvedVideoPath}`);
  console.log(`  - Subtitled Copy:       ${resolvedOutputPath}`);
  console.log(`  - Subtitle File:        ${finalSubtitlesPath}`);

  return {
    inputVideoPath: resolvedVideoPath,
    outputVideoPath: resolvedOutputPath,
    subtitlesPath: finalSubtitlesPath,
    wasAutoTranscribed,
    durationSec,
  };
}

/**
 * Convenience helper to burn 9:16 vertical short subtitles with safe-zone positioning and mobile-tuned cue pacing.
 */
export async function burnVerticalShortSubtitles(options: Omit<BurnSubtitlesOptions, "aspectRatio">): Promise<BurnSubtitlesResult> {
  const styleOpt = options.style ?? "tiktok";
  const resolvedStyle: SubtitleStyleOptions =
    typeof styleOpt === "string"
      ? { preset: styleOpt, aspectRatio: "9:16" }
      : { ...styleOpt, aspectRatio: "9:16" };

  return await burnSubtitlesToVideo({
    ...options,
    aspectRatio: "9:16",
    maxWordsPerCue: options.maxWordsPerCue ?? 3,
    maxDurationPerCue: options.maxDurationPerCue ?? 2.2,
    style: resolvedStyle,
    highlightColor: options.highlightColor ?? "green",
  });
}


