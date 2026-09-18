---
name: re-writer
description: Rewrites any raw script, transcript, or topic draft into a high-retention spoken video script tailored precisely to a persona's Writing DNA (e.g. storage/personas/<id>/<id>_writing_dna.md) and optional Channel Strategy. Supports custom target video lengths (defaults to 10–12 minutes, ~1,400–1,800 words) when specified by the user. Outputs a clean, single block of prose with seamless cadence, open loops, pattern interrupts, and no markdown headers or bullet points. Trigger whenever the user provides a persona number and a script to rewrite.
---

# Script Re-Writer Skill

This skill transforms any raw text—such as unedited transcripts, rough topic outlines, imported scripts, or drafts from other channels—into a polished, high-retention spoken video script crafted to the exact specifications of a persona's **Writing DNA** and informed by its **Channel Strategy**.

It dynamically scales to any user-requested video length, defaulting to a **10 to 12 minute** runtime (~1,400–1,800 words) when no duration is specified.

---

## Invocation Contract

The user will trigger this skill by providing:
1. **Persona Number / ID** (e.g., `1`, `2`, `4`)
2. **Raw Script / Transcript / Outline**
3. **Target Video Length / Duration (Optional):** If provided by the user (e.g., "5 minutes", "8 minutes", "15 minutes"), calibrate the word count and narrative pacing to that duration. If omitted, default to **10 to 12 minutes**.

### Example Triggers:
- "Rewrite this script using persona 1: [script text]" *(uses default 10–12 minutes)*
- "Rewrite this script using persona 1, length 8 minutes: [script text]"
- "Persona 1 re-writer (5 minute video): [script text]"
- "/re-writer persona: 1 length: 15m script: [script text]"

---

## Execution Workflow

When triggered, execute the following steps in order:

### 1. Load Persona Writing DNA & Channel Strategy
1. **Read Writing DNA:** Read the persona's core voice and writing guidelines from:
   `storage/personas/<persona_number>/<persona_number>_writing_dna.md`
   You must strictly follow the persona's writing style, tone, sentence rhythm, and register.
2. **Check for Channel Strategy:** Inspect the persona directory (`storage/personas/<persona_number>/`) for a channel strategy file (e.g., `<persona_number>_channel_strategy.md`).
   - If a channel strategy is present under the persona directory, analyze its core concept, vision, target problems, audience scenarios, and keyword themes.
   - Use the strategy to **improvise, enrich, and contextualize** the script based on relevance with the source material (e.g., incorporating the channel's signature modern situations, psychological angles, or problem-first framing).

### 2. Determine Target Length & Word Budget
- If the user specified a custom length, calculate the target word count using natural spoken narration pacing of **~130–150 words per minute**:
  - Example: 5 minutes ≈ 650–750 words
  - Example: 8 minutes ≈ 1,050–1,200 words
  - Example: 15 minutes ≈ 2,000–2,250 words
- If no length is specified, use the **default 10 to 12 minute** length (~1,400–1,800 words).

### 3. Deconstruct & Improvise the Source Material
- Extract the core psychological, behavioral, or philosophical insights from the raw script.
- Strip away all conversational filler, channel greetings ("Hey psychicgoers...", "Welcome back to the channel"), cartoon/pop-culture tangents (unless explicitly fitting the persona), sponsor segments, and meta-commentary.

### 4. Draft the Spoken Script
- Apply the persona's Writing DNA (hooks, open loops, pattern interrupts, and cadence).
- Ensure continuous narrative momentum without flagging in the middle.

### 5. Validate Word Count & Compliance with `word_counter.py`
Verify that the drafted script strictly fulfills the length requirements and Writing DNA guardrails using the dedicated script counter utility at [.agents/skills/re-writer/scripts/word_counter.py](file:///e:/Video%20creation/.agents/skills/re-writer/scripts/word_counter.py):

```bash
# Audit a script file against default 10-12 minute target (1,400-1,800 words):
python .agents/skills/re-writer/scripts/word_counter.py path/to/script.txt -t 10-12m -a

# Audit with a custom target length (e.g., 5m, 8m, 15m):
python .agents/skills/re-writer/scripts/word_counter.py path/to/script.txt -t 8m -a

# Output structured JSON for automation or pipeline checks:
python .agents/skills/re-writer/scripts/word_counter.py path/to/script.txt --json
```

The tool automatically evaluates:
1. **Total Words & Spoken Durations:** Calculates exact spoken runtimes across calm (130 WPM), standard (140 WPM), and brisk (150 WPM) paces.
2. **Budget Status:** Validates whether the script is within the target word range (`IN_RANGE`, `UNDER_BUDGET`, or `OVER_BUDGET`).
3. **DNA & Formatting Compliance (`-a` / `--audit`):** Detects banned AI words (`delve`, `game-changer`, `crucial`, etc.), banned cliché phrases, and forbidden formatting (markdown headers `#`, bullet points `-`, numbered lists `1.`, timestamps, or bracketed directions `[Music]`).

### 6. Format Output as a Single Block of Prose
The output must be formatted strictly for voice narration and teleprompter ingestion:
- **Pure prose only:** Flowing, connected paragraphs of continuous spoken text.
- **NO Markdown headings** (`#`, `##`, `###`).
- **NO bullet points or numbered lists** (`1.`, `2.`, `-`).
- **NO timestamps** (`(0:00 - 1:30)`).
- **NO stage directions or SFX brackets** (`[Music]`, `[Pause]`, `[Sound effect]`).
- **NO conversational preamble or sign-offs** before or after the script (e.g., do not write "Here is your rewritten script:").

---

## Persona DNA & Strategy Quick Reference Map

| Persona ID | Channel Name | Core Register | Writing DNA Path | Channel Strategy Path |
|---|---|---|---|---|
| `1` | James The Modern Stoic | Calm, grounded, relatable friend, Stoic/psychological reflection, everyday language | `storage/personas/1/1_writing_dna.md` | `storage/personas/1/1_channel_strategy.md` |
| `2` | German Philosophy & Stoicism | Calm, authoritative German philosophical narration, long-form classic texts | *(See persona folder / prompt)* | `storage/personas/2/2_channel_strategy.md` |
| `4` | Deep Thinker / Polymath | Intellectual depth, multidisciplinary synthesis, philosophical gravity | `storage/personas/4/4_writing_dna.md` | *(Inspect persona directory if added)* |

*(If a new persona number is provided, always inspect `storage/personas/<persona_number>/` directly for both `<persona_number>_writing_dna.md` and `<persona_number>_channel_strategy.md`).*