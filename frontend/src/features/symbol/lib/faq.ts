/** First `n` sentences of a plain-text description (the "What is X?" answer, AC-SYM-08). */
export function firstSentences(text: string, n = 2): string {
  const parts = text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/);
  return parts.slice(0, n).join(' ');
}
