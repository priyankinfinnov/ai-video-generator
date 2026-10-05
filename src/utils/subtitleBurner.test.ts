import path from "path";
import {
  formatSrtTimestamp,
  formatAssTimestamp,
  normalizeAssColor,
  groupWordsIntoSubtitleCues,
  groupWordsIntoSentenceChunks,
  generateSrtContent,
  generateAssContentWithWordHighlights,
  escapeFilterPath,
  buildForceStyleString,
  burnSubtitlesToVideo,
} from "./subtitleBurner";

describe("subtitleBurner", () => {
  describe("formatSrtTimestamp", () => {
    it("should correctly format zero seconds", () => {
      expect(formatSrtTimestamp(0)).toBe("00:00:00,000");
    });

    it("should correctly format seconds and milliseconds", () => {
      expect(formatSrtTimestamp(1.234)).toBe("00:00:01,234");
      expect(formatSrtTimestamp(59.999)).toBe("00:00:59,999");
    });

    it("should correctly format minutes and hours", () => {
      expect(formatSrtTimestamp(65.5)).toBe("00:01:05,500");
      expect(formatSrtTimestamp(3661.12)).toBe("01:01:01,120");
    });

    it("should clamp negative values to 0", () => {
      expect(formatSrtTimestamp(-5)).toBe("00:00:00,000");
    });
  });

  describe("groupWordsIntoSubtitleCues", () => {
    it("should return empty array for empty or undefined words", () => {
      expect(groupWordsIntoSubtitleCues([])).toEqual([]);
    });

    it("should group words into cues based on word limit", () => {
      const words = [
        { word: "Welcome", start: 0.1, end: 0.5 },
        { word: "to", start: 0.6, end: 0.8 },
        { word: "the", start: 0.9, end: 1.0 },
        { word: "channel", start: 1.1, end: 1.5 },
        { word: "today", start: 1.6, end: 2.0 },
      ];

      const cues = groupWordsIntoSubtitleCues(words, { maxWords: 3 });
      expect(cues.length).toBe(2);
      expect(cues[0].text).toBe("Welcome to the");
      expect(cues[0].startTime).toBe(0.1);
      expect(cues[1].text).toBe("channel today");
    });

    it("should break cue on sentence punctuation", () => {
      const words = [
        { word: "Hello", start: 0.1, end: 0.4 },
        { word: "there!", start: 0.5, end: 0.8 },
        { word: "We", start: 1.0, end: 1.2 },
        { word: "are", start: 1.3, end: 1.5 },
        { word: "testing.", start: 1.6, end: 2.0 },
      ];

      const cues = groupWordsIntoSubtitleCues(words, { maxWords: 10 });
      expect(cues.length).toBe(2);
      expect(cues[0].text).toBe("Hello there!");
      expect(cues[1].text).toBe("We are testing.");
    });
  });

  describe("generateSrtContent", () => {
    it("should return empty string for empty cues", () => {
      expect(generateSrtContent([])).toBe("");
    });

    it("should generate valid SubRip content", () => {
      const cues = [
        { index: 1, startTime: 1.0, endTime: 3.5, text: "First subtitle line" },
        { index: 2, startTime: 4.0, endTime: 6.0, text: "Second subtitle line" },
      ];

      const srt = generateSrtContent(cues);
      expect(srt).toContain("1\n00:00:01,000 --> 00:00:03,500\nFirst subtitle line");
      expect(srt).toContain("2\n00:00:04,000 --> 00:00:06,000\nSecond subtitle line");
    });
  });

  describe("escapeFilterPath", () => {
    it("should replace path backslashes with forward slashes and escape drive colon for Windows", () => {
      const samplePath = "E:\\Video creation\\storage\\test.srt";
      const escaped = escapeFilterPath(samplePath);

      // Path separators should be forward slashes
      expect(escaped).toContain("/Video creation/storage/test.srt");
      // Drive colon should be escaped as \:
      expect(escaped).toMatch(/^[a-zA-Z]\\:\//);
    });
  });

  describe("buildForceStyleString", () => {
    it("should default to youtube preset with Arial and white text", () => {
      const style = buildForceStyleString("youtube");
      expect(style).toContain("FontName=Arial");
      expect(style).toContain("PrimaryColour=&H00FFFFFF");
      expect(style).toContain("OutlineColour=&H00000000");
      expect(style).toContain("Alignment=2");
    });

    it("should configure youtube-box preset with BorderStyle=3", () => {
      const style = buildForceStyleString("youtube-box");
      expect(style).toContain("BorderStyle=3");
      expect(style).toContain("OutlineColour=&H80000000");
    });

    it("should configure yellow preset with yellow primary color", () => {
      const style = buildForceStyleString("yellow");
      expect(style).toContain("PrimaryColour=&H0000FFFF");
    });

    it("should allow overriding specific style attributes", () => {
      const style = buildForceStyleString({
        preset: "youtube",
        fontSize: 32,
        fontName: "Montserrat",
      });
      expect(style).toContain("FontSize=32");
      expect(style).toContain("FontName=Montserrat");
    });
  });

  describe("formatAssTimestamp", () => {
    it("should correctly format zero seconds", () => {
      expect(formatAssTimestamp(0)).toBe("0:00:00.00");
    });

    it("should format centiseconds and minutes", () => {
      expect(formatAssTimestamp(1.25)).toBe("0:00:01.25");
      expect(formatAssTimestamp(65.5)).toBe("0:01:05.50");
      expect(formatAssTimestamp(3661.12)).toBe("1:01:01.12");
    });
  });

  describe("normalizeAssColor", () => {
    it("should return yellow ASS color by default", () => {
      expect(normalizeAssColor("yellow")).toBe("&H0000FFFF&");
    });

    it("should support named colors like green, cyan, pink", () => {
      expect(normalizeAssColor("green")).toBe("&H0000FF00&");
      expect(normalizeAssColor("cyan")).toBe("&H00FFFF00&");
      expect(normalizeAssColor("pink")).toBe("&H00FF00FF&");
    });

    it("should convert hex codes to ASS BGR format", () => {
      // #FF0000 (Red) -> &H000000FF& (B=00, G=00, R=FF)
      expect(normalizeAssColor("#FF0000")).toBe("&H000000FF&");
    });
  });

  describe("generateAssContentWithWordHighlights", () => {
    it("should return empty string for empty chunks", () => {
      expect(generateAssContentWithWordHighlights([])).toBe("");
    });

    it("should generate ASS content with per-word highlight tags", () => {
      const chunks = [
        {
          index: 1,
          startTime: 1.0,
          endTime: 3.0,
          words: [
            { word: "Hello", start: 1.0, end: 1.8 },
            { word: "world", start: 1.8, end: 2.8 },
          ],
        },
      ];

      const ass = generateAssContentWithWordHighlights(chunks, {
        highlightColor: "yellow",
      });

      expect(ass).toContain("[Script Info]");
      expect(ass).toContain("[V4+ Styles]");
      expect(ass).toContain("[Events]");
      // Dialogue line with "Hello" highlighted
      expect(ass).toContain("{\\c&H0000FFFF&}Hello{\\c&H00FFFFFF&} world");
      // Dialogue line with "world" highlighted
      expect(ass).toContain("Hello {\\c&H0000FFFF&}world{\\c&H00FFFFFF&}");
    });

    it("should guarantee that NO dialogue events have overlapping timestamps (strictly non-overlapping)", () => {
      const chunks = [
        {
          index: 1,
          startTime: 0.0,
          endTime: 3.0,
          words: [
            { word: "Never", start: 0.2, end: 0.8 },
            { word: "overlap", start: 0.8, end: 1.5 },
            { word: "test", start: 1.5, end: 2.8 },
          ],
        },
        {
          index: 2,
          startTime: 2.8,
          endTime: 5.0,
          words: [
            { word: "Second", start: 3.0, end: 3.8 },
            { word: "chunk", start: 3.8, end: 4.8 },
          ],
        },
      ];

      const ass = generateAssContentWithWordHighlights(chunks);
      const lines = ass.split("\n").filter((l) => l.startsWith("Dialogue:"));

      function parseAssSeconds(ts: string): number {
        const parts = ts.split(":");
        return parseInt(parts[0], 10) * 3600 + parseInt(parts[1], 10) * 60 + parseFloat(parts[2]);
      }

      let lastEnd = 0;
      for (const line of lines) {
        const match = line.match(/Dialogue:\s*\d+,([^,]+),([^,]+),/);
        expect(match).not.toBeNull();
        if (match) {
          const start = parseAssSeconds(match[1]);
          const end = parseAssSeconds(match[2]);

          // Crucial assertion: start of this event must be >= end of previous event
          expect(start).toBeGreaterThanOrEqual(lastEnd - 0.001);
          // And event duration must be strictly positive
          expect(end).toBeGreaterThan(start);

          lastEnd = end;
        }
      }
    });
  });

  describe("groupWordsIntoSentenceChunks", () => {
    it("should strictly prevent overlapping chunk boundaries", () => {
      const words = [
        { word: "First", start: 1.0, end: 1.5 },
        { word: "sentence.", start: 1.6, end: 2.5 },
        { word: "Second", start: 2.5, end: 3.0 },
        { word: "sentence.", start: 3.1, end: 4.0 },
      ];

      const chunks = groupWordsIntoSentenceChunks(words);
      expect(chunks.length).toBe(2);

      for (let c = 0; c < chunks.length - 1; c++) {
        expect(chunks[c].endTime).toBeLessThanOrEqual(chunks[c + 1].startTime);
        expect(chunks[c].endTime).toBeGreaterThan(chunks[c].startTime);
      }
    });

    it("should sort words and handle out-of-order timestamps gracefully", () => {
      const words = [
        { word: "sentence.", start: 1.6, end: 2.5 },
        { word: "First", start: 1.0, end: 1.5 },
        { word: "Second", start: 2.8, end: 3.5 },
      ];

      const chunks = groupWordsIntoSentenceChunks(words);
      expect(chunks.length).toBeGreaterThanOrEqual(1);
      expect(chunks[0].words[0].word).toBe("First");
    });
  });

  describe("burnSubtitlesToVideo validation", () => {
    it("should throw error if input video does not exist", async () => {
      await expect(
        burnSubtitlesToVideo({
          videoPath: "non_existent_video_12345.mp4",
        })
      ).rejects.toThrow("Source video not found");
    });

    it("should throw error if output path is identical to input path", async () => {
      const existingFile = path.resolve("package.json");
      await expect(
        burnSubtitlesToVideo({
          videoPath: existingFile,
          outputPath: existingFile,
        })
      ).rejects.toThrow("Output video path cannot be identical to the source video path");
    });
  });

  describe("9:16 vertical subtitles", () => {
    it("should generate ASS content with vertical 1080x1920 canvas and safe zone margins", () => {
      const chunks = [
        {
          index: 1,
          startTime: 0.0,
          endTime: 2.0,
          words: [
            { word: "Viral", start: 0.0, end: 0.5 },
            { word: "hook", start: 0.5, end: 1.0 },
          ],
        },
      ];

      const assContent = generateAssContentWithWordHighlights(chunks, {
        style: {
          aspectRatio: "9:16",
          preset: "shorts-box",
        },
      });

      expect(assContent).toContain("PlayResX: 1080");
      expect(assContent).toContain("PlayResY: 1920");
      expect(assContent).toContain(",440,1"); // safe-zone marginV 440
    });

    it("should format forceStyleString with vertical safe-zone margin for shorts presets", () => {
      const styleStr = buildForceStyleString({
        preset: "shorts-box",
        aspectRatio: "9:16",
      });

      expect(styleStr).toContain("MarginV=440");
      expect(styleStr).toContain("BorderStyle=3");
    });
  });
});

