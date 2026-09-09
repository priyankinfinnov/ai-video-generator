# Clean-Cut Dry Run: `videos/test-james-th/james-th-1m.mp4`

Summary of skills, tools, directories, and output files executed across the step-by-step clean-cut workflow.

---

## 1. Skills Used
* **`clean-cut`** ([SKILL.md](file:///e:/Video%20creation/.agents/skills/clean-cut/SKILL.md)): Step-1 audio/video cut pipeline, transcript-driven semantic trimming, A/V duration gating, and timing spine extraction.

---

## 2. Tools & Binaries Used
* **FFmpeg 6.1.1** ([ffmpeg.exe](file:///e:/Video%20creation/node_modules/ffmpeg-static/ffmpeg.exe) / `C:\Users\u\.cargo\bin\ffmpeg.exe`): Audio extraction, HW-accelerated NVENC encoding, CFR re-stamping, and container muxing.
* **FFprobe 6.1** (`C:\Users\u\.cargo\bin\ffprobe.exe`): Frame counts, stream durations, and A/V sync gating.
* **`tools/transcribe.py`**: AssemblyAI Universal-3.5 Pro verbatim transcription with word-level timestamps.
* **`tools/format_transcript.py`**: Segmented take formatter breaking on pauses > 0.8s with inline fillers.
* **`tools/cutlib.py`**: Shared audio analysis library (noise floor, RMS envelope probe, snap-to-audio tails, atom splitting).
* **`tools/analyze_cut.py`**: Pre-render QA analysis (hard entries, clipped tails, dead-air, and low-confidence tokens).
* **`tools/make_review.py`**: Markdown audit table generator comparing keeps vs cuts.
* **`tools/make_proxy.py`**: 720p concatenation proxy and timeline waveform generator.
* **`tools/render_cuts.py`**: Multi-segment NVENC video cutter, MPEG-TS intermediate concat, and sample-exact audio builder.
* **`tools/verify_cut.py`**: Render-side verification via secondary ASR diff (checks extra/missing words and A/V drift).
* **`tools/editor/server.py`**: Zero-dependency local web server hosting the interactive cut editor UI.

---

## 3. Directory Layout
* **Project Root**: `videos/test-james-th/`
* **Audio Staging**: `videos/test-james-th/work/audio/`
* **ASR Transcripts**: `videos/test-james-th/work/transcripts/`
* **Cut Analysis & Reports**: `videos/test-james-th/work/analysis/`
* **Editor Proxies**: `videos/test-james-th/work/editor/`
* **Segment Renders**: `videos/test-james-th/work/render/`
* **Final Deliverables**: `videos/test-james-th/output/`

---

## 4. Step-by-Step Execution & Output Files

| Step | Action | Tools Used | Output Files |
|---|---|---|---|
| **1. Audio Extraction** | Extracted 16 kHz mono audio from raw footage (`james-th-1m.mp4`, 67.87s) | FFmpeg | [`work/audio/james-th-1m.wav`](file:///e:/Video%20creation/videos/test-james-th/work/audio/james-th-1m.wav) |
| **2. Keyterms Draft** | Created project vocabulary bias file | Python / Text | [`work/keyterms.txt`](file:///e:/Video%20creation/videos/test-james-th/work/keyterms.txt) |
| **3. Raw Transcription** | Transcribed raw audio using AssemblyAI Universal-3.5 Pro (163 words) | `tools/transcribe.py` | [`work/transcripts/james-th-1m.json`](file:///e:/Video%20creation/videos/test-james-th/work/transcripts/james-th-1m.json) |
| **4. Readable Take View** | Formatted transcript into 12 pause-delimited segments with timestamps | `tools/format_transcript.py` | [`work/analysis/takes-james-th-1m.txt`](file:///e:/Video%20creation/videos/test-james-th/work/analysis/takes-james-th-1m.txt) |
| **5. Author Cuts Plan** | Analyzed audio and authored cut decision manifest (cut false starts `"Addy in."` and `"Hi."`, compressed dead air, set style parameters) | `tools/cutlib.py`, Python | [`work/analysis/cuts.json`](file:///e:/Video%20creation/videos/test-james-th/work/analysis/cuts.json) |
| **6. QA & Review Docs** | Checked audio onsets/tails and generated human-readable audit table | `tools/analyze_cut.py`, `tools/make_review.py` | [`work/analysis/qa-report.md`](file:///e:/Video%20creation/videos/test-james-th/work/analysis/qa-report.md), [`work/analysis/review.md`](file:///e:/Video%20creation/videos/test-james-th/work/analysis/review.md) |
| **7. Editor Proxy** | Built 720p proxy video and waveform image for interactive UI | `tools/make_proxy.py`, FFmpeg | [`work/editor/proxy.mp4`](file:///e:/Video%20creation/videos/test-james-th/work/editor/proxy.mp4), [`work/editor/waveform.png`](file:///e:/Video%20creation/videos/test-james-th/work/editor/waveform.png), [`work/editor/manifest.json`](file:///e:/Video%20creation/videos/test-james-th/work/editor/manifest.json) |
| **8. Preview Renders** | Rendered tight and natural 720p preview cuts with sample-exact audio alignment | `tools/render_cuts.py` | [`output/preview-tight.mp4`](file:///e:/Video%20creation/videos/test-james-th/output/preview-tight.mp4) (54.52s), [`output/preview-natural.mp4`](file:///e:/Video%20creation/videos/test-james-th/output/preview-natural.mp4) (55.20s) |
| **8.5. Render Verification** | Extracted preview audio, re-transcribed with ASR, diffed against planned tokens (0 extra, 0 missing, 0 heard differently) | FFmpeg, `tools/transcribe.py`, `tools/verify_cut.py` | [`work/audio/preview.wav`](file:///e:/Video%20creation/videos/test-james-th/work/audio/preview.wav), [`work/transcripts/preview.json`](file:///e:/Video%20creation/videos/test-james-th/work/transcripts/preview.json), [`work/analysis/verify-report.md`](file:///e:/Video%20creation/videos/test-james-th/work/analysis/verify-report.md) |
| **9. User Audit Gate** | Hosted local review server for interactive scrub and approval | `tools/editor/server.py` | Active on `http://localhost:8765` |
| **10. Final Master Renders** | Rendered 10-bit HEVC archival master, gated `v:0 == a:0` (54.520000s), and transcoded 8-bit CFR H.264 deliverable | `tools/render_cuts.py`, FFmpeg | [`output/master-tight.mp4`](file:///e:/Video%20creation/videos/test-james-th/output/master-tight.mp4), [`output/master-tight-h264.mp4`](file:///e:/Video%20creation/videos/test-james-th/output/master-tight-h264.mp4) |
| **11. Handoff Spine** | Extracted master audio, transcribed final cut, and normalized word timestamps in ms for visual beat syncing | FFmpeg, `tools/transcribe.py`, Python | [`work/audio/master.wav`](file:///e:/Video%20creation/videos/test-james-th/work/audio/master.wav), [`work/transcripts/master.json`](file:///e:/Video%20creation/videos/test-james-th/work/transcripts/master.json), [`work/edited-transcript.json`](file:///e:/Video%20creation/videos/test-james-th/work/edited-transcript.json) (159 words) |
