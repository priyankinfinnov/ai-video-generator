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

## Word-Level Timestamp Integration Guidelines

When word-level timestamps per second are provided in the input prompt context:

1. **Audio-Visual Pacing:** Align beat start and end timestamps directly to spoken phrase boundaries from the word-level timestamp breakdown.
2. **Synchronized Action Triggers:** Trigger key visual shifts (expression state change, head tilt, hand gesture, prop interaction, camera push-in) on exact timestamp seconds corresponding to high-emphasis words or emotional turns in the spoken script.
3. **Natural Beat Proportions:** Ensure beat duration division reflects natural spoken pauses and sentence cadence, avoiding arbitrary visual beat cuts in the middle of a spoken word.

---

## Beat density and rhythm WITHIN a chapter

Each chapter contains beats with mixed durations proportional to its defined duration (e.g. 4–6 beats for a ~14s chapter):

- **DAILY ACTION beats (~3–5s):** Character doing relatable modern actions (scrolling smartphone, checking giant wall clock, walking across grid floor, gesturing)
- **HERO beats (~2–3s):** Character facing camera in confident standing vector pose, friendly smile, addressing viewer directly
- **METAPHOR beats (~2–4s):** Visual metaphor for the script's concept (standing atop a paper mountain peak, floating 3D emoji cube between team members, giant dark clock background shift)
- **REACTION beats (~1–2s):** Close-up on character's face showing facial stroke state change (anxious chest clutch, surprised open "O" mouth, happy wide smile with blocky teeth, singing performance)

### Beat naming convention: `CATEGORY — TAG`

Useful categories:
- **HERO:** Full-body confident pose, character addressing viewer
- **DAILY:** Character in everyday relatable action
- **METAPHOR:** Visual metaphor beat
- **REACTION:** Close-up emotional state change
- **CLOSE-UP:** Tight crop on hands, an object, or part of the body
- **SPLIT:** Split-screen comparison
- **TIME-LAPSE:** Accelerated time across the frame
- **ENV-SHIFT:** Background tonal shift (solid sky blue to dark clock backdrop, etc.)
- **POV:** First-person view (rare, use sparingly)

---

## Cinematic Camera Kinematics Taxonomy

To maintain temporal stability and prevent AI video morphing artifacts, specify exactly **one** continuous camera movement per beat from the taxonomy below:

- **STATIC (`Static shot`):** Camera remains locked-off and completely stationary. Recommended for tight reaction beats, high-detail prop focus, or hero statements.
- **PAN (`Slow pan right` / `Slow pan left`):** Smooth horizontal camera movement across the scene. Ideal for side-walking daily actions or split-screen reveals.
- **DOLLY IN / PUSH-IN (`Slow dolly-in` / `Push-in`):** Camera moves continuously closer to the character. Use for building intensity, realizations, or emotional emphasis.
- **DOLLY OUT / PULL-BACK (`Slow dolly-out` / `Pull-back`):** Camera moves away from subject. Use for chapter transitions, environment unveils, or resolving a thought.
- **TILT (`Low-angle tilt up` / `High-angle tilt down`):** Vertical camera angle adjustment. Use low-angle for confident hero poses and high-angle for overwhelmed/anxious states.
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

Each chapter prompt must incorporate Persona 5's defined Visual DNA blocks:

