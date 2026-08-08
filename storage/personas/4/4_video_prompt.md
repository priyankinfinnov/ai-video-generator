# Chapter Animation Prompts (LOCKED v1.0 FORMAT)

Build the flow from scratch using the locked character as the only on-screen figure (unless the script directly references other people/objects).

---

## Pre-Split Script Chapters & Defined Durations

Chapter splitting is handled prior to this step. The input passed to this prompt run consists of already pre-split script chapters, each with an assigned chapter sequence number, script text, and defined duration (in seconds, e.g. based on generated audio).

**Rules:**
- Do **not** split or combine chapters. Maintain a strict 1-to-1 mapping with the input pre-split chapters provided.
- Do **not** dictate or alter the duration of each chapter. Respect and use the exact defined duration provided for each chapter when rendering the JSON output (setting `"target_duration"` to the defined duration provided).
- Ensure all visual beat timestamps within a chapter fit within that chapter's defined duration (working clip ceiling is up to 15s per video model generation).

---

## Beat density and rhythm WITHIN a chapter

Each chapter contains beats with mixed durations proportional to its defined duration (e.g. 4–6 beats for a ~14s chapter):

- **DAILY ACTION beats (~3–5s):** Character doing relatable everyday things (scrolling phone, sitting at desk, walking down street, lying in bed, drinking coffee)
- **HERO beats (~2–3s):** Character facing camera in confident standing pose, slight smile, addressing viewer directly
- **METAPHOR beats (~2–4s):** Visual metaphor for the script's concept (split-screen comparison, time-lapse, environmental shift, single-prop interaction)
- **REACTION beats (~1–2s):** Close-up on character's face showing eye/mouth state change (surprised, thinking, happy, etc. from the locked state vocabulary)

### Beat naming convention: `CATEGORY — TAG`

Useful categories:
- **HERO:** Full-body confident pose, character addressing viewer
- **DAILY:** Character in everyday relatable action
- **METAPHOR:** Visual metaphor beat
- **REACTION:** Close-up emotional state change
- **CLOSE-UP:** Tight crop on hands, an object, or part of the body
- **SPLIT:** Split-screen comparison
- **TIME-LAPSE:** Accelerated time across the frame
- **ENV-SHIFT:** Background tonal shift (light to dark to light, etc.)
- **POV:** First-person view (rare, use sparingly)

---

## Match-cut handoffs BETWEEN chapters (mandatory)

Last 0.5–1s of Chapter N must visually match first 0.5–1s of Chapter N+1:

- **Match-cut on character pose:** Same pose, different action starting
- **Match-cut on prop:** Same prop, different angle or moment
- **Match-cut on shape:** Same compositional shape, different scale
- **Match-cut on environment shift:** Same color tone resolving into next chapter

> **Rule:** No whip-blur or zoom-into-darkness handoffs.

---

## v1.0 LOCK BLOCKS — three locks per chapter

1. **CHARACTER LOCK (identical every chapter):** Full creation-prompt prose for the locked character from STATE 1 pasted verbatim, plus reference image filename `STICKMAN_ref.png` attached.
2. **STYLE ANCHOR (identical every chapter):** The render-language paragraph.
3. **ENVIRONMENT LOCK (identical every chapter):** The pure white background rule, prop-in-use-only rule.

---

## Sound design — split into three tracks

- **SFX (Single-shot events):** Keyboard tap, phone vibrate, door close, footstep, page turn, sigh, soft chuckle
- **Ambient (Continuous wash):** Light room tone, soft outdoor breeze, or near-silence
- **Music (Post-score reference):** Warm lo-fi / acoustic indie / soft electronic, ~70–95 BPM (lower than fitness — self-help pacing is calmer)

> **Important:** This engine renders SILENT visuals by default. Voiceover gets laid down in post (ElevenLabs or whatever TTS the user prefers) over the stitched chapters. Per-beat lines describe ONLY visuals — no `VO:` lines inside chapter prompts. If the user explicitly requests baked voiceover (video model native), add per-beat `VO:` lines using the absorbed channel voice — but warn about the voice-drift failure mode (voice can shift between independent chapter generations).

---

## Output format -- an array of json, with 1 json per chapter

```json
[
  {
    "chapter": 1,
    "target_duration": "[exact defined duration provided for this chapter, e.g. '12.5s' or '~14s']",
    "script_lines_covered": "[exact pre-split script text passed for this chapter (REFERENCE ONLY — DO NOT include in video model submission)]",
    "character_lock": "[Full creation-prompt prose from STATE 1, pasted word-for-word, including the locked face DNA, hair, neck, body, outfit, pose. End with: Reference image: STICKMAN_ref.png — attached to this video model submission.]",
    "style_anchor": "Stylized cartoon illustration animation with hybrid minimalist stick-figure face (oval head, two oval dot eyes, single-line smile, no nose, no brows) on fully illustrated cell-shaded cartoon body. Bold consistent black outlines (~3px) throughout — same weight on face and body. Cell-shaded coloring with one shadow tone per material, crisp white highlights. NO gradients, NO ambient occlusion. 16:9 horizontal, 1920×1080, 24fps. Tone: [chapter-specific descriptor — e.g., relaxed, contemplative, energetic, realization, breakthrough]. Slow continuous virtual-camera motion, one move per beat.",
    "environment_lock": "Pure white #FFFFFF background throughout — completely empty, no environment, no scenery, no shadows on the ground. Only props the character is actively interacting with appear in frame, rendered in the same cell-shaded cartoon style as the body.",
    "beats": [
      {
        "timestamp": "00:00–00:0X",
        "category": "CATEGORY",
        "tag": "TAG",
        "visual_description": "Visual paragraph: what we see, what moves, character pose and expression (specify eye/mouth state if not default), prop interaction if any, camera direction integrated.",
        "sfx": "[specific event cues]",
        "ambient": "[continuous wash, or \"near-silence\"]",
        "music": "[tempo/mood, or omit]"
      }
    ],
    "negative_prompt": "photorealistic, 3D render, anime face with full features, pupils inside eyes, white sclera visible, eyebrows, nose, ears visible, cheek lines, chin definition, lips, teeth in default smile, open mouth (unless beat specifies surprised state), inconsistent outline weight between face and body, sketchy linework, multiple primary characters, second figure (unless beat specifies), background scenery, walls, floor lines, ground shadows, gradient shading, soft shading, ambient occlusion, depth of field, watercolor, painterly style, character drift from STATE 1 reference DNA, text on screen, captions, UI elements, dialogue text, on-screen text, brand logos, watermarks. [+ 2–4 chapter-specific failure-mode bans]",
    "handoff": {
      "pattern_name": "[pattern name]",
      "match_frame": "[precise description]",
      "transition": "Cross-dissolve 0.5s in editor"
    }
  }
]
```
