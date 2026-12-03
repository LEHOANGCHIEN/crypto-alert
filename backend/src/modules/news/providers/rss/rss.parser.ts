import { XMLParser } from 'fast-xml-parser';
import { SourceError } from '../../../sources/source.types';
import type { RawNewsItem } from '../../news.types';

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#text', parseTagValue: false, parseAttributeValue: false, trimValues: true });

type Node = Record<string, unknown>;
const node = (v: unknown): Node | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Node) : null);
const list = (v: unknown): unknown[] => (v === undefined || v === null || v === '' ? [] : Array.isArray(v) ? v : [v]);

/** Text of an element with or without attributes (`<title type="html">…`); of several elements the first one that has text. */
function text(v: unknown): string {
  for (const x of list(v)) {
    const s = typeof x === 'string' ? x : node(x)?.['#text'];
    if (typeof s === 'string' && s !== '') return s;
  }
  return '';
}

/** The key is missing when the feed has no full text. */
function content(v: unknown): { content?: string } {
  const html = text(v);
  return html === '' ? {} : { content: html };
}

/** Atom: `<link rel="alternate" href="…">` (rel is optional). */
function atomLink(v: unknown): string {
  const links = list(v).map(node).filter((l): l is Node => l !== null);
  const link = links.find((l) => l['@rel'] === undefined || l['@rel'] === 'alternate');
  return typeof link?.['@href'] === 'string' ? link['@href'] : '';
}

/**
 * RSS 2.0 or Atom → title, link, the publisher's own summary, the date and the full text when the feed carries it
 * (`content:encoded`, `<content>`). Throws `INVALID_RESPONSE` for anything that is not a feed.
 */
export function parseFeed(xml: string): RawNewsItem[] {
  let doc: Node | null;
  try {
    doc = node(parser.parse(xml));
  } catch {
    throw new SourceError('INVALID_RESPONSE');
  }
  const rss = node(doc?.rss);
  const channel = node(rss?.channel);
  if (channel) {
    return list(channel.item).map(node).filter((i): i is Node => i !== null).map((i) => ({
      title: text(i.title),
      link: text(i.link),
      summary: text(i.description),
      publishedAt: text(i.pubDate) || text(i['dc:date']) || null,
      ...content(i['content:encoded']),
    })); // prettier-ignore
  }
  const feed = node(doc?.feed);
  if (feed) {
    return list(feed.entry).map(node).filter((e): e is Node => e !== null).map((e) => ({
      title: text(e.title),
      link: atomLink(e.link),
      summary: text(e.summary),
      publishedAt: text(e.published) || text(e.updated) || null,
      ...content(e.content),
    })); // prettier-ignore
  }
  throw new SourceError('INVALID_RESPONSE');
}
