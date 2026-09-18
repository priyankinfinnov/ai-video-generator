---
name: youtube-packaging
description: Generates click-optimized YouTube packaging (5 high-CTR titles, 5 text-based thumbnail concepts, a full YouTube description, and an interactive 3–5 question multiple-choice quiz) for a video project. Analyzes the script of a given project number directly from the PostgreSQL database, and crafts 5 titles driving curiosity, open questions, or big claims, 5 textual thumbnail ideas paired with titles, a complete value-forward description with timestamps and chapters, and 3–5 script-grounded multiple-choice quiz questions with 4 options, highlighted correct answers, explanations, and exact video timestamps. Strictly provides thumbnail ideas as text and never generates image files. Trigger whenever the user asks to package a project, generate titles, thumbnail ideas, description, or quiz, or package video project N. Long-form only, never Shorts.
---

# YouTube Packaging (Titles, Thumbnail Concepts, Description & Quiz)

Generates click-optimized packaging and viewer engagement assets for long-form YouTube videos:
- **5 High-CTR Titles:** Engineered around proven psychological click triggers (curiosity gaps, open questions, big claims, pattern interrupts, and high-stakes value).
- **Textual Thumbnail Concepts (Ideas Only):** 5 distinct text-based thumbnail visual concepts paired directly with titles, detailing scene composition, focal hierarchy, subject expression, and punchy on-thumbnail overlay text (1–3 words).
- **Search-and-Retention-Optimized YouTube Description:** Full description with formatted chapter timestamps, value hooks, key takeaways, and CTAs.
- **Interactive Viewer Quiz (3–5 Multiple-Choice Questions):** 3 to 5 multiple-choice questions grounded in the video script, each featuring 4 options, highlighted correct answer, brief explanation, and the exact video timestamp where the question/topic arises.

This skill connects directly to the project database to read and analyze the exact video script and chapter parts, guaranteeing that every title, thumbnail concept, description, and quiz question is grounded in the actual content of the video.

> [!IMPORTANT]
> **Thumbnail Ideas as Text Only — Never Generate Images:**
> This skill produces **textual thumbnail ideas and visual concepts** to pair with the generated titles. It **NEVER generates, renders, or outputs image files**, and **NEVER calls image generation models or APIs**. If the user wants to render actual thumbnail images, they should feed these text concepts into the dedicated `/thumbnail` skill.

---

## Invocation Contract

Trigger this skill by providing a **Project Number / ID** from the database (or optionally raw script text if no project exists):

### Example Triggers:
- "Package project 94"
- "Generate titles, thumbnail ideas, description, and quiz for project 45"
- "YouTube packaging for project 88"
- "/packaging project: 94"
- "Give me 5 click-worthy titles, thumbnail concepts as text, a description, and an interactive quiz for this script: [paste script]"

---

## Execution Workflow

When triggered, execute the following stages in order:

### Stage 1 — Fetch Project Script from Database

1. **Run the Database Fetcher CLI:**
   Execute the project script helper command with the provided project ID:
   ```bash
   npx tsx scripts/get_project_script.ts <projectId>
   ```

2. **Extract Key Data Points:**
   The command returns structured JSON containing:
   - `fullScript`: The full narration script of the video.
   - `personaName`: The persona/creator voice used for the project.
   - `wordCount` & `roughLengthInMins`: Total length of the narration.
   - `chapters`: Array of parts with calculated `timestamp` (e.g., `0:00`, `0:21`), `duration`, and `textSnippet`.
   - `type` & `language`: Video type and target language.

*(If the user provided a raw script instead of a project ID, use the provided text and estimate 3–5 chapter divisions based on natural narrative shifts).*

---

### Stage 2 — Script Analysis & Hook Deconstruction

Before writing any titles, thumbnail concepts, or quiz questions, analyze the script to locate the core psychological levers:
1. **The Core Revelation / Takeaway:** What is the single most valuable or surprising truth revealed in the video?
2. **The Counterintuitive Insight:** What conventional wisdom or common belief does the script debunk or challenge?
3. **The Urgent Pain Point / Relatable Tension:** What silent frustration, bad habit, or everyday struggle does the script address?
4. **The High-Stakes Transformation:** What happens if the viewer applies this advice versus what happens if they ignore it?
5. **Pivotal Knowledge Anchors (For Quiz):** Identify 3 to 5 key moments or chapters across the timeline where an important concept, distinction, or rule is established.

---

### Stage 3 — Generate 5 High-CTR Titles

Generate **exactly 5 distinct, click-worthy titles** crafted to maximize click-through rate. Each title must use a distinct psychological hook so the creator has a variety of angles to choose from:

