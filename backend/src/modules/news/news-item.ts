import { cutAtWord, decodeEntities, htmlToText } from '../../common/plain-text';
import { sha256 } from '../../common/sha256';
import type { RawNewsItem } from './news.types';

export const TITLE_MAX = 300;
export const SUMMARY_MAX = 600;
export const URL_MAX = 1000;
export const MAX_AGE_MS = 30 * 86_400_000;
export const SAME_TITLE_MS = 86_400_000;

const TRACKING = /^(utm_.*|ref|fbclid)$/i;

/** https, without fragment and tracking parameters; null when it is not an http(s) link we can store. */
export function canonicalUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(decodeEntities(raw.trim()));
  } catch {
    return null;
  }
  if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.username || u.password) return null;
  u.protocol = 'https:';
  u.hash = '';
  for (const key of [...u.searchParams.keys()]) if (TRACKING.test(key)) u.searchParams.delete(key);
  return u.href.length <= URL_MAX ? u.href : null;
}

/** WordPress adds "This post <title> first appeared on <site>…" to every summary. */
const WORDPRESS_FOOTER = /\s*\b(?:This|The) post .{1,400}? (?:first appeared|appeared first) on .{1,200}$/;

const oneLine = (html: string): string => htmlToText(html).replace(/\s+/g, ' ').trim();

/** A headline that the summary repeats ends at punctuation or before a new sentence; "Bitcoin falls below…" does not repeat "Bitcoin falls". */
const AFTER_TITLE = /^(?:$|\s*[.:;!?–—|]|\s+["'“‘(]?\p{Lu})/u;

/** Some feeds start the summary with "<source> <title>" or "<title>" (Bitcoin Magazine): the page already shows both. */
export function dropRepeatedLead(summary: string, sourceName: string, title: string): string {
  const starts = (lead: string) => summary.slice(0, lead.length).toLowerCase() === lead.toLowerCase();
  const withSource = `${sourceName} ${title}`;
  const lead = starts(withSource) ? withSource : starts(title) ? title : '';
  const rest = summary.slice(lead.length);
  return lead !== '' && AFTER_TITLE.test(rest) ? rest.replace(/^[\s.:;!?–—|]+/, '') : summary;
}

/** Same headline = same letters and digits, whatever the case and punctuation. */
export function normalizeTitle(title: string): string {
  const lower = title.normalize('NFKC').toLowerCase();
  return lower.replace(/[^\p{L}\p{N}]+/gu, ' ').trim() || lower;
}

/** The text the AI results belong to (docs/AI.md §1). */
export const contentHashOf = (title: string, sourceSummary: string): string => sha256(`${title}\n${sourceSummary}`);

export type CleanNewsItem = { url: string; title: string; titleNormHash: string; sourceSummary: string; contentHash: string; publishedAt: Date };

/** The fields we store, as plain text; null = not stored (no title, no usable link, older than 30 days). */
export function cleanItem(raw: RawNewsItem, now: Date, sourceName = ''): CleanNewsItem | null {
  const url = canonicalUrl(raw.link);
  const fullTitle = oneLine(raw.title);
  const title = cutAtWord(fullTitle, TITLE_MAX);
  if (url === null || title === '') return null;
  const parsed = raw.publishedAt === null ? Number.NaN : Date.parse(raw.publishedAt);
  const publishedAt = Number.isNaN(parsed) || parsed > now.getTime() ? now : new Date(parsed);
  if (publishedAt.getTime() < now.getTime() - MAX_AGE_MS) return null;
  const sourceSummary = cutAtWord(dropRepeatedLead(oneLine(raw.summary).replace(WORDPRESS_FOOTER, ''), sourceName, fullTitle), SUMMARY_MAX);
  return { url, title, titleNormHash: sha256(normalizeTitle(title)), sourceSummary, contentHash: contentHashOf(title, sourceSummary), publishedAt };
}
