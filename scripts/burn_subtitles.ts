#!/usr/bin/env node
import path from "path";
import { burnSubtitlesToVideo, SubtitleStylePreset } from "../src/utils/subtitleBurner";

function printHelp(): void {
  console.log(`
YouTube-Style Subtitle Burner CLI
=================================
Burns high-quality subtitles onto an existing video without modifying the original.
Creates a subtitled copy in the exact same folder/directory.
Supports real-time word-by-word highlighting as words are spoken!

Usage:
  npx tsx scripts/burn_subtitles.ts <video-path> [options]
  npm run subtitles:burn -- <video-path> [options]

Arguments:
  <video-path>              Path to the source video file (required).

Options:
  -s, --subtitles <path>    Path to an existing .srt, .ass, or .vtt subtitle file.
                            If omitted, Whisper automatically transcribes the video!
  -o, --output <path>       Explicit output video file path.
                            Defaults to <same-folder>/<basename>_subtitled.<ext>
  --suffix <string>         Suffix for the output file (default: "_subtitled").
  -f, --force               Force Whisper re-transcription even if local subtitle file exists.
  --highlight               Highlight the active word dynamically as it is spoken (default: true).
  --no-highlight            Disable word-by-word highlighting (render static sentence cues).
  --highlight-color <color> Color for the spoken word (yellow, green, cyan, orange, pink, #hex) (default: "yellow").
  --style <preset>          Caption style preset:
                            - youtube      (Default: crisp white text with dark outline & shadow)
                            - youtube-box  (Semi-transparent dark box background)
                            - yellow       (Bright yellow text with black outline)
                            - tiktok       (Large centered punchy captions)
                            - classic      (Minimalist clean subtitles)
                            - shorts-box   (Vertical 9:16 dark box above platform controls)
                            - shorts-yellow(Vertical 9:16 bright yellow above platform controls)
                            - shorts-clean (Vertical 9:16 clean white text above platform controls)
  --aspect-ratio <ratio>    Target aspect ratio: 16:9 or 9:16 (default: 16:9).
  --margin-v <pixels>       Vertical margin in pixels from bottom (default: 65 for 16:9, 440 for 9:16).
  --max-words <count>       Max words per cue (default: 7 for 16:9, 4 for 9:16).
  --max-duration <sec>      Max duration per cue in seconds (default: 3.5 for 16:9, 2.2 for 9:16).
  --font-size <number>      Override font size (default: 22 / 48 in ASS, 52 for 9:16).
  --font-name <name>        Override font name (default: Arial).
  --model <name>            Whisper model for auto-transcription (default: "Xenova/whisper-tiny").
  -h, --help                Show this help message.

Examples:
  # 1. Auto-transcribe video & burn subtitles with real-time word highlighting:
  npx tsx scripts/burn_subtitles.ts "storage/assets/project_81/stitched_video.mp4"

  # 2. Dynamic word highlight in electric green:
  npx tsx scripts/burn_subtitles.ts "video.mp4" --highlight-color green

  # 3. Dynamic word highlight in cyan with YouTube box style:
  npx tsx scripts/burn_subtitles.ts "video.mp4" --style youtube-box --highlight-color cyan

  # 4. Burn vertical 9:16 shorts video with safe-zone subtitles:
  npx tsx scripts/burn_subtitles.ts "storage/assets/project_81/shorts/clip_1_raw_9x16.mp4" --aspect-ratio 9:16 --style shorts-box

  # 5. Burn existing subtitle file:
  npx tsx scripts/burn_subtitles.ts "video.mp4" --subtitles "video.srt"
`);
}

interface ParsedArgs {
  videoPath?: string;
  subtitlesPath?: string;
  outputPath?: string;
  suffix?: string;
  style?: SubtitleStylePreset;
  aspectRatio?: "16:9" | "9:16";
  marginV?: number;
  maxWordsPerCue?: number;
  maxDurationPerCue?: number;
  fontSize?: number;
  fontName?: string;
  highlightWords?: boolean;
  highlightColor?: string;
  forceTranscribe?: boolean;
  whisperModelName?: string;
  crf?: number;
  help?: boolean;
}

