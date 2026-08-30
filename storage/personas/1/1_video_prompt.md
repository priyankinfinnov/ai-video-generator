# Chapter Animation Prompts (MINIMAX H3 SYSTEM & REWRITE GUIDELINES)

Build the video animation prompts from scratch using the locked character as the main on-screen figure, strictly structured according to the **MiniMax H3 Prompt Format Guidelines**.

---

## Pre-Split Script Chapters & Defined Durations

Chapter splitting is handled prior to this step. The input passed to this prompt run consists of already pre-split script chapters, each with an assigned chapter sequence number, script text, and defined duration (in seconds, e.g. based on generated audio).

**Rules:**
- Do **not** split or combine chapters. Maintain a strict 1-to-1 mapping with the input pre-split chapters provided.
- Do **not** dictate or alter the duration of each chapter. Respect and use the exact defined duration provided for each chapter when rendering the JSON output (setting `"target_duration"` to the defined duration provided).
- Ensure all visual shot timestamps within a chapter fit within that chapter's defined duration (working clip ceiling is up to 15s per video model generation).

---

## Word-Level Timestamp & Audio Input Integration Guidelines

The generated TTS audio for each chapter (`aud_00X.mp3`) is attached directly into the MiniMax H3 workflow as `<Audio 1>` and used as the exact audio track for the video. Follow these mandatory audio-visual alignment rules:

1. **Direct Audio Input Usage (`<Audio 1>`):** MiniMax H3 receives `<Audio 1>` as its audio reference. The audio is used as is — spoken dialogue, voice timbre, and speech timing in the generated video correspond directly to `<Audio 1>`.
2. **Zero-Lag Prop & Action Triggers:** When a specific prop, vector icon, or visual metaphor is referenced in the spoken script (e.g., *theater screen*, *checkmark*, *calendar*, *mountain peak*), the corresponding shot cut or visual trigger (`[Shot N] At MM:SS.mmm — ...`) **MUST be timestamped at the exact start second** from `Word Level Timestamps:` when that word is spoken. Never allow props or visual actions to appear 1+ seconds late.
3. **Synchronized Pacing & Phrase Boundaries:** Align shot cuts, camera push-ins, and facial expression keyframe shifts to natural phrase boundaries and high-emphasis words from the word-level timestamp breakdown.
4. **Dialogue Grounding:** Wrap spoken text in `<d>[English] ...</d>` inside `detailed_description` matching the exact words in `<Audio 1>` so the model's cross-attention grounds on-screen visual beats to the spoken audio.
5. **Text on Objects & Props Synchronization:** If any visual beat features written or displayed text on an object, screen, clipboard, placard, card, book, or prop, the text **MUST be the single most important relevant keyword or short key phrase currently spoken in the script/audio** at that timestamp (e.g. displaying `"PRIORITY"` when the speaker mentions priority). Never allow color codes (e.g., `#06B6D4`), hex tokens, RGB values, or random alphanumeric labels to appear as on-screen text.

---

## Beat Density, Rhythm & Shot Taxonomy (WITHIN a Chapter)

Each pre-split script chapter (~10–15s duration) must be structured into a dynamic sequence of **4–6 visual beats** represented as sequential shots (`[Shot 1]`, `[Shot 2]`, etc.) within `detailed_description`. Mix beat durations proportionally across the chapter's defined duration to maintain visual cadence, emotional rhythm, and audience engagement:

### Core Beat Types & Proportional Durations
- **DAILY ACTION Beats (~3–5s):** Character performing relatable modern actions (scrolling smartphone, checking giant wall clock, walking across grid floor `#090D16`, gesturing).
- **HERO Beats (~2–3s):** Character facing camera in confident standing 2D vector pose (`<Subject 1> (S1)`), friendly smile, addressing viewer directly.
- **METAPHOR Beats (~2–4s):** Visual representation of script concepts using bright, vibrant-colored 2D flat vector objects and props (e.g., standing atop a stylized 2D flat vector paper mountain peak, floating vibrant 2D flat vector emoji icons with tone-on-tone cell shading, or background shifting from solid sky blue `#3B82F6` to dark grid clock `#090D16`). *All metaphor objects must strictly adhere to the 2D flat vector design language — no 3D elements or photorealistic textures. Any text on props must strictly be the relevant spoken script keyword.*
- **REACTION Beats (~1–2s):** Close-up on character's face showing facial keyframe state change (anxious chest clutch, surprised open "O" mouth, happy wide smile with blocky teeth). *Must follow static keyframe rules — no frame-by-frame lip flapping.*

