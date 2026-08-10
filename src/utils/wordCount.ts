/**
 * Calculates the number of words in a given string.
 * Trims leading/trailing whitespace and splits by whitespace characters.
 * Returns 0 if text is null, undefined, or empty/whitespace.
 */
export function countWords(text: string | null | undefined): number {
  if (!text || typeof text !== "string") {
    return 0;
  }

  const trimmed = text.trim();
  if (trimmed === "") {
    return 0;
  }

  return trimmed.split(/\s+/).length;
}