#### Title Categories & Frameworks:
1. **Curiosity Gap / Open Question:**
   - Opens an irresistible knowledge loop that the viewer's brain needs to close.
   - *Angles:* "Why [Common Habit] Never Works", "What Really Happens When You...", "The Question That Changed..."
2. **Big Bold Claim / Provocative Stance:**
   - Makes an audacious, high-conviction statement that demands proof or triggers productive skepticism.
   - *Angles:* "You Don't Need [X]. You Need [Y].", "The Only [Skill/Habit] That Matters in 2026", "Stop Doing [X] Completely."
3. **Counterintuitive Pattern Interrupt:**
   - Directly attacks a widely accepted truth or cliché in the niche.
   - *Angles:* "Why Being 'Consistent' Is Ruining Your Progress", "The Problem with Waking Up at 5 AM", "Do It Badly: The Anti-Perfection Rule."
4. **High-Stakes Value / Tangible Transformation:**
   - Highlights an immediate, practical benefit with low friction or high urgency.
   - *Angles:* "The 2-Minute Habit Shift for [Goal]", "How to [Achieve Outcome] When You Feel Like Quitting", "The Simplest Way to [Outcome] (No BS)."
5. **Intriguing Paradox / The Hidden Trap:**
   - Exposes a hidden psychological trap or dilemma that the viewer didn't realize they were caught in.
   - *Angles:* "The 'Tomorrow' Trap (Why You Keep Quitting on Tuesday)", "Consistency Isn't Intensity", "The Silent Reason You Procrastinate."

#### Required Title Output Format:
For each of the 5 titles, provide:
- **Title Text:** Punchy, outcome-focused, under 70 characters when possible.
- **Hook Category:** (e.g., *Big Bold Claim*, *Curiosity Gap*, etc.)
- **Why It Clicks:** One sentence explaining the psychological trigger.
- **Viewer Expectation:** What promise the video must fulfill in the first 30 seconds.

---

### Stage 4 — Generate Textual Thumbnail Concepts (Ideas Only — Never Generate Images)

Generate **5 distinct, high-CTR thumbnail ideas as written text**, each mapped directly to one of the 5 generated titles (1-to-1 pairing) to create 5 complete Title + Thumbnail click packages.

> [!WARNING]
> **Strictly Text Only:** Do not invoke image generation tools, models, or scripts. Never render image files. Deliver these as descriptive text concepts.

#### Thumbnail Concept Frameworks (Provide 5 Distinct Visual Levers):
- **Concept 1 (The Provocative Reaction / Confrontation):** Creator face expressing skepticism, surprise, or intense realization reacting to a stark visual metaphor, harsh truth, or contradiction.
- **Concept 2 (The Visual Contrast / Before-After or Split):** Side-by-side or split visual showing the hidden trap vs. the breakthrough, or the exhausting way vs. the effortless shift.
- **Concept 3 (The Minimalist Curiosity Anchor):** Clean, high-focus frame with a single prominent hero object or bold visual symbol and high-contrast negative space.
- **Concept 4 (The High-Stakes Transformation / Outcome Glimpse):** Creator in a state of calm mastery, relief, or breakthrough holding/interacting with tangible proof, contrasting with a subtle background tension.
- **Concept 5 (The Paradox / Crossed-Out Common Truth):** Visual contradiction—crossing out a conventional cliché (e.g., red strike through a popular habit, belief, or schedule) with a bold counter-intuitive symbol or sticky note.

#### Required Thumbnail Concept Output Format:
For each of the 5 thumbnail concepts, provide:
- **Concept Name & Paired Title:** Which title from Stage 3 this thumbnail is designed for.
- **Visual Scene & Environment:** The setting, background lighting, and atmosphere (e.g., dark dramatic studio with rim lighting, clean office, minimal graphic studio).
- **Focal Subject & Expression:** Creator pose, expression, and eye direction (e.g., staring into camera with disbelief, pointing to a stark comparison, calm relief).
- **Hero Prop / Graphic Element:** The central visual element or object (e.g., crumpled schedule, red 'X' over a planner, glowing timer).
- **On-Thumbnail Overlay Text (1–3 Words Max):** Punchy, ultra-short text in ALL CAPS (e.g., "STOP IT", "IT'S A TRAP", "2 MINUTES", "THE LIE").
  - *Hard Rule:* Overlay text must **NEVER repeat words from the paired title**. It must complement the title to form a two-part hook.