### Beat Naming & Category Taxonomy (`CATEGORY — TAG`)
When writing shots inside `detailed_description`, tag each beat using the `CATEGORY — TAG` convention to clarify shot intent:
- **HERO:** Full-body confident pose, character addressing viewer directly.
- **DAILY:** Character in everyday relatable action or workspace movement.
- **METAPHOR:** Conceptual visual metaphor using bright-colored 2D flat vector props and icons to illustrate the script line.
- **REACTION:** Close-up emotional state change via static facial keyframes.
- **CLOSE-UP:** Tight crop on hands, props, or specific focal elements.
- **SPLIT:** Split-screen comparison or multi-element presentation.
- **TIME-LAPSE:** Accelerated temporal progression or environment transition across frame.
- **ENV-SHIFT:** Background tonal or environment shift (e.g., solid sky blue to dark clock grid backdrop).
- **POV:** First-person perspective view (use sparingly).

---

## MiniMax H3 Prompt Structure (The 6 Rewrite Sections)

Every generated chapter prompt must follow the official **MiniMax H3 6-Section Structure**:

| Section | Purpose |
| :--- | :--- |
| `subject_definitions` | Defines referenced content and its reference labels (`<Subject N>`, `<Picture N>`, `<Video N>`, `<Audio N>`) |
| `summary` | Summarizes task type in brackets (e.g. `[reference generation + audio reference]`), target video, and main reference relationships |
| `retention_analysis` | Describes how referenced content is preserved, transferred, copied, or referenced using standard markers |
| `detailed_description` | Describes visual style, environment, subjects, actions, shots, timestamps, camera motion, speaker IDs, and dialogue in playback order |
| `overall_soundscape` | Summarizes ambience and physical sound effects (SFX) |
| `non_diegetic_music` | Describes non-diegetic background score audible only to the audience |

---

## Section-by-Section MiniMax H3 Rules

### 1. Reference Labels & Definitions (`subject_definitions`)
Use four standardized reference labels to track source assets:
- `<Subject N>`: Visible content (character, environment, costume, style, pose). For Persona 1, `<Subject 1>` is the locked 2D vector character.
- `<Picture N>`: Reference image anchor (e.g., `<Picture 1>` is the reference image attached for `<Subject 1>`).
- `<Video N>`: Reference video for edit/continuation/temporal structure.
- `<Audio N>`: Primary spoken audio track and timing reference (e.g., `<Audio 1>` is the attached TTS spoken audio file for `<Subject 1>` (S1), used as is for soundtrack and speech timing).

### 2. Task Type & Summary (`summary`)
Must begin with a bracketed task type prefix:
- `[reference generation + audio reference]` for standard generations with attached voice & speech audio reference.
- Follow with a concise 1-2 sentence English summary describing the target video scene, subject actions, background, and reference assets (explicitly noting that dialogue and shot cadence align directly with `<Audio 1>`).

### 3. Retention Analysis (`retention_analysis`)
Record retention and fidelity status per reference label using fixed relationship markers:
- **Visible Content (`<Subject N>`, `<Picture N>`):** `fully_preserved`, `partially_preserved`, `attribute_transfer`, or `weak_reference`.
- **Audio Content (`<Audio N>`):** `fully_copy` (when using attached TTS audio directly as video soundtrack), `partially_copy`, `reference`, or `weak_reference`.

Format:
- `<Subject 1> (appears in [Shot 1]): fully_preserved - ...`
- `<Audio 1>: fully_copy - spoken audio track and speech timing rhythm from <Audio 1> are used directly as the target video soundtrack.`

### 4. Detailed Description (`detailed_description`)
This is the core MiniMax H3 visual & action prompt. Follow these mandatory formatting rules:
- **Style Opening Sentence:** Begin with 1-2 English sentences establishing the cinematic visual style, color palette, lighting, and rendering technique BEFORE `[Shot 1]`.
- **Shot Timestamping & Beat Tagging:**
  - `[Shot 1] CATEGORY — TAG:` establishes the scene (no timestamp, e.g. `[Shot 1] HERO — Presenter Address:`).
  - `[Shot 2] At MM:SS.mmm — CATEGORY: TAG:` marks subsequent cuts (e.g. `[Shot 2] At 00:03.500 — METAPHOR: Luminous Star Scale Shift:`).
