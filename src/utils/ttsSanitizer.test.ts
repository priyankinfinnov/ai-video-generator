import { sanitizeTtsText, detectAudioRepetition, normalizeWords } from "./ttsSanitizer";

describe("ttsSanitizer", () => {
  describe("sanitizeTtsText", () => {
    it("should return empty string for empty input", () => {
      expect(sanitizeTtsText("")).toBe("");
      expect(sanitizeTtsText("   ")).toBe("");
    });

    it("should strip trailing control tags like [short pause] or [pause]", () => {
      const input = "We look at them and make a lazy assumption.[pause] We tell ourselves they were born with a cooler nervous system.[short pause]";
      const expected = "We look at them and make a lazy assumption.[pause] We tell ourselves they were born with a cooler nervous system.";
      expect(sanitizeTtsText(input)).toBe(expected);
    });

    it("should strip multiple trailing control tags", () => {
      const input = "Here is the statement.[sigh] [short pause] [pause]";
      const expected = "Here is the statement.";
      expect(sanitizeTtsText(input)).toBe(expected);
    });

    it("should strip tags immediately preceding closing punctuation", () => {
      const input = "This is a statement [short pause].";
      const expected = "This is a statement.";
      expect(sanitizeTtsText(input)).toBe(expected);
    });

    it("should preserve inline control tags in the middle of sentences", () => {
      const input = "Notice what happened[pause] in the second before you reacted.";
      const expected = "Notice what happened[pause] in the second before you reacted.";
      expect(sanitizeTtsText(input)).toBe(expected);
    });

    it("should collapse duplicate consecutive tags", () => {
      const input = "Wait[pause][pause] for a second.";
      const expected = "Wait[pause] for a second.";
      expect(sanitizeTtsText(input)).toBe(expected);
    });

    it("should ensure sentence ends with terminal punctuation if missing", () => {
      const input = "A sentence without punctuation";
      expect(sanitizeTtsText(input)).toBe("A sentence without punctuation.");
    });

    it("should preserve [S2 Pro Formatted] mock marker", () => {
      const input = "Sentence three. Sentence four. [S2 Pro Formatted]";
      expect(sanitizeTtsText(input)).toBe("Sentence three. Sentence four. [S2 Pro Formatted]");
    });

    it("should preserve punctuation with quotes", () => {
      const input = "He said, 'This is fine.'";
      expect(sanitizeTtsText(input)).toBe("He said, 'This is fine.'");
    });

    it("should deduplicate adjacent identical sentences", () => {
      const input = "We tell ourselves they were born with a cooler nervous system. We tell ourselves they were born with a cooler nervous system.";
      const expected = "We tell ourselves they were born with a cooler nervous system.";
      expect(sanitizeTtsText(input)).toBe(expected);
    });
  });

  describe("detectAudioRepetition", () => {
    it("should return false for matching audio transcription", () => {
      const expected = "We look at them and make a lazy assumption. We tell ourselves they were born with a cooler nervous system.";
      const transcribed = "We look at them and make a lazy assumption. We tell ourselves they were born with a cooler nervous system.";
      const result = detectAudioRepetition(transcribed, expected);
      expect(result.hasRepetition).toBe(false);
    });

    it("should detect repeating n-grams (repeated sentence in Project 91 Part 19)", () => {
      const expected = "We look at them and make a lazy assumption. We tell ourselves they were born with a cooler nervous system.";
      const transcribed = "We look at them and make a lazy assumption. We tell ourselves they were born with a cooler nervous system. We tell ourselves they were born with a cooler nervous system.";
      const result = detectAudioRepetition(transcribed, expected);
      expect(result.hasRepetition).toBe(true);
      expect(result.reason).toContain("Detected repeating phrase");
    });

    it("should detect word count inflation (>30% and >= 5 words) for hallucinations", () => {
      const expected = "The shift from being lived by your emotions to observing them is the entire practice.";
      const transcribed = "The shift from being lived by your emotions to observing them is the entire practice. You know, I've been yelling at my toaster since 92.";
      const result = detectAudioRepetition(transcribed, expected);
      expect(result.hasRepetition).toBe(true);
      expect(result.reason).toContain("significantly more than the expected");
    });

    it("should not flag normal slight differences in Whisper transcription", () => {
      const expected = "Now hold it there because I don't want you to think about what they did.";
      const transcribed = "Now, hold it there, because I don't want you to think about what they did.";
      const result = detectAudioRepetition(transcribed, expected);
      expect(result.hasRepetition).toBe(false);
    });
  });

  describe("normalizeWords", () => {
    it("should strip control tags and punctuation and lowercase words", () => {
      const text = "Hello [pause] world! How's it going?";
      expect(normalizeWords(text)).toEqual(["hello", "world", "how's", "it", "going"]);
    });
  });
});
