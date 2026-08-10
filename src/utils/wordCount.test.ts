import { countWords } from "./wordCount";

describe("countWords", () => {
  it("should return 0 for null, undefined, or non-string inputs", () => {
    expect(countWords(null)).toBe(0);
    expect(countWords(undefined)).toBe(0);
    expect(countWords("" as unknown as string)).toBe(0);
  });

  it("should return 0 for empty or whitespace-only strings", () => {
    expect(countWords("")).toBe(0);
    expect(countWords("   ")).toBe(0);
    expect(countWords("\n\t  \n")).toBe(0);
  });

  it("should correctly count words in single-line text", () => {
    expect(countWords("Hello world")).toBe(2);
    expect(countWords("  This is a   test sentence.  ")).toBe(5);
  });

  it("should correctly count words in multi-line script text", () => {
    const script = `
      Welcome to the video generation pipeline.
      Today we are testing automatic word counting.
      
      Thank you for watching!
    `;
    expect(countWords(script)).toBe(17);
  });
});
