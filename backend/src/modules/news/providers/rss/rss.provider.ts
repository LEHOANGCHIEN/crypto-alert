import { errorCode, SourceError } from '../../../sources/source.types';
import { NEWS_FEEDS, type FeedResult, type FeedValidators, type NewsFeed, type NewsProvider } from '../../news.types';
import { parseFeed } from './rss.parser';

export const FEED_TIMEOUT_MS = 10_000;
export const FEED_MAX_BYTES = 5_000_000;

const VERSION = process.env.npm_package_version ?? '0.1.0';
/** Says who is asking; the address is our public site, never a person. */
export const userAgent = (publicUrl: string): string => `CryptoAlert/${VERSION}${publicUrl ? ` (+${publicUrl})` : ''}`;

async function readBody(res: Response): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = res.body?.getReader();
  if (!reader) return '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > FEED_MAX_BYTES) {
      await reader.cancel();
      throw new SourceError('TOO_LARGE');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** The publishers' public RSS/Atom feeds (no key, conditional requests). */
export class RssNewsProvider implements NewsProvider {
  readonly name = 'rss' as const;
  readonly feeds = NEWS_FEEDS;
  private readonly agent: string;

  constructor(
    publicUrl: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {
    this.agent = userAgent(publicUrl);
  }

  async fetchFeed(feed: NewsFeed, validators: FeedValidators | null): Promise<FeedResult> {
    const headers: Record<string, string> = { 'user-agent': this.agent, accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9' };
    if (validators?.etag) headers['if-none-match'] = validators.etag;
    if (validators?.lastModified) headers['if-modified-since'] = validators.lastModified;
    try {
      const res = await this.fetchFn(feed.url, { headers, signal: AbortSignal.timeout(FEED_TIMEOUT_MS) });
      if (res.status === 304) return { notModified: true };
      if (!res.ok) throw new SourceError(`HTTP_${res.status}`);
      const items = parseFeed(await readBody(res));
      return { notModified: false, items, validators: { etag: res.headers.get('etag'), lastModified: res.headers.get('last-modified') } };
    } catch (e) {
      throw new SourceError(errorCode(e));
    }
  }
}