- **Color & Contrast Strategy:** Primary accent colors and contrast hierarchy (e.g., high-contrast matte dark background with vivid electric yellow/amber highlight).
- **Why It Works (The Hook):** One sentence explaining how this visual concept triggers curiosity and stops the viewer's scroll.

---

### Stage 5 — Generate the YouTube Description

Generate a clean, high-converting, search-optimized description structured specifically for YouTube's viewing experience:

```markdown
[Hook Line 1: Strong, direct statement of the video's core premise]
[Hook Line 2: The concrete payoff or transformation the viewer will get]

In this video, [brief 2-3 sentence overview expanding on the script's theme and key lessons without fluff].

Timestamps:
0:00 - [Hook / Introduction Topic]
[Timestamp] - [Chapter 2 Descriptive Keyword-Rich Label]
[Timestamp] - [Chapter 3 Descriptive Keyword-Rich Label]
[Timestamp] - [Chapter 4 Descriptive Keyword-Rich Label]
[Timestamp] - [Conclusion / Actionable Takeaway]

Key Takeaways:
• [Key Insight 1 from the script]
• [Key Insight 2 from the script]
• [Key Insight 3 from the script]

Join the conversation:
What is the one small habit you are committing to today? Drop it in the comments below.

Subscribe to [Persona/Channel Name] for more actionable insights on [Core Topic].

#Hashtag1 #Hashtag2 #Hashtag3 #Hashtag4
```

#### Description Rules:
1. **First 2–3 Lines (Above the Fold):** Must be compelling before the viewer clicks "Show more". Sell the outcome, not the video length.
2. **Timestamps:**
   - First timestamp must start at `0:00`.
   - Use the cumulative timestamps from the database `chapters` output (or derive natural timestamps if durations are pending).
   - Use descriptive, keyword-rich labels (e.g., `0:30 - The 'Do It Badly' Rule` instead of `0:30 - Part 4`).
3. **CTAs & Persona Identity:** Incorporate the persona's channel identity (e.g., James The Modern Stoic) and include an engaging question to drive comments.
4. **Hashtags:** Include 3–5 targeted hashtags at the bottom.

---

### Stage 6 — Generate Interactive Viewer Quiz (3–5 Multiple-Choice Questions)

Analyze the script and video chapter timings to generate **3 to 5 multiple-choice questions** engineered to boost viewer retention, drive comment section interaction, and test comprehension:

#### Quiz Requirements:
1. **Script-Grounded Analysis:** Every question must test a real principle, counterintuitive lesson, or memorable insight articulated in the video narration.
2. **Short, Punchy & Mobile-Friendly:** YouTube viewers read on mobile phones. Keep question text short (under 15–20 words) and easy to read at a glance.
3. **Short & Easy Options (3–8 Words Max):** Each question must have exactly **4 choices (A, B, C, D)** consisting of 1 correct answer and 3 simple, plausible distractors. Keep each option concise (3 to 8 words max). Avoid dense, multi-clause academic sentences.
4. **Exact Timestamp Placement:** Each question must feature an exact `timestamp` (e.g., `1:24`, `4:15`) derived from the chapter milestones where that specific insight appears, enabling viewers to jump directly to the relevant moment.
5. **Highlighted Correct Answer & Crisp Explanation:** Explicitly indicate the correct option and provide a short 1-sentence explanation grounding the answer in the script.

#### Required Quiz Output Format:
For each of the 3–5 questions, provide:

```markdown
#### Question [N] (Timestamp: [MM:SS])
**[Short, punchy question under 20 words]**
- A) [Short Option A (3–8 words)]
- B) [Short Option B (3–8 words)]
- C) [Short Option C (3–8 words)]
- D) [Short Option D (3–8 words)]

**Correct Answer:** [A / B / C / D]) [Exact Text of Option]
**Explanation:** [1 crisp sentence referencing the script at MM:SS].
```

---

### Stage 7 — Save Packaging Deliverables

Save the generated titles, thumbnail concepts, description, and quiz into the project asset directory:
- **Directory:** `storage/assets/project_<projectId>/`
- **Files:**
  - `storage/assets/project_<projectId>/youtube_packaging.json`: Structured JSON containing:
    - `titles`: Array of 5 title objects (title, category, whyItClicks, viewerExpectation).
    - `thumbnailConcepts`: Array of 5 thumbnail idea objects (conceptName, pairedTitle, visualScene, focalSubject, heroProp, overlayText, colorContrast, whyItWorks).
    - `description`: The full formatted YouTube description string.
    - `quiz`: Array of 3–5 quiz objects:
      - `questionNumber`: number (1–5)
      - `timestamp`: string (e.g., "1:45")
      - `question`: string
      - `options`: array of 4 strings (`["A) ...", "B) ...", "C) ...", "D) ..."]`)
      - `correctAnswer`: string (e.g., "B) ...")
      - `explanation`: string
    - `metadata`: Project ID, persona name, script word count, and generated timestamp.
  - `storage/assets/project_<projectId>/youtube_description.txt`: Raw formatted description ready to copy-paste into YouTube Studio.
  - `storage/assets/project_<projectId>/youtube_quiz.md`: Formatted quiz ready to copy-paste into YouTube Pinned Comments, Community Tab posts, or video end-screens.

