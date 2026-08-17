# Visual DNA (very critical)

Every visual in this channel follows a specific render language built around ONE consistent character placed on a pure white background with only the relevant props/environment visible when directly relevant to the beat.

---

## Character DNA (locked across every generation — only gender + outfit vary)

The character is a hybrid: a minimalist stick-figure face on a fully illustrated cell-shaded body.

### Locked attributes that DO NOT change between gender/outfit variants:

- **Head shape:** Perfect oval, slightly taller than wide. Pure white fill, bold black outline (~3–4px). NO pupils inside the eyes, NO whites of eyes, NO nose, NO eyebrows, NO ears visible, NO cheek lines, NO chin definition. Just a clean oval.
- **Eyes:** Two solid black vertical ovals (almond-shaped dots), small, evenly spaced, placed in the upper-middle third of the face. Always identical in size and shape. NO pupils, NO highlights inside the eyes, NO eyelashes.
- **Mouth:** A single thin black curved line — slight upturn for the default friendly smile. NO teeth, NO lips, NO open mouth in default state. **CRITICAL:** Character NEVER speaks, NEVER moves lips, NEVER mouths words, and NEVER has open-mouth talking animations. NO lip sync.
- **Neck:** A single thin black vertical line (~3px stroke) connecting the head to the body collar. This is the "stick" element — the only stickman-style line in the design. NO skin tones, NO flesh coloring, NO anatomical neck shading — the neck space is pure white `#FFFFFF` background.
- **Body & Hands:** Fully illustrated cartoon body — stylized but not super-deformed. Realistic-ish proportions, slightly elongated limbs, visible hands, shoes on feet. Cell-shaded with bold black outlines (~3px). **CRITICAL:** Hands and any exposed skin fill MUST be pure white `#FFFFFF` (matching the head face fill). NO flesh tones, NO peach, beige, tan, or brown skin colors, NO skin shading on hands or neck.
- **Outline weight:** Bold consistent black outlines throughout (~3px), even between head and body — the two styles meld through consistent line weight.
- **Shading:** Cell-shaded with one shadow tone per fabric/material. Crisp white highlights on hair, fabric folds, and shoe rubber. NO gradients, NO airbrushed shading, NO ambient occlusion.

---

### Eye / mouth state vocabulary (for emotional range)

The minimalist face supports a limited expression vocabulary. Use sparingly — default to the standard friendly state.

| State | Eyes | Mouth |
| :--- | :--- | :--- |
| **Default (friendly)** | Two oval dots | Slight upturn curve |
| **Surprised** | Two wide "o" shapes (still solid black, just rounder) | Small open "o" |
| **Thinking** | One slight squiggle line, one oval dot | Small flat curve or slight scrunch |
| **Happy** | Two upturned arcs (^_^) | Wider curved smile |
| **Sad / down** | Two small dots | Flat horizontal line, or slight downturn |
| **Determined** | Two oval dots (default) | Flat line with subtle smirk-up at one corner |
| **Tired / defeated** | Two horizontal lines (closed eyes) | Slight downturn |

> **Note:** Anything beyond this vocabulary breaks the minimalist face rule. NO anime-style sparkle eyes, NO three-quarter detailed expressions, NO realistic mouth open with teeth.

---

## Strict Color Palette (HEX & RGB Code Specifications)

To maintain absolute color consistency across diffusion and video generations, stick strictly to the following swatch tokens:

| Element | Color Name | HEX Code | RGB Code | Usage Rules |
| :--- | :--- | :--- | :--- | :--- |
| **Background, Head & Hands Fill** | Pure White | `#FFFFFF` | `rgb(255, 255, 255)` | Completely unshaded background, head face fill, and hands/skin fill (NO skin/flesh tones) |
| **Outlines & Features** | Solid Black | `#000000` | `rgb(0, 0, 0)` | ~3px consistent stroke for face, eyes, mouth, neck, body lines (neck is uncolored single stick line) |
| **Hoodie (Primary Top)** | Charcoal Black | `#1A1A1A` | `rgb(26, 26, 26)` | Soft matte charcoal black fabric |
| **Cargo Pants (Bottom)** | Slate Grey-Blue | `#2C3E50` | `rgb(44, 62, 80)` | Relaxed drape dark grey-blue fabric |
| **Sneakers (Footwear)** | Canvas Black / White | `#121212` / `#FFFFFF` | `rgb(18, 18, 18)` | Black canvas upper with crisp white rubber toe cap & sole |
| **Hair (Default Dark)** | Espresso Black | `#1E1E1E` | `rgb(30, 30, 30)` | Cell-shaded with crisp white highlights `#FFFFFF` |
| **Fabric / Hair Shadow** | Cool Grey Shadow | `#D1D5DB` | `rgb(209, 213, 219)` | Single-tone flat cell shadow tone per material |
| **Interactive Props Accent** | Crimson / Emerald | `#FF4757` / `#2ED573` | `rgb(255, 71, 87)` | Vibrant accent colors for interactive props (e.g. phone, pen) |

---

## The VARIABLE attributes

- **Gender:** Male (default) or Female. Drives hair style + body proportions slightly.
- **Hair:** Per-gender default OR user-described custom.
  - **Male default:** Spiky messy dark brown/black anime-style hair sitting on top of the head, slightly covering forehead with strands sticking out toward the sides. Cell-shaded with crisp highlights.
  - **Female default:** Medium-length flowing dark brown/black hair, slight wave, falling to about shoulder length, with bangs across the forehead. Cell-shaded with crisp highlights.
- **Outfit:** Per-gender default OR user-uploaded reference absorbed into the design.
  - **Male default:** Black hoodie `#1A1A1A` (hood down, drawstrings visible, kangaroo pocket in front, ribbed cuffs and hem). Dark grey-blue baggy cargo pants `#2C3E50` (visible side cargo pockets with flaps, slight relaxed drape over the shoes). Black canvas Converse-style low-top sneakers `#121212` with white rubber toe caps `#FFFFFF`, white laces, white midsole stripe.
  - **Female default:** Same black hoodie (or cropped variant — user picks). Same dark grey-blue cargo pants OR high-waisted variant. Same black Converse-style sneakers.

---

## Action Poses Library

Select from this standardized pose menu to maintain anatomical consistency across video chapters:

- **`POSE_DEFAULT_HERO` (Default):** Standing relaxed in slight contrapposto, weight on back leg, hands stuffed into cargo pants side pockets or hoodie kangaroo pocket. Head slightly tilted (friendly, approachable). Eyes looking forward at viewer with default smile.
- **`POSE_THINKING`:** Character standing or leaning slightly, one hand resting on chin, elbow supported by opposite arm. Head tilted up 15°. Expression: Thinking state (one squiggle eye, small flat mouth).
- **`POSE_EXPLAINING`:** Standing directly facing camera, body turned slightly 15°. One arm extended forward with an open palm gesture towards the viewer, other arm relaxed at side. Addressing viewer directly.
- **`POSE_SCROLLING_PHONE`:** Character in 3/4 side profile, head angled down 30°, holding a cell-shaded crimson smartphone `#FF4757` in both hands. Dot eyes looking down at glowing phone screen.
- **`POSE_DESK_LAPTOP`:** Character seated on a cell-shaded stool at a minimal single-line desk, hands resting on a cell-shaded grey laptop keyboard. Focused expression.
- **`POSE_FACEPALM_FRUSTRATED`:** Standing with slight forward slouch, right hand covering face/forehead. Left hand on hip. Expression: Tired / defeated closed-eye state.
- **`POSE_CELEBRATION_BREAKTHROUGH`:** Dynamic posture, arms raised outward with open hands. Head back slightly, Surprised/Happy expression state (wide "o" or upturned arc eyes, wide smile).

---

## Scene language