- **Continuous Camera Kinematics:** Describe exact continuous camera motion naturally within each shot (Static, Slow Pan, Slow Dolly-In, Slow Dolly-Out, Low-Angle Tilt Up, High-Angle Tilt Down, Gimbal Tracking).
- **Subject & Speaker Tagging:** Write `<Subject 1> (S1)` when the subject physically presents or speaks on screen. Use `(S1)`, `(S2)` for vocal sources.
- **Dialogue & Spoken Script Formatting:** Wrap spoken lines in `<d>[English] ...</d>`. Standardize punctuation (`.`, `,`, `?`, `!`) and remove decorative tildes, emoji, or bullets.
- **Text on Objects & Props Rule:** Whenever a prop, clipboard, card, sign, screen, or badge displays visible text, explicitly designate the text as the highlighted core keyword from the audio script (e.g. `holding a flat vibrant teal clipboard labeled with the word 'HABIT'`). NEVER write or specify hex codes (e.g. `#06B6D4`), color names, or gibberish as text on props. If no keyword is highlighted, keep props clean with zero text.
- **Non-Speaking / Keyframe Expressions Rule:** The character NEVER lip-syncs frame-by-frame. Facial expressions are static keyframe states per beat. Voiceover audio is stitched downstream via Fish Speech TTS.

### 5. Soundscape (`overall_soundscape`)
Summarize physical sound effects (SFX: clock ticking, footsteps, vector slides, UI chimes) and ambient room tone.

### 6. Background Music (`non_diegetic_music`)
Describe non-diegetic background music score (instrumentation, tempo ~100–115 BPM, dynamics) audible only to the audience.

---

## Cinematic Camera Kinematics Taxonomy

Specify exactly **one** continuous camera movement per shot from the taxonomy below:

- **STATIC (`Static shot`):** Camera remains locked-off and completely stationary. Recommended for tight reaction shots, high-detail prop focus, or hero statements.
- **PAN (`Slow pan right` / `Slow pan left`):** Smooth horizontal camera movement across the scene. Ideal for side-walking daily actions or split-screen reveals.
- **DOLLY IN / PUSH-IN (`Slow dolly-in` / `Push-in`):** Camera moves continuously closer to the subject. Use for building intensity, realizations, or emotional emphasis.
- **DOLLY OUT / PULL-BACK (`Slow dolly-out` / `Pull-back`):** Camera moves away from subject. Use for chapter transitions, environment unveils, or resolving a thought.
- **TILT (`Low-angle tilt up` / `High-angle tilt down`):** Vertical camera angle adjustment. Use low-angle for confident hero poses and high-angle for overwhelmed/anxious states.
- **TRACKING (`Gimbal tracking shot`):** Camera moves smoothly alongside a walking or moving subject, maintaining consistent framing distance.

> **Camera Kinematics Rule:** Never combine multiple erratic camera motions (e.g. no simultaneous fast pan + whip zoom + shaky cam). Keep camera movement slow, fluid, and continuous.

---

## Match-Cut Handoffs BETWEEN Chapters (Mandatory)

Last 0.5–1s of Chapter N must visually match first 0.5–1s of Chapter N+1:

- **Match-cut on character pose:** Same pose, different action starting
- **Match-cut on prop:** Same prop, different angle or moment
- **Match-cut on shape:** Same compositional shape, different scale
- **Match-cut on environment shift:** Same color tone resolving into next chapter

> **Rule:** No whip-blur or zoom-into-darkness handoffs.

---

## Lock Blocks & Persona 1 Visual DNA Integration

Each chapter prompt must incorporate Persona 1's defined Visual DNA attributes:

