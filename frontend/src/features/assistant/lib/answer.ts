/**
 * Our own small parser for assistant answers (reviews/phase-7f-assistant.decision.md §4): paragraphs, "- " bullets, "1. " numbered
 * lists, **bold** and [n] citation markers. Everything else stays text: the result is rendered as React text nodes, never as HTML.
 */
export type Inline = { type: 'text'; text: string } | { type: 'bold'; text: string; numeric: boolean } | { type: 'cite'; n: number };
export type Block = { type: 'p'; lines: Inline[][] } | { type: 'ul'; items: Inline[][] } | { type: 'ol'; start: number; items: Inline[][] };

const BULLET = /^\s*[-•]\s+(.*)$/;
const NUMBERED = /^\s*(\d{1,3})\.\s+(.*)$/;
const INLINE = /\*\*([^*\n]+?)\*\*|\[(\d{1,3})\]/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push({ type: 'text', text: text.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ type: 'bold', text: m[1], numeric: /\d/.test(m[1]) });
    else out.push({ type: 'cite', n: Number(m[2]) });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ type: 'text', text: text.slice(last) });
  return out;
}

export function parseAnswer(text: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    const prev = blocks.at(-1);
    if (line.trim() === '') {
      blocks.push({ type: 'p', lines: [] }); // a blank line ends the block before it
      continue;
    }
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    if (bullet) {
      if (prev?.type === 'ul') prev.items.push(parseInline(bullet[1]));
      else blocks.push({ type: 'ul', items: [parseInline(bullet[1])] });
    } else if (numbered) {
      if (prev?.type === 'ol') prev.items.push(parseInline(numbered[2]));
      else blocks.push({ type: 'ol', start: Number(numbered[1]), items: [parseInline(numbered[2])] });
    } else if (prev?.type === 'p' && prev.lines.length > 0) prev.lines.push(parseInline(line.trim()));
    else blocks.push({ type: 'p', lines: [parseInline(line.trim())] });
  }
  return blocks.filter((b) => b.type !== 'p' || b.lines.length > 0);
}
