/** What one translation request may hold, and how many requests one article may cost (reviews/news-translate.decision.md §3). */
export const TRANSLATE_CHUNK_MAX = 6_000;
export const TRANSLATE_CHUNKS_MAX = 4;
/** Put between the translated part and the rest of an article that was too long; part of the stored Vietnamese HTML. */
export const UNTRANSLATED_NOTE = '<p><em>Phần còn lại chưa được dịch.</em></p>';

/** Elements without an end tag in the sanitized HTML (`<br />`, `<hr />`, `<img … />`). */
const VOID = new Set(['br', 'hr', 'img']);
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/g;

/**
 * The top-level elements of a sanitized article, in order. Together they are exactly the input: white space between two elements
 * stays with the one before it, text outside any element with the one after it.
 */
export function topLevelBlocks(html: string): string[] {
  const cuts: number[] = [];
  let depth = 0;
  for (const m of html.matchAll(TAG)) {
    const [whole, closing, rawName, attrs] = m;
    const name = rawName.toLowerCase();
    if (closing) depth = Math.max(0, depth - 1);
    else if (!VOID.has(name) && !attrs.trimEnd().endsWith('/')) depth += 1;
    if (depth === 0) cuts.push(m.index + whole.length);
  }
  const blocks: string[] = [];
  let start = 0;
  for (const cut of cuts) {
    if (cut <= start) continue;
    blocks.push(html.slice(start, cut));
    start = cut;
  }
  if (start < html.length) blocks.push(html.slice(start));
  // White space at the start of a block belongs to the one before it; white space alone is not a block.
  const out: string[] = [];
  for (const b of blocks) {
    const lead = out.length === 0 ? '' : /^\s*/.exec(b)![0];
    if (lead !== '') out[out.length - 1] += lead;
    const rest = b.slice(lead.length);
    if (rest === '') continue;
    if (out.length > 0 && out[out.length - 1].trim() === '') out[out.length - 1] += rest;
    else out.push(rest);
  }
  return out;
}

/** `translate`: sent as one request. Otherwise the HTML stays English where it is (a single block longer than one request). */
export type TranslationPart = { html: string; translate: boolean };
/** `rest`: what comes after the last request an article may cost; stays English after `UNTRANSLATED_NOTE`. */
export type TranslationPlan = { parts: TranslationPart[]; rest: string };

/** The blocks in order, grouped into at most 4 requests of at most 6,000 characters. */
export function planTranslation(html: string): TranslationPlan {
  const blocks = topLevelBlocks(html);
  const parts: TranslationPart[] = [];
  let chunks = 0;
  let current = '';
  const flush = (): void => {
    if (current === '') return;
    parts.push({ html: current, translate: true });
    chunks += 1;
    current = '';
  };
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    if (current !== '' && current.length + block.length > TRANSLATE_CHUNK_MAX) flush();
    if (chunks === TRANSLATE_CHUNKS_MAX) return { parts, rest: blocks.slice(i).join('') };
    if (block.length > TRANSLATE_CHUNK_MAX) {
      flush();
      if (chunks === TRANSLATE_CHUNKS_MAX) return { parts, rest: blocks.slice(i).join('') };
      parts.push({ html: block, translate: false });
    } else current += block;
  }
  flush();
  return { parts, rest: '' };
}

/** The Vietnamese article: every part in its place (translated or not), then the note and the English rest, if any. */
export function joinTranslation(plan: TranslationPlan, translated: string[]): string {
  let next = 0;
  const body = plan.parts.map((p) => (p.translate ? translated[next++] : p.html)).join('');
  return plan.rest.trim() === '' ? body : `${body}${UNTRANSLATED_NOTE}${plan.rest}`;
}

/** The tags of an HTML text in order (`p`, `/p`, `img` …) and its `href` / `src` values with the usual entities decoded. */
export function htmlShape(html: string): { tags: string[]; urls: string[] } {
  const tags: string[] = [];
  const urls: string[] = [];
  for (const [, closing, name, attrs] of html.matchAll(TAG)) {
    tags.push(`${closing}${name.toLowerCase()}`);
    for (const a of attrs.matchAll(/\b(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi)) urls.push(decodeEntities(a[1] ?? a[2] ?? a[3]));
  }
  return { tags, urls };
}

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', '#39': "'", '#x27': "'", '#34': '"' };
const decodeEntities = (s: string): string => s.replace(/&(amp|quot|apos|lt|gt|#39|#x27|#34);/gi, (_m, e: string) => ENTITIES[e.toLowerCase()]);

/** A translation keeps every tag in its order and every address unchanged; anything else is not stored. */
export function sameShape(source: string, translation: string): boolean {
  const a = htmlShape(source);
  const b = htmlShape(translation);
  return a.tags.length === b.tags.length && a.tags.every((t, i) => t === b.tags[i]) && a.urls.length === b.urls.length && a.urls.every((u, i) => u === b.urls[i]);
}
