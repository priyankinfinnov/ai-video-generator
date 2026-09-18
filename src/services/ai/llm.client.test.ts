import { llmClient, ScriptChapter } from "./llm.client";

describe("LlmClient", () => {
  beforeEach(() => {
    process.env.MOCK_AI = "true";
  });

  it("should generate a mock script in test mode", async () => {
    const script = await llmClient.generateScript("Explain black holes", ["Space", "Physics"], 2);
    expect(script).toContain("[Mock Generated Script]");
    expect(script).toContain("Space, Physics");
    expect(script).toContain("2 min(s)");
  });

  it("should refine script in test mode", async () => {
    const refined = await llmClient.refineScript("Original text", "Make it dramatic");
    expect(refined).toBe("Original text (Refined with guidelines: Make it dramatic)");
  });

  it("should rewrite text for TTS in test mode", async () => {
    const ttsText = await llmClient.rewriteTextForTts("Sample script text.");
    expect(ttsText).toBe("Sample script text. [S2 Pro Formatted]");
  });

  it("should split script into chapters in test mode", async () => {
    const chapters = await llmClient.splitScriptIntoChapters("First complete statement. Second complete statement in the script.");
    expect(Array.isArray(chapters)).toBe(true);
    expect(chapters.length).toBeGreaterThan(0);
    expect(chapters[0].chapter).toBe(1);
    expect(chapters[0].text).toBeTruthy();
  });

  it("should rewrite chapters for TTS in test mode", async () => {
    const chapters: ScriptChapter[] = [
      { chapter: 1, text: "How does a giant star form?" },
      { chapter: 2, text: "It begins in a cold cloud of cosmic dust." },
    ];
    const rewritten = await llmClient.rewriteChaptersForTts(chapters);
    expect(rewritten.length).toBe(2);
    expect(rewritten[0].tts_script_lines).toBe("How does a giant star form? [S2 Pro Formatted]");
    expect(rewritten[1].tts_script_lines).toBe("It begins in a cold cloud of cosmic dust. [S2 Pro Formatted]");
  });

  it("should generate image prompt in test mode", async () => {
    const imagePrompt = await llmClient.generateImagePrompt("A glowing star in deep space");
    expect(imagePrompt).toBe("A glowing star in deep space [Image Prompt]");
  });

  it("should generate video chapters in test mode", async () => {
    const chapters = await llmClient.generateVideoChapters("Script text", "Prompt guidelines");
    expect(Array.isArray(chapters)).toBe(true);
    expect(chapters.length).toBeGreaterThan(0);
    expect(chapters[0].chapter).toBe(1);
    expect(chapters[0].script_lines_covered).toBe("Script text");
  });

  it("should repair missing text in chapters when LLM omits a sentence", () => {
    const originalScript = "First sentence. Second sentence. Third sentence.";
    const chapters = [
      { chapter: 1, text: "First sentence." },
      { chapter: 2, text: "Third sentence." },
    ];

    const repaired = llmClient.repairMissingTextInChapters(originalScript, chapters);
    expect(repaired[0].text).toBe("First sentence. Second sentence.");
    expect(repaired[1].text).toBe("Third sentence.");
  });

  it("should enforce max chapter word count by splitting oversized chapters", () => {
    const longText = Array.from({ length: 100 }, (_, i) => `Sentence number ${i + 1} explains a unique concept.`).join(" ");
    const oversizedChapters = [{ chapter: 1, text: longText }];

    const result = llmClient.enforceMaxChapterLength(oversizedChapters, 30);
    expect(result.length).toBeGreaterThan(1);
    result.forEach((chap, idx) => {
      const words = chap.text.split(/\s+/).filter(Boolean).length;
      expect(words).toBeLessThanOrEqual(30);
      expect(chap.chapter).toBe(idx + 1);
    });
  });

  it("should split long single sentences at clause boundaries when exceeding maxWords", () => {
    const longSentence = "If the task is to write a report, your mind sees a mountain of judgment and the chance of doing it wrong, so it says later, but if the task is to open the document and write one ugly sentence, the mountain becomes a step, steps are not scary, they are just steps.";
    const chapters = [{ chapter: 1, text: longSentence }];

    const result = llmClient.enforceMaxChapterLength(chapters, 30);
    expect(result.length).toBeGreaterThan(1);
    result.forEach((chap, idx) => {
      const words = chap.text.split(/\s+/).filter(Boolean).length;
      expect(words).toBeLessThanOrEqual(30);
      expect(chap.chapter).toBe(idx + 1);
    });
  });

  it("should repair and enforce chapter limits when LLM returns truncated or mismatched output", () => {
    const originalScript = Array.from({ length: 60 }, (_, i) => `Statement ${i + 1} is a distinct part of the overall video narrative.`).join(" ");
    // Simulated truncated/mismatched output from LLM
    const llmChapters = [
      { chapter: 1, text: "Statement 1 is a distinct part of the overall video narrative." },
      { chapter: 2, text: "Statement 5 is a distinct part of the overall video narrative." },
    ];

    const repaired = llmClient.repairMissingTextInChapters(originalScript, llmChapters);
    const enforced = llmClient.enforceMaxChapterLength(repaired, 30);

    expect(enforced.length).toBeGreaterThan(2);
    enforced.forEach((chap, idx) => {
      const words = chap.text.split(/\s+/).filter(Boolean).length;
      expect(words).toBeLessThanOrEqual(30);
      expect(chap.chapter).toBe(idx + 1);
    });
  });

  it("should verify script language in mock mode", async () => {
    const isMatch = await llmClient.verifyScriptLanguage("This is a valid English script.", "ENGLISH");
    expect(isMatch).toBe(true);

    const isWrongMatch = await llmClient.verifyScriptLanguage("Script containing [MOCK_WRONG_LANG] flag.", "GERMAN");
    expect(isWrongMatch).toBe(false);
  });

  it("should translate script in mock mode", async () => {
    const translated = await llmClient.translateScript("Hallo Welt! Dies ist ein Test script. [MOCK_WRONG_LANG]", "ENGLISH");
    expect(translated).toBe("Hallo Welt! Dies ist ein Test script. [Translated to English]");
  });

  it("should split long complex scripts linearly with 0% duplication and 100% word preservation", async () => {
    const longScript = Array.from({ length: 80 }, (_, i) => `Key statement number ${i + 1} provides valuable context for the audience.`).join(" ");
    const chapters = await llmClient.splitScriptIntoChapters(longScript);

    expect(chapters.length).toBeGreaterThan(1);

    // Verify sequential word coverage
    const reconstructed = chapters.map((c) => c.text).join(" ");
    const origWords = longScript.split(/\s+/).filter(Boolean);
    const reconWords = reconstructed.split(/\s+/).filter(Boolean);
    expect(reconWords).toEqual(origWords);

    // Verify word limits
    chapters.forEach((c, idx) => {
      const words = c.text.split(/\s+/).filter(Boolean).length;
      expect(words).toBeLessThanOrEqual(30);
      expect(c.chapter).toBe(idx + 1);
    });
  });

  it("should evaluate script with judge in mock mode (pass case)", async () => {
    const result = await llmClient.evaluateScriptWithJudge({
      script: "This is a great video script. Pick one thing. Subscribe for more.",
      judgePromptTemplate: "Evaluate: {{SCRIPT}} on topic {{TOPIC}} with word count {{TARGET_WORD_COUNT}} and DNA {{WRITING_DNA}}",
      topic: "Self improvement",
      targetWordCount: 150,
      writingDna: "Writing DNA content",
    });

    expect(result.verdict).toBe("PASS");
    expect(result.overall_score).toBe(92);
    expect(result.rubric_breakdown).toBeDefined();
    expect(result.rubric_breakdown?.hook_cold_open?.score).toBe(19);
  });

  it("should evaluate script with judge in mock mode (fail/revise case)", async () => {
    const result = await llmClient.evaluateScriptWithJudge({
      script: "This is a failing script [MOCK_JUDGE_FAIL].",
      judgePromptTemplate: "Evaluate: {{SCRIPT}}",
      topic: "Self improvement",
      targetWordCount: 150,
    });

    expect(result.verdict).toBe("REVISE");
    expect(result.overall_score).toBe(72);
    expect(result.critical_flaws).toContain("Missing subscribe CTA");
    expect(result.actionable_feedback?.length).toBeGreaterThan(0);
  });

  it("should improve script with judge feedback in mock mode", async () => {
    const improved = await llmClient.improveScriptWithJudgeFeedback({
      script: "Original weak script [MOCK_JUDGE_FAIL]",
      judgeFeedback: {
        verdict: "REVISE",
        overall_score: 72,
        critical_flaws: ["Missing subscribe CTA"],
      },
      topic: "Self improvement",
      targetWordCount: 150,
    });

    expect(improved).toBe("Original weak script [Improved with Judge Feedback]");
  });

  it("should preserve sentences ending inside quotes and brackets during chapter splitting", async () => {
    const script = "What you usually do next is build a massive story on top of it: 'He hates my work, my job is in jeopardy, I\\'m getting fired.' That whole narrative arrived in three seconds.";
    const chapters = await llmClient.splitScriptIntoChapters(script);
    expect(chapters.length).toBeGreaterThan(0);
    const combined = chapters.map((c) => c.text).join(" ");
    expect(combined).toContain("He hates my work, my job is in jeopardy");
    expect(combined).toContain("That whole narrative arrived in three seconds.");
  });

  it("should preserve quoted sentences in repairMissingTextInChapters", () => {
    const originalScript = "Before it happened: 'He hates my work.' After it happened.";
    const chapters = [
      { chapter: 1, text: "Before it happened: 'He hates my work.'" },
      { chapter: 2, text: "After it happened." },
    ];
    const repaired = llmClient.repairMissingTextInChapters(originalScript, chapters);
    expect(repaired[0].text).toContain("'He hates my work.'");
  });
});

