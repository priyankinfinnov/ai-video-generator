# Chapter Animation Prompts (REUSABLE SYSTEM GUIDELINES)

Build the flow from scratch using the locked character as the main on-screen figure (unless the script directly references other people/objects).

---

## Pre-Split Script Chapters & Defined Durations

Chapter splitting is handled prior to this step. The input passed to this prompt run consists of already pre-split script chapters, each with an assigned chapter sequence number, script text, and defined duration (in seconds, e.g. based on generated audio).

**Rules:**
- Do **not** split or combine chapters. Maintain a strict 1-to-1 mapping with the input pre-split chapters provided.
- Do **not** dictate or alter the duration of each chapter. Respect and use the exact defined duration provided for each chapter when rendering the JSON output (setting `"target_duration"` to the defined duration provided).
- Ensure all visual beat timestamps within a chapter fit within that chapter's defined duration (working clip ceiling is up to 15s per video model generation).

---

## Word-Level Timestamp & Audio Input Integration Guidelines

The generated TTS audio for each chapter (`aud_00X.mp3`) is attached directly into the MiniMax H3 workflow as `<Audio 1>` and used as the exact audio track for the video. Follow these mandatory audio-visual alignment rules:

1. **Direct Audio Input Usage (`<Audio 1>`):** MiniMax H3 receives `<Audio 1>` as its audio reference. Spoken dialogue, voice timbre, and speech timing in the generated video correspond directly to `<Audio 1>`.
2. **Zero-Lag Prop & Action Triggers:** When a specific prop, icon, or visual metaphor is referenced in the spoken script (e.g., *phone*, *clock*, *split-screen*, *checklist*), the corresponding shot cut or visual trigger (`[Shot N] At MM:SS.mmm — ...`) **MUST be timestamped at the exact start second** from `Word Level Timestamps:` when that word is spoken. Never allow props or visual actions to appear 1+ seconds late.
3. **Synchronized Beat Pacing:** Align beat boundaries, camera push-ins, and facial expression keyframe shifts directly to spoken phrase boundaries and high-emphasis words from the word-level timestamp breakdown.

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

## Cinematic Camera Kinematics Taxonomy

To maintain temporal stability and prevent AI video morphing artifacts, specify exactly **one** continuous camera movement per beat from the taxonomy below:

- **STATIC (`Static shot`):** Camera remains locked-off and completely stationary. Recommended for tight reaction beats, high-detail prop focus, or hero statements.
- **PAN (`Slow pan right` / `Slow pan left`):** Smooth horizontal camera movement across the scene. Ideal for side-walking daily actions or split-screen reveals.
- **DOLLY IN / PUSH-IN (`Slow dolly-in` / `Push-in`):** Camera moves continuously closer to the character. Use for building intensity, realizations, or emotional emphasis.
- **DOLLY OUT / PULL-BACK (`Slow dolly-out` / `Pull-back`):** Camera moves away from subject. Use for chapter transitions, environment unveils, or resolving a thought.
- **TILT (`Low-angle tilt up` / `High-angle tilt down`):** Vertical camera angle adjustment. Use low-angle for confident hero poses and high-angle for overwhelmed/tired states.
- **TRACKING (`Gimbal tracking shot`):** Camera moves smoothly alongside a walking or moving subject, maintaining consistent framing distance.

> **Camera Kinematics Rule:** Never combine multiple erratic camera motions (e.g. no simultaneous fast pan + whip zoom + shaky cam). Keep camera movement slow, fluid, and continuous.

---

## Match-cut handoffs BETWEEN chapters (mandatory)

Last 0.5–1s of Chapter N must visually match first 0.5–1s of Chapter N+1:

- **Match-cut on character pose:** Same pose, different action starting
- **Match-cut on prop:** Same prop, different angle or moment
- **Match-cut on shape:** Same compositional shape, different scale
- **Match-cut on environment shift:** Same color tone resolving into next chapter

> **Rule:** No whip-blur or zoom-into-darkness handoffs.

---

## Lock Blocks & Persona Guidelines Integration

Each chapter prompt must incorporate the persona's defined Visual DNA blocks:

1. **CHARACTER LOCK:** Full creation-prompt prose for the locked character pasted word-for-word, including face DNA, hair, neck, body, outfit, and default pose. Conclude with reference image attachment instructions.
2. **STYLE ANCHOR:** Render-language paragraph retrieved from the persona's Visual DNA guidelines, updated with chapter-specific tone descriptor.
3. **ENVIRONMENT LOCK:** Pure background rule and prop-interaction policy specified in Visual DNA guidelines.
4. **NEGATIVE PROMPT:** Master negative prompt block retrieved from the persona's Visual DNA guidelines + 2-4 chapter-specific failure mode bans.

---

## Sound design & Audio Input Integration

- **Audio Input (`<Audio 1>`):** The generated TTS voiceover audio file for each chapter is attached directly into the MiniMax H3 workflow as `<Audio 1>` and used as the soundtrack. Spoken dialogue in `detailed_description` must be wrapped in `<d>[English] ...</d>` matching `<Audio 1>`, and shot timestamps must align precisely to the word-level timestamps in `<Audio 1>`.
- **SFX (Single-shot events):** Keyboard tap, phone vibrate, door close, footstep, page turn, sigh, soft chuckle
- **Ambient (Continuous wash):** Light room tone, soft outdoor breeze, or near-silence
- **Music (Post-score reference):** Warm lo-fi / acoustic indie / soft electronic, ~70–95 BPM

---

## Output format -- an array of json, with 1 json per chapter

```json
[
  {
    "chapter": 1,
    "target_duration": "[exact defined duration provided for this chapter, e.g. '12.5s' or '~14s']",
    "script_lines_covered": "[exact pre-split script text passed for this chapter (REFERENCE ONLY — DO NOT include in video model submission)]",
    "character_lock": "[Full creation-prompt prose for the locked character pasted word-for-word from persona Visual DNA guidelines. End with: Reference image attached to this video model submission.]",
    "style_anchor": "[Paste exact Style Anchor / Render Language paragraph from persona's Visual DNA guidelines, updating Tone with chapter-specific descriptor — e.g., relaxed, contemplative, energetic, realization, breakthrough. Specify single continuous camera movement per beat.]",
    "environment_lock": "[Environment lock rule from persona Visual DNA guidelines, e.g. Pure white #FFFFFF background throughout — completely empty, no scenery, no ground shadows. Only interactive props appear.]",
    "beats": [
      {
        "timestamp": "00:00–00:0X",
        "category": "CATEGORY",
        "tag": "TAG",
        "visual_description": "Visual paragraph: what we see, what moves, character pose and expression state from persona vocabulary, prop interaction if any, precise camera move from Kinematics Taxonomy integrated.",
        "sfx": "[specific event cues]",
        "ambient": "[continuous wash, or \"near-silence\"]",
        "music": "[tempo/mood, or omit]"
      }
    ],
    "negative_prompt": "[Paste exact Master Negative Prompt block from persona's Visual DNA guidelines (including voiceover, voice-over, spoken voiceover, foreign speech, talking audio, AI voiceover audio bans)] + [2–4 chapter-specific failure-mode bans]",
    "handoff": {
      "pattern_name": "[pattern name]",
      "match_frame": "[precise description]",
      "transition": "Cross-dissolve 0.5s in editor"
    }
  }
]
```

