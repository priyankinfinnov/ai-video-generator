# Edit Plan: `videos/test-james-th`

- **Master Cut**: `output/master-tight-h264.mp4` (54.52s, 512×512 square talking head)
- **Timing Spine**: `work/edited-transcript.json` (159 words, 9 semantic beats)
- **Visual Composition**: Weaving talking head camera moments on opening hooks and conversational transitions with full-screen Remotion 2D kinetic graphics (`P1`–`P9`) for core points.

---

## 🎨 Design Tokens & Aesthetic
- **Palette**: Calm, high-contrast brand tokens (`#6366F1` indigo, `#4db8a8` teal, `#e8879f` pink, `#f5d76e` yellow, `#1a1a2e` ink, `#fffef7` paper).
- **Typography**: Display headlines with `FONT_DISPLAY`, body text with `FONT_BODY`, badges/metrics with `FONT_MONO`.
- **Motion**: Calm cubic beziers (`EASINGS.easeOut`), gentle overshoots for badge drops, zero CSS transitions.
- **Pillarboxing**: Square master footage pillarboxed cleanly into 1920×1080 canvas without stretching.

---

## 🎬 Beat Breakdown & Word Cues

### Beat 0: Cold Hook Open
- **Span**: `0.000s – 1.234s` (1.23s)
- **Type**: Talking Head (Pass-through)
- **Audio**: *"What if I told you..."*
- **Role**: Establishes human face, direct eye contact, natural entrance.

### Beat 1: The Magnetic Paradox (`P1MagneticParadox`)
- **Span**: `1.234s – 6.027s` (4.79s)
- **Type**: Cutaway
- **Audio**: *"...the most magnetic person in the room is usually the one saying the least?"*
- **Visual**: Premium paper card with glowing halo, magnet icon pill, and highlight wipe on *"SAYING THE LEAST"*.
- **Sync**:
  - `0.39s` (local f12): Pulse scale on *"magnetic person"*
  - `3.83s` – `4.47s` (local f115–f134): Highlight wipe completes on *"least?"*

### Talking Head Bridge 1
- **Span**: `6.027s – 8.592s` (2.56s)
- **Type**: Talking Head (Pass-through)
- **Audio**: *"Look, I used to do the exact opposite."*
- **Role**: Personal vulnerability, human connection before demonstrating the mistake.

### Beat 2: The Chatter Trap (`P2ChatterTrap`)
- **Span**: `8.592s – 12.503s` (3.91s)
- **Type**: Cutaway
- **Audio**: *"I'd talk too much, fill every pause, and watch people search for the exit."*
- **Visual**: Staggered messaging chat bubbles escalating in desperation, followed by red warning banner.
- **Sync**:
  - `0.10s` (local f3): Bubble 1 *"talk too much"*
  - `1.62s` (local f49): Bubble 2 *"fill every pause"*
  - `3.00s` – `3.60s` (local f90–f108): Bubble 3 + Exit Alert on *"search for the exit"*

### Talking Head Bridge 2
- **Span**: `12.503s – 13.962s` (1.46s)
- **Type**: Talking Head (Pass-through)
- **Audio**: *"Here's the truth:"*
- **Role**: Dramatic pause, lean-in moment before delivering the core thesis.

### Beat 3: Weight of Silence (`P3WeightOfSilence`)
- **Span**: `13.962s – 18.611s` (4.65s)
- **Type**: Cutaway
- **Audio**: *"weight doesn't come from being louder; it comes from knowing when to shut up."*
- **Visual**: Side-by-side comparative cards: "Being Louder (0% weight)" vs "Timed Silence (100% weight)" + "COMMANDS RESPECT" stamp.
- **Sync**:
  - `0.13s` (local f4): Column 1 appears
  - `1.70s` (local f51): Column 2 appears on *"louder"*
  - `4.09s` (local f123): Stamp drops with overshoot on *"shut up"*

