import { llmClient, VideoChapter } from "./llm.client";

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

  it("should align full TTS script with video chapters word by word", () => {
    const chapters: VideoChapter[] = [
      {
        chapter: 1,
        script_lines_covered: "How does a giant star form?",
      },
      {
        chapter: 2,
        script_lines_covered: "It begins in a cold cloud of cosmic dust.",
      },
      {
        chapter: 3,
        script_lines_covered: "Gravity pulls gas inward.",
      },
    ];

    const fullTtsScript =
      "[curious] How does a giant star form? [short pause] It begins in a cold cloud [exhale] of cosmic dust. [pause] Gravity acts like an irresistible hand, [low voice] pulling gas inward. [pause]";

    const aligned = llmClient.alignTtsToChapters(chapters, fullTtsScript);

    expect(aligned.length).toBe(3);
    expect(aligned[0].tts_script_lines).toBe("[curious] How does a giant star form? [short pause]");
    expect(aligned[1].tts_script_lines).toBe("It begins in a cold cloud [exhale] of cosmic dust. [pause]");
    expect(aligned[2].tts_script_lines).toBe("Gravity acts like an irresistible hand, [low voice] pulling gas inward. [pause]");
  });

  it("should handle empty or whitespace fullTtsScript in alignTtsToChapters gracefully", () => {
    const chapters: VideoChapter[] = [
      { chapter: 1, script_lines_covered: "Test line" },
    ];
    const aligned = llmClient.alignTtsToChapters(chapters, "");
    expect(aligned[0].tts_script_lines).toBe("Test line");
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
});