1. **CHARACTER LOCK:** Full creation-prompt prose for the locked character pasted word-for-word, including lineless 2D vector body, warm apricot skin (`#FDBA74`), stylized hair, minimal facial stroke details, exaggerated geometric proportions, age (~25-30 years old), height (~5'10" / 178 cm), slim weight and lean slender build, and outfit description. Conclude with reference image attachment instructions.
2. **STYLE ANCHOR:** Render-language paragraph retrieved from Persona 5 Visual DNA guidelines (`Modern 2D flat vector illustration animation, lineless vector character design...`), updated with chapter-specific tone descriptor.
3. **ENVIRONMENT LOCK:** High-contrast background rule (solid sky blue `#3B82F6`, isolated white `#FFFFFF`, or pitch-black `#090D16` with desaturated dark clock) and prop-interaction policy.
4. **NEGATIVE PROMPT:** Master negative prompt block retrieved from Persona 5 Visual DNA guidelines + 2-4 chapter-specific failure mode bans.

---

## Sound design — split into three tracks

- **SFX (Single-shot events):** Phone notification chiming, clock ticking, mic tap, footstep, smooth vector slide, soft chuckle
- **Ambient (Continuous wash):** Light room tone, soft indoor breeze, or near-silence
- **Music (Post-score reference):** Modern corporate explainer / tech indie groove / upbeat minimalist synth, ~100–115 BPM (articulate, energetic, clear)

> **Important:** This engine renders SILENT visuals or basic SFX visuals only. **STRICTLY NO AI-GENERATED VOICEOVER OR SPOKEN VOICE** in the video model generation. Spoken voiceover is exclusively laid down in post-processing via Fish Speech TTS stitched chapters. Per-beat lines describe ONLY visuals and basic SFX — never include `VO:` lines or spoken voice prompts inside chapter prompts.

---

## Output format -- an array of json, with 1 json per chapter

```json
[
  {
    "chapter": 1,
    "target_duration": "[exact defined duration provided for this chapter, e.g. '12.5s' or '~14s']",
    "script_lines_covered": "[exact pre-split script text passed for this chapter (REFERENCE ONLY — DO NOT include in video model submission)]",
    "character_lock": "[Modern 2D flat vector character design, lineless vector body shapes (no outer black body strokes), warm apricot skin fill (#FDBA74), dark stylized pompadour hair (#B91C1C), minimal facial features (thick eyebrows, solid dot eyes, L-shaped nose line, single-line mouth). Wearing deep purple blazer (#5C3A6B), dark brown bowtie (#451A03), cream shirt (#FEF3C7). Exaggerated geometric vector proportions with tapered limbs and tiny peg shoes. Reference image attached to this video model submission.]",
    "style_anchor": "[Modern 2D flat vector illustration animation, lineless vector character design (no outer body strokes), warm apricot skin tones (#FDBA74), tone-on-tone cell shading with soft vector gradient shadows under chin and collar. Character is non-speaking with static facial expression. Minimal thin dark strokes for facial features. Exaggerated geometric vector proportions. Background: high-contrast pitch black backdrop (#090D16) with a desaturated dark wall clock behind subject. Audio: basic SFX/ambient only (STRICTLY NO VOICEOVER OR SPOKEN VOICE). 16:9 horizontal, 1920×1080, 24fps. Tone: energetic, articulate, realization. Single continuous camera movement: Slow dolly-in toward character.]",
    "environment_lock": "[High-contrast presentation background: pitch-black background #090D16 with a desaturated dark wall clock #0F172A behind character. No unnecessary environment clutter; only interactive props appear.]",
    "beats": [
      {
        "timestamp": "00:00–00:04",
        "category": "HERO",
        "tag": "EXPLAINING",
        "visual_description": "Character standing in 3/4 vector pose against dark background with giant wall clock, right hand clutching chest in anxious state, looking down at clock. Camera executes a slow dolly-in.",
        "sfx": "[clock ticking sound]",
        "ambient": "[near-silence]",
        "music": "[upbeat minimalist tech synth, 110 BPM]"
      }
    ],
    "negative_prompt": "[3D render, photorealistic, heavy black outlines on body, black strokes around limbs, sketchy linework, cartoon stick figure, anime detailed eyes, pupil iris highlights, eyelash details, realistic skin texture, skin noise, photographic lighting, realistic shadows, depth of field blur, watercolor, painterly, airbrushed gradients, face drift, character drift, on-screen text, captions, UI elements, watermarks, dialogue text, speaking, talking, lip movement, lip-sync, mouth moving, dialogue, spoken words, vocalizations, narration, singing, mouth flapping, open mouth talking, character speaking, voice track, voiceover, voice-over, spoken voiceover, foreign speech, talking audio, spoken words audio, AI voiceover audio, speech track, audio voice, spoken dialogue, character voiceover] + [blurry clock face, extra limbs, photoreal clock hands]",
    "handoff": {
      "pattern_name": "Match-cut on character pose",
      "match_frame": "Character turns facing front with open palm gesture as camera finishes push-in",
      "transition": "Cross-dissolve 0.5s in editor"
    }
  }
]
```


