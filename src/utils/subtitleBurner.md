# Video Subtitle Burner & Dynamic Word Highlighter (`subtitleBurner.ts` / `burn_subtitles.ts`)

## Overview & Purpose

The **Subtitle Burner** is a non-destructive post-processing utility and CLI tool for burning captions onto video files. It supports static subtitles as well as **real-time word-by-word dynamic highlighting** (where the active spoken word lights up in real time, styled like modern YouTube and TikTok videos).

If no subtitle file (`.srt` or `.ass`) is provided, it automatically transcribes the video's audio using an embedded, local Node.js Whisper model (`@xenova/transformers`) with zero external API dependencies or cloud costs.

---

## Key Features

1. **Non-Destructive by Design**:
   - The source video (`video.mp4`) is **never modified or overwritten**.
   - Output is saved as a new copy in the exact same directory (default: `<basename>_subtitled.mp4`).
2. **Real-Time Word-by-Word Highlighting**:
   - Displays full readable sentence cues while dynamically illuminating each active word in sync with speech using Advanced SubStation Alpha (`.ass`) styling.
3. **Dual Subtitle Export**:
   - Simultaneously writes both `.ass` (dynamic per-word highlighting) and standard `.srt` (clean sentence cues suitable for YouTube/Vimeo caption uploads).
4. **Offline AI Audio Transcription**:
   - Employs local Whisper ONNX inference (`Xenova/whisper-tiny` by default).
   - Audio is pre-converted to 16kHz mono WAV using `ffmpeg-static` (`-vn`), eliminating container delay offsets.
5. **Zero Overlaps & Drift Elimination**:
   - Uses zero-stride Whisper chunking (`stride_length_s: 0`) and strictly monotonic dialogue event tracking, mathematically preventing double subtitles (stacked text) and timestamp drift on long videos.
6. **Programmatic & CLI Ready**:
   - Can be triggered manually via `scripts/burn_subtitles.ts` or integrated directly into automated workflow daemons.

---

## CLI Usage

Run via `npx tsx` or `npm run`:

```bash
# Basic run: auto-transcribes video and burns dynamic yellow word-highlight subtitles
npx tsx scripts/burn_subtitles.ts "storage/assets/project_59/stitched_video.mp4"

# Burn with YouTube-box style and yellow highlights:
npx tsx scripts/burn_subtitles.ts "storage/assets/project_59/stitched_video.mp4" --style youtube-box --highlight-color yellow

# Force Whisper re-transcription (ignores any previously generated .srt or .ass files):
npx tsx scripts/burn_subtitles.ts "storage/assets/project_59/stitched_video.mp4" --style youtube-box --highlight-color yellow --force

# Use electric green highlight in TikTok centered punchy style:
npx tsx scripts/burn_subtitles.ts "video.mp4" --style tiktok --highlight-color green

# Burn using an existing subtitle file (skip Whisper):
npx tsx scripts/burn_subtitles.ts "video.mp4" --subtitles "captions.srt"

# Render static subtitles without dynamic word highlighting:
npx tsx scripts/burn_subtitles.ts "video.mp4" --no-highlight --style youtube-box
```

---

## CLI Options & Arguments

```
Usage:
  npx tsx scripts/burn_subtitles.ts <video-path> [options]

Arguments:
  <video-path>              Path to the source video file (required).

Options:
  -s, --subtitles <path>    Path to an existing .srt, .ass, or .vtt subtitle file.
                            If omitted, Whisper automatically transcribes the video!
  -o, --output <path>       Explicit output video file path.
                            Defaults to <same-folder>/<basename>_subtitled.<ext>
  --suffix <string>         Suffix for output filename (default: "_subtitled").
  -f, --force               Force Whisper re-transcription even if local subtitle file exists.
  --highlight               Highlight the active word dynamically as it is spoken (default: true).
  --no-highlight            Disable word-by-word highlighting (render static sentence cues).
  --highlight-color <color> Color for the active word (yellow, green, cyan, orange, pink, #hex) (default: "yellow").
  --style <preset>          Caption style preset:
                            - youtube      (Default: crisp white text with dark outline & shadow)
                            - youtube-box  (Semi-transparent dark box background)
                            - yellow       (Bright yellow text with black outline)
                            - tiktok       (Large centered punchy captions)
                            - classic      (Minimalist clean subtitles)
  --font-size <number>      Override font size (default: 22 for SRT / 48 for ASS).
  --font-name <name>        Override font family name (default: Arial).
  --model <name>            Whisper model name for auto-transcription (default: "Xenova/whisper-tiny").
  -h, --help                Show help and exit.
```

---

## Style Presets & Colors

### Style Presets (`--style`)

| Preset | Background / Border | Font Default | Outline / Shadow | Visual Look |
| :--- | :--- | :--- | :--- | :--- |
| **`youtube`** *(default)* | None (Border style 1) | Arial | Outline 3.5, Shadow 1.5 | Clean YouTube-style white text with black outline |
| **`youtube-box`** | Translucent dark box (`#80000000`) | Arial | Box border 3.0 | Modern boxed background for high readability over bright footage |
| **`yellow`** | None (Border style 1) | Arial | Outline 2.5, Shadow 1.0 | High-contrast bright yellow body text |
| **`tiktok`** | None (Border style 1) | Trebuchet MS | Outline 4.5, Size 56+ | Large punchy viral short-form captions |
| **`classic`** | None (Border style 1) | Arial | Outline 1.5, Shadow 0.5 | Subtle, traditional movie-style subtitles |