function parseArgs(args: string[]): ParsedArgs {
  const parsed: ParsedArgs = {
    highlightWords: true, // Default to true for dynamic word highlighting
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (arg === "-h" || arg === "--help") {
      parsed.help = true;
      return parsed;
    }

    if (arg === "-v" || arg === "--video") {
      parsed.videoPath = args[++i];
    } else if (arg === "-s" || arg === "--subtitles") {
      parsed.subtitlesPath = args[++i];
    } else if (arg === "-o" || arg === "--output") {
      parsed.outputPath = args[++i];
    } else if (arg === "--suffix") {
      parsed.suffix = args[++i];
    } else if (arg === "-f" || arg === "--force") {
      parsed.forceTranscribe = true;
    } else if (arg === "--highlight") {
      parsed.highlightWords = true;
    } else if (arg === "--no-highlight") {
      parsed.highlightWords = false;
    } else if (arg === "--highlight-color") {
      parsed.highlightColor = args[++i];
    } else if (arg === "--style") {
      parsed.style = args[++i] as SubtitleStylePreset;
    } else if (arg === "--aspect-ratio" || arg === "--ar") {
      const ar = args[++i];
      if (ar === "9:16" || ar === "16:9") {
        parsed.aspectRatio = ar;
      }
    } else if (arg === "--margin-v") {
      parsed.marginV = parseInt(args[++i], 10);
    } else if (arg === "--max-words") {
      parsed.maxWordsPerCue = parseInt(args[++i], 10);
    } else if (arg === "--max-duration") {
      parsed.maxDurationPerCue = parseFloat(args[++i]);
    } else if (arg === "--font-size") {
      parsed.fontSize = parseInt(args[++i], 10);
    } else if (arg === "--font-name") {
      parsed.fontName = args[++i];
    } else if (arg === "--model") {
      parsed.whisperModelName = args[++i];
    } else if (arg === "--crf") {
      parsed.crf = parseInt(args[++i], 10);
    } else if (!arg.startsWith("-") && !parsed.videoPath) {
      parsed.videoPath = arg;
    }
  }

  return parsed;
}

async function main(): Promise<void> {
  const rawArgs = process.argv.slice(2);
  const options = parseArgs(rawArgs);

  if (options.help || !options.videoPath) {
    printHelp();
    if (!options.help && !options.videoPath) {
      console.error("❌ Error: Missing required <video-path> argument.\n");
      process.exit(1);
    }
    process.exit(0);
  }

  console.log("=================================================");
  console.log("🎥 YouTube & Vertical Shorts Subtitle Burner");
  console.log("=================================================");
  console.log(`Input Video:     ${path.resolve(options.videoPath)}`);
  console.log(`Aspect Ratio:    ${options.aspectRatio || "16:9"}`);
  console.log(`Style Preset:    ${options.style || (options.aspectRatio === "9:16" ? "shorts-box" : "youtube")}`);
  console.log(`Word Highlight:  ${options.highlightWords ? `ON (${options.highlightColor || "yellow"})` : "OFF"}`);
  console.log(`Encoding CRF:    ${options.crf ?? 18} (${(options.crf ?? 18) <= 18 ? "Visually Lossless" : "Compressed"})`);
  if (options.subtitlesPath) {
    console.log(`Subtitle Src:    ${path.resolve(options.subtitlesPath)}`);
  } else {
    console.log(`Subtitle Src:    Auto-transcribe with Whisper (if no local .ass/.srt found)`);
  }
  console.log("-------------------------------------------------");

  try {
    const result = await burnSubtitlesToVideo({
      videoPath: options.videoPath,
      subtitlesPath: options.subtitlesPath,
      outputPath: options.outputPath,
      suffix: options.suffix,
      forceTranscribe: options.forceTranscribe,
      highlightWords: options.highlightWords,
      highlightColor: options.highlightColor,
      whisperModelName: options.whisperModelName,
      crf: options.crf,
      aspectRatio: options.aspectRatio,
      maxWordsPerCue: options.maxWordsPerCue,
      maxDurationPerCue: options.maxDurationPerCue,
      style: {
        preset: options.style || (options.aspectRatio === "9:16" ? "shorts-box" : "youtube"),
        fontSize: options.fontSize,
        fontName: options.fontName,
        marginV: options.marginV,
      },
    });

    console.log("-------------------------------------------------");
    console.log("🎉 Subtitle burning finished successfully!");
    console.log(`📁 Directory:        ${path.dirname(result.outputVideoPath)}`);
    console.log(`✅ Subtitled Video:  ${path.basename(result.outputVideoPath)}`);
    console.log(`📄 Subtitles Used:   ${path.basename(result.subtitlesPath)}`);
    console.log(`⏱️ Processing Time:  ${result.durationSec.toFixed(2)} seconds`);
    console.log(`🔒 Original Video:   Untouched and preserved (${path.basename(result.inputVideoPath)})`);
    console.log("=================================================");
  } catch (err) {
    console.error("\n❌ Subtitle burning failed:", (err as Error).message);
    process.exit(1);
  }
}

main();
