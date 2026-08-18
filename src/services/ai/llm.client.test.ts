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
});