Present the final titles, thumbnail text ideas, description, and quiz to the user in a clean, beautifully formatted markdown block.

---

## Packaging Craft Principles

Use these guardrails when generating and filtering titles, thumbnail concepts, and quiz questions:

### Title Principles:
1. **Concrete Promise Over Vague Mystery:** "The 2-Minute Rule to Stay Consistent" beats "You Won't Believe What Makes You Consistent". Anchor curiosity to a tangible concept.
2. **Outcome-Framed, Not Mechanism-Framed:** Focus on the viewer's gain or psychological relief, not technical mechanics.
3. **Magnet Words & Barrier-Drops:** Words like *Simple*, *Brutal Truth*, *Stop*, *Why*, *The Only*, *No BS*, *When You're Tired* drop friction and validate real human struggles.
4. **The Wide Promise That Holds:** The title must be as broad and magnetic as possible while remaining 100% honest to what the script actually delivers. Overpromising destroys retention; delivering on a bold claim builds loyal viewers.
5. **No Negative / Depressing Defeatism:** Frame struggles toward momentum and overcoming, not helplessness.

### Thumbnail Concept Principles (Text Only):
1. **Title + Thumbnail Synergy:** The title and thumbnail are two halves of one pitch. Never duplicate wording between the title and the thumbnail overlay text.
2. **Rule of One Dominant Focus:** Every concept must identify a single primary focal point (face expression OR hero prop), avoiding cluttered collage ideas.
3. **Minimal Text Budget:** 1 to 3 words maximum for on-thumbnail overlay text. High contrast and instant readability on mobile screens are paramount.
4. **Emotional Energy:** Prioritize high-tension, relatable human emotion (skepticism, epiphany, tension, quiet mastery) over blank smiling stock poses.
5. **Honesty Guardrail:** Frame concepts must reflect what the video actually demonstrates or discusses—no bait-and-switch visuals.

### Quiz Craft Principles:
1. **Short, Simple & Fast to Read:** YouTube viewers scroll fast on mobile screens. Keep question text under 15–20 words and each option under 3–8 words.
2. **Strict Script Grounding:** Questions must test ideas explicitly delivered in the narration, not general trivia or unrelated facts.
3. **Timeline Progression:** Distribute questions across the beginning, middle, and end chapters rather than grouping them all at the start.
4. **Plausible Distractors:** Provide 4 thoughtful, realistic choices. Avoid joke or throwaway options that make the correct answer obvious without watching.
5. **Actionable Explanations with Timestamps:** Ensure the explanation reinforces the core teaching in 1 crisp sentence and directs the viewer directly to that timestamp.

---

## Hard Rules & Guardrails

- **Never Generate Thumbnails (Text Ideas Only):** Under no circumstances should this skill generate images, call image generation models (ComfyUI, Nano Banana Pro, DALL-E, Stable Diffusion), run Python rendering tools, or output image files. Thumbnail ideas are strictly produced as written text concepts.
- **Overlay Text Must Never Duplicate Title:** Thumbnail overlay text must not repeat words from the paired title; they must work together as a complementary pair.
- **Database-Driven Ground Truth:** Always inspect the real script from the database via `npx tsx scripts/get_project_script.ts <projectId>` rather than guessing video content.
- **5 Distinct Title Angles:** Always provide 5 distinct titles covering different psychological hooks, never 5 slight wording variations of the same line.
- **5 Distinct Thumbnail Concepts:** Always provide 5 distinct visual angles/levers as text concepts, each pairing 1-to-1 with one of the 5 generated titles.
- **3 to 5 Multiple-Choice Questions (Short & Easy):** Always generate between 3 and 5 quiz questions, each with exactly 4 options (A, B, C, D), a highlighted correct answer, and an accurate video timestamp. Both the question (under 20 words) and options (3–8 words max) must be short, punchy, and easy to read on mobile.
- **Long-Form Only:** This skill packages standard long-form YouTube videos, not YouTube Shorts.