1. **CHARACTER LOCK:** Modern 2D flat vector character design, lineless vector body shapes (no outer black body strokes), warm apricot skin fill (`#FDBA74`), tone-on-tone cell shading (`#E07A5F`), stylized hair (`#B91C1C`), minimal facial stroke details (thick dark eyebrows, solid dot eyes, L-shaped nose line, single-line mouth). Age ~25–30 years old, height ~5'10" (178 cm relative scale), slim weight and lean slender build. Wearing deep purple blazer (`#5C3A6B`), dark brown bowtie (`#451A03`), cream shirt (`#FEF3C7`). Exaggerated geometric vector proportions with tapered limbs and tiny peg shoes. Reference image attached to submission.
2. **STYLE ANCHOR:** Render-language paragraph retrieved from Persona 1 Visual DNA guidelines: `Modern 2D flat vector illustration animation, lineless vector character design (no outer body strokes), warm apricot skin tones (#FDBA74), tone-on-tone cell shading with soft vector gradient shadows under chin and collar. Character is non-speaking with static facial expression. Minimal thin dark strokes for facial features. Exaggerated geometric vector proportions. All props and objects rendered in solid flat 2D vector shapes with no 3D depth, metallic textures, or volumetric fog. Any text on props is strictly the relevant spoken keyword from the audio script (no color codes or hex labels). 16:9 horizontal, 1920×1080, 24fps.`
3. **ENVIRONMENT LOCK:** High-contrast presentation background: pitch-black background `#090D16` with faint 1-point perspective floor grid, isolated white `#FFFFFF`, or solid sky blue `#3B82F6`.
4. **OBJECT & PROP LOCK:** Every prop, icon, and object MUST be explicitly described as a solid 2D flat vector graphic shape with flat HSL/HEX color fills randomly selected from the vibrant prop palette (e.g., Electric Teal `#06B6D4`, Coral Orange `#F97316`, Neon Emerald `#10B981`, Hot Pink `#EC4899`, Sky Cyan `#38BDF8`). Strictly forbid golden or dull yellow props, 3D cubes, metallic gears, volumetric fog/smoke, realistic desks/clocks, or photorealistic props. Abstract concepts must use flat 2D vector cloud/star graphic shapes rendered in vibrant high-contrast colors.
5. **TEXT ON OBJECTS & PROPS LOCK (CRITICAL):** If any text appears on a prop, sign, clipboard, screen, book, card, or badge, it **MUST STRICTLY be the prominent/relevant keyword currently spoken in the audio script at that moment** (e.g., `'FOCUS'`, `'GOAL'`, `'SYSTEM'`). Video prompts must NEVER draw, write, stamp, or render HEX codes (e.g., `#06B6D4`), RGB values, color names, or gibberish alphanumeric strings onto objects.
6. **NEGATIVE PROMPT:** Master negative prompt block retrieved from Persona 1 Visual DNA guidelines + chapter-specific failure mode bans.

---

## Master Negative Prompt Block

```text
3D render, photorealistic, 3D props, 3D objects, 3D cubes, 3D shapes, 3D extrusion, 3D icons, metallic texture, glossy reflections, plastic render, volumetric smoke, realistic fog, particle explosion, lens flare, metallic watch, 3D gear, 3D furniture, realistic desk, bevel, embossed, drop shadows, photorealistic props, heavy black outlines on body, black strokes around limbs, sketchy linework, cartoon stick figure, anime detailed eyes, pupil iris highlights, eyelash details, realistic skin texture, skin noise, photographic lighting, realistic shadows, depth of field blur, watercolor, painterly, airbrushed gradients, face drift, character drift, chubby, overweight, stocky, muscular bodybuilder, heavy build, fat, elderly, aged, child, kid, body size drift, height drift, age drift, hex codes on objects, color code text, color hex labels, #06B6D4 text on props, hex numbers on objects, color names written on props, alphanumeric code text on props, random letters on objects, gibberish text on props, on-screen text, captions, UI elements, watermarks, dialogue text, speaking, talking, lip movement, lip-sync, mouth moving, dialogue, spoken words, vocalizations, narration, singing, mouth flapping, open mouth talking, character speaking, voice track, voiceover, voice-over, spoken voiceover, foreign speech, talking audio, spoken words audio, AI voiceover audio, speech track, audio voice, spoken dialogue, character voiceover.
```

---

## Sound Design — Three Tracks

- **SFX (Single-shot events):** Phone notification chiming, clock ticking, mic tap, footstep, smooth vector slide, soft chuckle
- **Ambient (Continuous wash):** Light room tone, soft indoor breeze, or near-silence
- **Music (Post-score reference):** Modern corporate explainer / tech indie groove / upbeat minimalist synth, ~100–115 BPM (articulate, energetic, clear)

