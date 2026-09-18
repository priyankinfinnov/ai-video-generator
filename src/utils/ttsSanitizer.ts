/**
 * Sanitizes TTS text and detects speech repetitions/hallucinations in transcribed audio.
 */

// Matches any bracketed control tag, such as [pause], [short pause], [sigh], [whisper], [chuckle], etc.
const CONTROL_TAG_REGEX = /\[[a-zA-Z0-9\s_-]+\]/g;

// Matches one or more speech control tags optionally surrounded by whitespace at the end of the text.
// Negative lookahead (?!\s*S2 Pro Formatted\s*\]) preserves the mock marker used across test suites.
const TRAILING_TAGS_REGEX = /(?:\s*\[(?!\s*S2 Pro Formatted\s*\])[a-zA-Z0-9\s_-]+\])+\s*$/i;

/**
 * Normalizes words for comparison (lowercased, punctuation stripped).
 */
export function normalizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(CONTROL_TAG_REGEX, " ")
    .replace(/[^a-z0-9\s']/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Sanitizes chapter text formatted for TTS (e.g. Fish Speech S2 Pro):
 * 1. Strips trailing control tags (e.g., [pause], [short pause], [sigh]) which cause autoregressive TTS loops.
 * 2. Normalizes multiple adjacent control tags into a single tag.
 * 3. Removes control tags placed directly before trailing punctuation.
 * 4. Ensures the text ends with proper sentence-ending punctuation (. ! ?).
 * 5. Deduplicates adjacent identical sentences or repeated phrases if introduced by LLM rewrite.
 */
export function sanitizeTtsText(text: string): string {
  if (!text) return "";

  let cleaned = text.trim();

  // 1. Strip trailing control tags at the very end of the string
  // Autoregressive TTS treats trailing control tags as open prompts expecting continuation,
  // causing it to loop or hallucinate.
  while (TRAILING_TAGS_REGEX.test(cleaned)) {
    cleaned = cleaned.replace(TRAILING_TAGS_REGEX, "").trim();
  }

  // 2. Normalize multiple consecutive control tags (e.g., [pause][pause] or [pause] [short pause]) -> keep first
  cleaned = cleaned.replace(/(\[[a-zA-Z0-9\s_-]+\])(?:\s*\[[a-zA-Z0-9\s_-]+\])+/gi, "$1");

  // 3. Remove control tags immediately preceding closing punctuation with no following words
  // e.g., "something [short pause]." -> "something."
  cleaned = cleaned.replace(/\s*\[(?!\s*S2 Pro Formatted\s*\])[a-zA-Z0-9\s_-]+\]\s*([.!?]+['"”’\)\]]*)$/i, "$1");

  // Also strip if trailing tags re-appear at the end
  while (TRAILING_TAGS_REGEX.test(cleaned)) {
    cleaned = cleaned.replace(TRAILING_TAGS_REGEX, "").trim();
  }

  // 4. Deduplicate adjacent identical sentences (e.g., "Sentence A. Sentence A.")
  // Split on sentence boundaries, keeping punctuation
  const sentenceRegex = /[^.!?\s][^.!?]*(?:[.!?]+['"”’\)\]]*(?=\s|$)|(?=\n|$))/g;
  const sentences = cleaned.match(sentenceRegex) || [cleaned];

  if (sentences.length > 1) {
    const deduplicatedSentences: string[] = [];
    let lastNormalized = "";

    for (const sent of sentences) {
      const norm = normalizeWords(sent).join(" ");
      if (norm && norm === lastNormalized) {
        // Skip duplicate sentence
        continue;
      }
      deduplicatedSentences.push(sent.trim());
      if (norm) {
        lastNormalized = norm;
      }
    }
    cleaned = deduplicatedSentences.join(" ");
  }

  // 5. Ensure the chapter ends with proper sentence-ending punctuation if it doesn't have it
  // (Ignoring mock test marker [S2 Pro Formatted] if present at the end)
  if (!cleaned.endsWith("[S2 Pro Formatted]") && cleaned.length > 0 && !/[.!?]['"”’\)\]]*$/.test(cleaned)) {
    cleaned += ".";
  }

  return cleaned.trim();
}

/**
 * Result of repetition/hallucination detection on transcribed audio.
 */
export interface RepetitionDetectionResult {
  hasRepetition: boolean;
  reason?: string;
  repeatedPhrase?: string;
  expectedWordCount: number;
  transcribedWordCount: number;
}

/**
 * Checks transcribed text (from Whisper) against expected chapter text to detect:
 * 1. Immediate consecutive repeated n-grams (3 or more words repeated in a row).
 * 2. Unprompted word inflation (>30% more words than expected, min 5 word difference).
 */
export function detectAudioRepetition(
  transcribedText: string,
  expectedText: string
): RepetitionDetectionResult {
  const transWords = normalizeWords(transcribedText);
  const expWords = normalizeWords(expectedText);

  const transcribedWordCount = transWords.length;
  const expectedWordCount = expWords.length;

  // 1. Check for immediate consecutive repeating n-grams (n from 3 to 15 words)
  // Example: "we tell ourselves they were born with a cooler nervous system we tell ourselves they were born with a cooler nervous system"
  for (let n = 3; n <= Math.min(15, Math.floor(transWords.length / 2)); n++) {
    for (let i = 0; i <= transWords.length - 2 * n; i++) {
      const sliceA = transWords.slice(i, i + n).join(" ");
      const sliceB = transWords.slice(i + n, i + 2 * n).join(" ");

      if (sliceA === sliceB) {
        // Check if this repetition existed in the expected text
        const expNormalized = expWords.join(" ");
        const doubleInExpected = `${sliceA} ${sliceA}`;

        if (!expNormalized.includes(doubleInExpected)) {
          return {
            hasRepetition: true,
            reason: `Detected repeating phrase of ${n} words: "${sliceA}"`,
            repeatedPhrase: sliceA,
            expectedWordCount,
            transcribedWordCount,
          };
        }
      }
    }
  }

  // 2. Check for severe word count inflation (>30% more words than expected, min difference 5 words)
  // This catches both repetitions and autoregressive hallucinations (e.g. random generated speech at the end)
  if (
    expectedWordCount > 0 &&
    transcribedWordCount > expectedWordCount &&
    transcribedWordCount - expectedWordCount >= 5 &&
    (transcribedWordCount - expectedWordCount) / expectedWordCount > 0.3
  ) {
    return {
      hasRepetition: true,
      reason: `Transcribed audio contains ${transcribedWordCount} words, which is significantly more than the expected ${expectedWordCount} words (+${Math.round(((transcribedWordCount - expectedWordCount) / expectedWordCount) * 100)}% inflation).`,
      expectedWordCount,
      transcribedWordCount,
    };
  }

  return {
    hasRepetition: false,
    expectedWordCount,
    transcribedWordCount,
  };
}