### Beat 4: The Subtraction Formula (`P4SubtractionFormula`)
- **Span**: `18.787s – 22.762s` (3.98s)
- **Type**: Cutaway
- **Audio**: *"Real connection isn't about addition; it's about subtraction."*
- **Visual**: Dynamic formula card crossing out "Addition (More Talk)" and glowing "Subtraction (Less Noise)".
- **Sync**:
  - `0.13s` (local f4): Addition card appears
  - `1.78s` (local f53): Strikethrough morph on *"isn't about addition"*
  - `3.07s` (local f92): Subtraction card illuminates on *"subtraction"*

### Beat 5: Principle 4 Teaser (`P5Principle4Tease`)
- **Span**: `23.195s – 27.619s` (4.42s)
- **Type**: Cutaway
- **Audio**: *"More on Principle 4 in a minute because if you skip it, the rest won't matter."*
- **Visual**: Giant locked "PRINCIPLE 4" card with pulsing alert border and gold lock.
- **Sync**:
  - `0.72s` (local f22): Principle 4 card reveal
  - `2.66s` (local f80): Alert banner *"if you skip it"*
  - `4.07s` (local f122): Warning glow peak on *"won't matter"*

### Beat 6: Lean-In Question (`P6LeanInQuestion`)
- **Span**: `27.764s – 30.136s` (2.37s)
- **Type**: Cutaway
- **Audio**: *"So how do you get them to lean in instantly?"*
- **Visual**: Focused kinetic question card with indigo zoom.
- **Sync**:
  - `1.20s` (local f36): Question wipe activates on *"lean in"*
  - `1.90s` (local f57): Full resolution on *"instantly?"*

### Beat 7: Phrase #1 Script Flip (`P7Phrase1Flip`)
- **Span**: `30.329s – 38.800s` (8.47s)
- **Type**: Cutaway
- **Audio**: *"You start with Phrase #1: Tell me more about that. It flips the script. They talk, you listen, and suddenly you hold the attention."*
- **Visual**: Elegant quote card “Tell me more about that” followed by animated split progress bar shifting conversational dynamic (80% Them Talking / 20% You Listening).
- **Sync**:
  - `0.54s` (local f16): Eyebrow *"Phrase #1"*
  - `1.75s` (local f52): Quote card lands on *"Tell me more"*
  - `3.59s` (local f108): Split meter animates on *"flips the script"*
  - `6.00s` (local f180): Meter settles on *"you listen"*
  - `7.94s` (local f238): Eye icon badge lights on *"hold the attention"*

### Beat 8: Let The Silence Hang (`P8SilenceHang`)
- **Span**: `38.913s – 45.460s` (6.55s)
- **Type**: Cutaway
- **Audio**: *"Now, here's where most people mess it up. They jump right back in. Don't do that. Let the silence hang."*
- **Visual**: Mistake banner "Jumping Right Back In" replaced by calming teal "LET THE SILENCE HANG" card with flatlining soundwave.
- **Sync**:
  - `2.79s` (local f84): Jumping in error banner pops on *"jump right back in"*
  - `3.93s` (local f118): *"Don't do that"*
  - `5.44s` – `6.24s` (local f163–f187): Waveform visualizer collapses to a flat calm on *"silence hang"*

### Beat 9: Command Authority & Outro (`P9CommandAndSubscribe`)
- **Span**: `45.637s – 54.287s` (8.65s)
- **Type**: Cutaway
- **Audio**: *"Listen closely. Ask the follow-up. You just stopped chasing approval and started commanding it. Hit subscribe to keep building better habits with us."*
- **Visual**: Two-step checklist ("01 Listen Closely", "02 Ask Follow-Up") → Crown transform ("Commanding Respect") → YouTube Subscribe CTA with ringing notification bell.
- **Sync**:
  - `0.07s` (local f2): Step 1 checkmark on *"Listen closely"*
  - `1.46s` (local f44): Step 2 checkmark on *"Ask the follow-up"*
  - `4.75s` (local f142): Crown authority banner lands on *"commanding it"*
  - `5.97s` (local f179): Subscribe banner + animated ringing bell on *"Hit subscribe"*