### Highlight Colors (`--highlight-color`)

Supports named colors or any custom 6-digit hex code:

- `yellow` (Default: `&H0000FFFF&` / `#FFFF00`)
- `green` / `neon-green` (`&H0000FF66&` / `#66FF00`)
- `cyan` (`&H00FFFF00&` / `#00FFFF`)
- `orange` (`&H000088FF&` / `#FF8800`)
- `pink` / `magenta` (`&H00FF00FF&` / `#FF00FF`)
- `red` (`&H000000FF&` / `#0000FF`)
- `#RRGGBB` (Hex code automatically converted to ASS BGR format)

---

## Programmatic Usage (TypeScript / Node.js)

You can call the subtitle burner directly from backend services (e.g. after video stitching completes in `src/cron/worker.ts`):

```typescript
import { burnSubtitlesToVideo } from "./src/utils/subtitleBurner";

async function addSubtitles(stitchedVideoPath: string) {
  const result = await burnSubtitlesToVideo({
    videoPath: stitchedVideoPath,
    style: "youtube-box",
    highlightWords: true,
    highlightColor: "yellow",
    forceTranscribe: false, // Reuses existing .ass/.srt in same dir if present
  });

  console.log("Subtitled video generated:", result.outputVideoPath);
  console.log("Subtitles used:", result.subtitlesPath);
  console.log("Burn duration:", result.durationSec, "seconds");
}
```

### Options Object Reference (`BurnSubtitlesOptions`)

```typescript
export interface BurnSubtitlesOptions {
  videoPath: string;                      // Path to source video (required, untouched)
  subtitlesPath?: string;                 // Path to existing .srt, .ass, or .vtt (optional)
  outputPath?: string;                    // Custom destination file path (optional)
  suffix?: string;                        // Suffix if outputPath omitted (default: "_subtitled")
  style?: SubtitleStyleOptions | string;  // Style preset or custom style object
  highlightWords?: boolean;               // Word-by-word dynamic highlighting (default: true)
  highlightColor?: string;                // Highlight color name or hex (default: "yellow")
  forceTranscribe?: boolean;              // Ignore existing subtitle files on disk
  whisperModelName?: string;              // Whisper ONNX model (default: "Xenova/whisper-tiny")
  maxWordsPerCue?: number;                // Maximum words per subtitle cue (default: 7)
  maxDurationPerCue?: number;             // Maximum duration per subtitle cue (default: 3.5s)
}
```

---

## Technical Architecture & Guardrails

```mermaid
flowchart TD
    VideoInput["Source Video (Untouched)"] --> CheckSubs{"Subtitle file provided\nor found on disk?"}
    
    CheckSubs -- "No / --force" --> ExtractAudio["Extract 16kHz mono audio (-vn)"]
    ExtractAudio --> WhisperASR["Whisper ONNX Pipeline (chunk_length_s: 30, stride: 0)"]
    WhisperASR --> MonotonicFilter["Word Deduplication & Monotonic Sort"]
    MonotonicFilter --> SentenceChunker["Sentence Chunker (Max 7 words / 3.5s + Clamp)"]
    SentenceChunker --> WriteSRT["Generate .srt (Static Cues)"]
    SentenceChunker --> WriteASS["Generate .ass (Non-Overlapping Dynamic Highlights)"]
    
    CheckSubs -- "Yes" --> SubtitleFile["Existing Subtitle (.ass / .srt)"]
    WriteASS --> FFmpegBurn["FFmpeg libass Filter (-c:a copy / aac fallback)"]
    WriteSRT -.-> FFmpegBurn
    SubtitleFile --> FFmpegBurn
    
    FFmpegBurn --> OutputVideo["New Video: <basename>_subtitled.mp4"]
```

### 1. Windows Path Escaping for libass
FFmpeg's `subtitles` filter on Windows requires absolute paths with forward slashes and escaped drive colons (e.g. `E\:/Video creation/...`). The `escapeFilterPath()` helper handles this automatically to avoid libass parsing crashes.

### 2. Zero-Overlap ASS Invariant
To prevent double subtitles (where two captions stack vertically on screen), `generateAssContentWithWordHighlights` enforces a monotonic cursor:
$$\text{start}_k \ge \text{end}_{k-1} \quad \text{and} \quad \text{end}_k > \text{start}_k$$
Every dialogue slice has mutually exclusive time intervals.

### 3. Drift Elimination on Long Videos
By running Whisper with `stride_length_s: 0` and applying hallucination deduplication, timestamps never jump backwards and audio sync does not drift, maintaining sub-0.1s accuracy across 15+ minute videos.

---

## Verification & Testing

Run unit tests:
```bash
npx jest src/utils/subtitleBurner.test.ts
```

Run TypeScript and lint validation:
```bash
npx tsc --noEmit
npm run lint
```