- **Background:** Pure white #FFFFFF — completely empty. NO room walls, NO floor lines, NO scenery, NO shadows on the ground.
- **Prop rule:** Only show a prop or environmental element if the character is actively interacting with it OR if the script's beat directly references it. Nothing else in the scene.
- **Prop style:** Props rendered in the same cell-shaded cartoon style as the body — bold black outlines, one shadow tone, crisp highlights. NO photoreal props, NO 3D rendered props.
- **Render language:** Stylized cartoon illustration animation with hybrid minimalist face + fully illustrated body, completely cell-shaded coloring, bold thick black outlines of even weight, plain pure white #FFFFFF background throughout, props rendered in matching cell-shaded style. 16:9 horizontal, 1920×1080, 24fps.

---

## Audio & Speech Rules (Strict NO Voiceover / Basic SFX Only)

- **STRICT NO VOICEOVER RULE:** Video generations must NEVER include any AI-generated voiceover, spoken words, talking audio, vocal dialogue, foreign speech tracks, or character narration from the video generator model. Spoken voiceover is exclusively generated downstream via dedicated Fish Speech TTS audio stitching.
- **Basic SFX & Minimal Ambient Audio Only:** Video clips must be silent visuals or contain ONLY basic sound effects (SFX like keyboard taps, phone vibration, footsteps, page turns, soft room tone). ABSOLUTELY NO spoken voices or vocal audio tracks.
- **Silent Visual / Non-Speaking Character:** The character NEVER speaks, talks, moves lips, mouths words, or utters dialogue on screen. The character's mouth remains in a static, closed facial expression.

---

## Style Anchor Template (Render Language)

```text
Stylized cartoon illustration animation with hybrid minimalist stick-figure face (oval head, uncolored single black stick line neck, pure white #FFFFFF fill hands and skin, two oval dot eyes, static single-line smile, no nose, no brows) on fully illustrated cell-shaded cartoon body. Character is completely non-speaking with static closed mouth (no lip movement, no talking, no spoken words). Bold consistent black outlines (~3px) throughout — same weight on face and body. Cell-shaded coloring with one shadow tone per material, crisp white highlights. NO flesh tones, NO skin coloring on hands or neck. NO gradients, NO ambient occlusion. Audio: silent visuals or basic SFX/ambient only (STRICTLY NO VOICEOVER OR SPOKEN VOICE). 16:9 horizontal, 1920×1080, 24fps. Tone: [chapter-specific descriptor — e.g., relaxed, contemplative, energetic, realization, breakthrough]. Slow continuous virtual-camera motion, one move per beat.
```

---

## Master Negative Prompt Block

```text
photorealistic, 3D render, anime face with full features, pupils inside eyes, white sclera visible, eyebrows, nose, ears visible, cheek lines, chin definition, lips, teeth in default smile, open mouth (unless beat specifies surprised state), inconsistent outline weight between face and body, sketchy linework, multiple primary characters, second figure (unless beat specifies), background scenery, walls, floor lines, ground shadows, gradient shading, soft shading, ambient occlusion, depth of field, watercolor, painterly style, character drift from reference DNA, text on screen, captions, UI elements, dialogue text, on-screen text, brand logos, watermarks, colored skin, skin tones, flesh-colored hands, flesh-colored neck, peach skin, beige skin, brown skin, skin shading on hands, skin shading on neck, speaking, talking, lip movement, lip-sync, mouth moving, dialogue, spoken words, vocalizations, narration, singing, mouth flapping, open mouth talking, character speaking, voice track, voiceover, voice-over, spoken voiceover, foreign speech, talking audio, spoken words audio, AI voiceover audio, speech track, audio voice, spoken dialogue, character voiceover.
```

---

## Tone

Conversational, supportive, slightly wry. The character is a friendly older sibling figure — knows you're going to be fine, has been through it, isn't going to pretend it's easy. Even when delivering a hard truth, the energy stays warm.

---

> This DNA is non-negotiable. The negative prompt in every chapter has to fight any drift toward fully detailed anime faces (the face stays minimalist), photoreal rendering, pupils-inside-eyes, brow lines, nose, or environmental detail.