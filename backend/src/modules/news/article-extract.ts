import { Readability } from '@mozilla/readability';
import { JSDOM, VirtualConsole } from 'jsdom';

/** schema.org flag of publishers that show only a teaser without a subscription. */
const PAYWALLED = /"isAccessibleForFree"\s*:\s*"?false\b/i;

/** Removes whole `<tag …>…</tag>` elements without parsing: most of a news page is scripts and styles (an unclosed one ends the page). */
export function dropElements(html: string, tags: readonly string[]): string {
  let out = html;
  for (const tag of tags) {
    const lower = out.toLowerCase();
    const parts: string[] = [];
    let from = 0;
    for (;;) {
      const start = lower.indexOf(`<${tag}`, from);
      if (start < 0) break;
      const end = lower.indexOf(`</${tag}`, start);
      parts.push(out.slice(from, start));
      const close = end < 0 ? -1 : lower.indexOf('>', end);
      from = close < 0 ? out.length : close + 1;
    }
    out = parts.join('') + out.slice(from);
  }
  return out;
}

/** The main content of an article page as HTML (not sanitized yet), or null. No script runs and nothing is loaded: jsdom only parses. */
export function extractArticle(html: string, url: string): string | null {
  if (PAYWALLED.test(html)) return null;
  const dom = new JSDOM(dropElements(html, ['script', 'style', 'svg']), { url, virtualConsole: new VirtualConsole() });
  try {
    return new Readability(dom.window.document).parse()?.content ?? null;
  } finally {
    dom.window.close();
  }
}
