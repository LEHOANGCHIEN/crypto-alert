import { ANSWER_TEXT_MAX, TITLE_MAX, type StoredCitation } from './assistant.types';

/**
 * Post-processing of the model's final text on the server (reviews/phase-7f-assistant.decision.md §4, plan §8). The result is plain
 * text that the frontend renders with its own small parser; it never contains `<` or `>`, and its only `[n]` markers are ours.
 */

/** `[[…]]` markers: `[[news:<id>]]` or anything else the model wrote between double brackets. */
const MARKER = /[ \t]*\[\[([^[\]\n]{0,100})\]\]/g;
/** A `[12]` the model wrote itself (not part of a `[[…]]` marker). */
const OWN_NUMBER = /(?<!\[)\[(\d{1,4})\](?!\])/g;

/** Cuts to `max` characters (code points) at a word; never in the middle of a character. */
export function cutAtWord(text: string, max: number): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  const head = chars.slice(0, max).join('');
  if (/\s/.test(chars[max])) return head.trimEnd(); // the cut falls between two words
  const space = head.search(/\s\S*$/);
  return (space > max / 2 ? head.slice(0, space) : head).trimEnd();
}

export type ProcessedAnswer = { text: string; citations: StoredCitation[] };

/**
 * 1. `[<digits>]` written by the model → `(<digits>)`; 2. strip `<` and `>`; 3. `[[news:<id>]]` with an id that `search_news`
 * returned in this turn → `[n]` numbered by first appearance, every other `[[…]]` dropped with the spaces before it;
 * 4. trailing spaces of lines removed, trimmed, cut to 6,000 characters at a word. An empty result is returned as `''`.
 */
export function postProcess(raw: string, validNewsIds: ReadonlySet<number>): ProcessedAnswer {
  const numbers = new Map<number, number>();
  let text = raw.replace(OWN_NUMBER, '($1)').replace(/[<>]/g, '');
  text = text.replace(MARKER, (whole, inner: string) => {
    const m = /^news:(\d{1,10})$/.exec(inner.trim());
    const id = m ? Number(m[1]) : NaN;
    if (!validNewsIds.has(id)) return '';
    let n = numbers.get(id);
    if (n === undefined) numbers.set(id, (n = numbers.size + 1));
    return `${whole.slice(0, whole.indexOf('[['))}[${n}]`;
  });
  text = text
    .split('\n')
    .map((l) => l.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  text = cutAtWord(text, ANSWER_TEXT_MAX);
  // A citation cut off by the 6,000 limit is no citation.
  const citations = [...numbers.entries()].map(([newsId, n]) => ({ n, newsId })).filter((c) => text.includes(`[${c.n}]`));
  return { text, citations };
}

/** The earlier answers sent back as context: plain text without our `[n]` markers (tool results of earlier turns are not resent). */
export const historyText = (text: string): string => text.replace(/[ \t]?\[\d{1,3}\]/g, '');

/** Conversation title: the first user message on one line, cut at a word, ≤ 80 characters. */
export function conversationTitle(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim();
  if (Array.from(line).length <= TITLE_MAX) return line;
  return `${cutAtWord(line, TITLE_MAX - 1)}…`;
}