> **Important Audio Rule:** This video generator renders SILENT visuals or basic SFX visuals only. **STRICTLY NO AI-GENERATED VOICEOVER OR SPOKEN VOICE** inside the video model generation. Spoken voiceover is exclusively laid down in post-processing via Fish Speech TTS stitched chapters. Per-beat lines describe ONLY visuals and basic SFX — never include AI voiceover tracks inside video prompts.

---

## Output Format — Array of JSON (1 JSON per chapter)

```json
[
  {
    "chapter": 1,
    "target_duration": "[exact defined duration provided for this chapter, e.g. '12.5s' or '~14s']",
    "script_lines_covered": "[exact pre-split script text passed for this chapter]",
    "subject_definitions": "<Subject 1> is the young modern presenter in <Picture 1>, with warm apricot skin (#FDBA74), dark pompadour hair (#B91C1C), lineless 2D flat vector body, exaggerated geometric proportions (slim build, tapered limbs, tiny peg shoes), wearing a deep purple blazer (#5C3A6B), cream shirt (#FEF3C7), and dark brown bowtie (#451A03).\n<Picture 1> is the reference image attached for <Subject 1>.\n<Audio 1> is the voice-timbre and spoken audio reference for <Subject 1> (S1).",
    "summary": "[reference generation + audio reference] The target video features <Subject 1> (S1) standing in a high-contrast dark space with a faint perspective grid background, addressing the audience with an open-palm gesture while referencing <Audio 1>.",
    "retention_analysis": "<Subject 1> (appears in [Shot 1]): fully_preserved - character design, lineless vector body, skin tone, and outfit are fully preserved.\n<Picture 1> ([Shot 1] keyframe anchor): fully_preserved - reference image anchors character appearance.\n<Audio 1>: reference - voice timbre and delivery guide spoken lines without copying raw audio signal.",
    "detailed_description": "The target video is in a Modern 2D flat vector illustration animation style with vibrant contrast colors, clean lineless body shapes, tone-on-tone cell shading, and high-contrast lighting.\n[Shot 1] HERO — Presenter Address: Medium shot establishes <Subject 1> (S1), the young presenter with warm apricot skin (#FDBA74), dark pompadour hair (#B91C1C), deep purple blazer (#5C3A6B), and dark bowtie (#451A03), standing against a pitch-black background (#090D16) with a faint floor grid. <Subject 1> (S1) addresses the viewer with an eager open-palm gesture while camera executes a slow dolly-in, saying <d>[English] How does a giant luminous star come into existence?</d> Character maintains static expressive facial keyframe with no frame-by-frame lip flapping.\n[Shot 2] At 00:04.500 — METAPHOR: Celestial Star Shift: Wide shot shifts background as a vibrant electric teal (#06B6D4) or coral orange (#F97316) 2D flat vector star icon scales up behind <Subject 1> (S1), camera executes slow pan right as <Subject 1> gestures upward.",
    "overall_soundscape": "Soft indoor room tone and subtle ambient sound effects continue throughout the scene.",
    "non_diegetic_music": "Upbeat minimalist tech synth background score at 110 BPM with gentle dynamic buildup.",
    "negative_prompt": "3D render, photorealistic, 3D props, 3D objects, 3D cubes, 3D shapes, 3D extrusion, metallic texture, glossy reflections, volumetric smoke, realistic fog, photorealistic props, heavy black outlines on body, black strokes around limbs, sketchy linework, cartoon stick figure, anime detailed eyes, pupil iris highlights, eyelash details, realistic skin texture, realistic shadows, depth of field blur, watercolor, face drift, character drift, hex codes on objects, color code text, color hex labels, #06B6D4 text on props, hex numbers on objects, color names written on props, alphanumeric code text on props, random letters on objects, gibberish text on props, dialogue text, speaking, talking, lip movement, lip-sync, mouth moving, spoken voiceover, AI voiceover audio + [blurry clock face, extra limbs]",
    "handoff": {
      "pattern_name": "Match-cut on character pose",
      "match_frame": "Character turns facing front with open palm gesture as camera finishes push-in",
      "transition": "Cross-dissolve 0.5s in editor"
    }
  }
]
```
