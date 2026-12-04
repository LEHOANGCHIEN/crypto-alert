export type TextPart = { text: string; href?: string };

const URL_PATTERN = /https?:\/\/[^\s<>"']+/gi;

/** The address without the punctuation of the sentence around it: "(see https://a.com/x)." → "https://a.com/x". */
function trimEnd(url: string): string {
  let end = url;
  for (;;) {
    const last = end.at(-1)!;
    const closesOwnBracket = last === ')' && end.split('(').length >= end.split(')').length;
    if (!/[.,;:!?)\]}…]/.test(last) || closesOwnBracket) return end;
    end = end.slice(0, -1);
  }
}

/** Only real http(s) addresses; `https://bank.com@evil.com` would show one site and open another. */
function isSafe(url: string): boolean {
  try {
    const u = new URL(url);
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.username === '' && u.password === '' && u.hostname.includes('.');
  } catch {
    return false;
  }
}

/** Cuts plain text into texts and http(s) links. Joining all `text` parts gives the input back. */
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let from = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    const url = trimEnd(match[0]);
    if (!isSafe(url)) continue;
    if (match.index > from) parts.push({ text: text.slice(from, match.index) });
    parts.push({ text: url, href: url });
    from = match.index + url.length;
  }
  if (from < text.length) parts.push({ text: text.slice(from) });
  return parts;
}
