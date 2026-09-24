# YouTube-Style Video Subtitle Burner CLI

Full feature documentation, styling presets, programmatic API reference, and architecture details are documented in:

👉 **[Subtitle Burner Documentation (`src/utils/subtitleBurner.md`)](file:///e:/Video%20creation/src/utils/subtitleBurner.md)**

---

## Quick Reference

### Command Syntax

```bash
# Auto-transcribe video & burn dynamic word-highlight subtitles:
npx tsx scripts/burn_subtitles.ts <path-to-video> [options]
```

### Popular Examples

```bash
# 1. YouTube boxed style with vibrant yellow highlight (recommended):
npx tsx scripts/burn_subtitles.ts "storage/assets/project_59/stitched_video_1440p.mp4" --style youtube-box --highlight-color yellow

# 2. Force fresh Whisper re-transcription (ignores existing .ass/.srt files):
npx tsx scripts/burn_subtitles.ts "storage/assets/project_59/stitched_video_1440p.mp4" --style youtube-box --highlight-color yellow --force

# 3. Electric green highlight with punchy TikTok style:
npx tsx scripts/burn_subtitles.ts "storage/assets/project_59/stitched_video_1440p.mp4" --style tiktok --highlight-color green

# 4. Vertical 9:16 Shorts with safe-zone subtitles (clears bottom UI):
npx tsx scripts/burn_subtitles.ts "storage/assets/project_81/shorts/clip_1_raw_9x16.mp4" --aspect-ratio 9:16 --style shorts-box

# 5. Burn using existing subtitle file (skips Whisper):
npx tsx scripts/burn_subtitles.ts "storage/assets/project_59/stitched_video_1440p.mp4" --subtitles "subtitles.srt"

# 6. Burn static subtitles without per-word highlight:
npx tsx scripts/burn_subtitles.ts "storage/assets/project_75/stitched_video_1440p.mp4" --no-highlight --style youtube-box
```

### Summary of CLI Options

| Flag | Shorthand | Description | Default |
| :--- | :--- | :--- | :--- |
| `--subtitles` | `-s` | Path to existing `.srt`, `.ass`, or `.vtt` file. | Auto-transcribes with Whisper if omitted |
| `--output` | `-o` | Custom output path for subtitled video. | `<basename>_subtitled.<ext>` in same folder |
| `--style` | | Style preset: `youtube`, `youtube-box`, `yellow`, `tiktok`, `classic`, `shorts-box`, `shorts-yellow`, `shorts-clean`. | `youtube` (or `shorts-box` for 9:16) |
| `--aspect-ratio` | `--ar` | Target aspect ratio: `16:9` or `9:16` (sets 1080x1920 canvas). | `16:9` |
| `--margin-v` | | Vertical margin in pixels from bottom (safe zone). | `65` (16:9) / `440` (9:16) |
| `--max-words` | | Max words per subtitle cue. | `7` (16:9) / `4` (9:16) |
| `--max-duration`| | Max duration per subtitle cue in seconds. | `3.5` (16:9) / `2.2` (9:16) |
| `--highlight-color`| | Spoken word highlight: `yellow`, `green`, `cyan`, `orange`, `pink`, `#RRGGBB`. | `yellow` |
| `--force` | `-f` | Force re-transcription with Whisper even if `.ass`/`.srt` exists. | `false` |
| `--highlight` | | Enable dynamic per-word highlighting. | `true` |
| `--no-highlight` | | Disable dynamic word highlighting (static cues). | `false` |
| `--font-size` | | Override font size. | `22` (SRT) / `48` (ASS) / `52` (9:16) |
| `--font-name` | | Override font family name. | `Arial` |
| `--model` | | Whisper ONNX model for transcription. | `Xenova/whisper-tiny` |
| `--crf` | | Video encoding CRF (0-51, lower is higher quality). | `18` |

