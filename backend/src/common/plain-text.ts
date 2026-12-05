/** AI answers are plain text by contract: `<` and `>` never reach the database, so nothing can ever look like a tag (nor NUL, which Postgres cannot store). */
export const stripAngleBrackets = (text: string): string => text.replace(/[<>]/g, '').replaceAll('\u0000', '').trim();

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„', ndash: '–', mdash: '—', hellip: '…', bull: '•', middot: '·',
  euro: '€', pound: '£', yen: '¥', cent: '¢', copy: '©', reg: '®', trade: '™', deg: '°', times: '×', laquo: '«', raquo: '»',
}; // prettier-ignore

/** Decodes numeric and common named HTML entities, once; anything unknown stays as written. */
export function decodeEntities(text: string): string {
  return text.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,8}));/gi, (match, dec?: string, hex?: string, name?: string) => {
    if (name) return NAMED[name] ?? match;
    const code = dec ? parseInt(dec, 10) : parseInt(hex!, 16);
    if (code === 0xa0) return ' ';
    const valid = code >= 0x20 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
    return valid ? String.fromCodePoint(code) : ' ';
  });
}

/** HTML from an external source → plain text: tags (and script/style bodies) removed, entities decoded, whitespace tidied. Only ever rendered as text. */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
      .replace(/<\s*br\s*\/?\s*>/gi, '\n')
      .replace(/<\s*\/\s*p\s*>/gi, '\n\n')
      .replace(/<\s*[/!?a-z][^>]*>/gi, ''), // "BTC <$60K, ETH >$2K" is text, not a tag
  )
    .replaceAll('\u0000', '') // Postgres cannot store NUL
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** At most `max` characters including the "…", cut at the last space when there is one in the second half. */
export function cutAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = text.slice(0, max - 1);
  const space = /\s/.test(text[max - 1]) ? head.length : head.lastIndexOf(' ');
  return `${(space > max / 2 ? head.slice(0, space) : head.replace(/[\ud800-\udbff]$/, '')).trimEnd()}…`;
}

/**
 * A text at most twice too long, shortened to `max` characters at a natural end: after the last whole sentence that keeps at least
 * half of `max`, else at the last space in the second half with "…". Anything else (much too long, or no such end) is returned as it
 * was, so a length check still refuses it: a model's slightly long summary is kept, a run-away or broken one is not.
 */
export function clampAtBoundary(text: string, max: number): string {
  if (text.length <= max || text.length > 2 * max) return text;
  let sentenceEnd = -1;
  for (const m of text.slice(0, max).matchAll(/[.!?…]["'”’)]?(?=\s)/g)) sentenceEnd = m.index + m[0].length;
  if (sentenceEnd >= max / 2) return text.slice(0, sentenceEnd);
  const head = text.slice(0, max - 1);
  const space = head.lastIndexOf(' ');
  return space >= max / 2 ? `${head.slice(0, space).trimEnd()}…` : text;
}
