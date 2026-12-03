/** One publisher feed (fixed list, docs/DATA-SOURCES.md §3e). `id` is stored with every article and used by `GET /news?source=`. */
export type NewsFeed = { readonly id: string; readonly name: string; readonly url: string };

export const NEWS_FEEDS: readonly NewsFeed[] = [
  { id: 'coindesk', name: 'CoinDesk', url: 'https://www.coindesk.com/arc/outboundfeeds/rss/' },
  { id: 'cointelegraph', name: 'Cointelegraph', url: 'https://cointelegraph.com/rss' },
  { id: 'decrypt', name: 'Decrypt', url: 'https://decrypt.co/feed' },
  { id: 'bitcoinmagazine', name: 'Bitcoin Magazine', url: 'https://bitcoinmagazine.com/feed' },
  { id: 'theblock', name: 'The Block', url: 'https://www.theblock.co/rss.xml' },
];

/** An item as the feed delivers it: every text may contain HTML, nothing is checked yet. */
export type RawNewsItem = { title: string; link: string; summary: string; publishedAt: string | null; /** `content:encoded` / Atom `content`: HTML, often the whole article. */ content?: string };

/** HTTP cache headers of the last stored answer of a feed. */
export type FeedValidators = { etag: string | null; lastModified: string | null };

export type FeedResult = { notModified: true } | { notModified: false; items: RawNewsItem[]; validators: FeedValidators | null };

export const NEWS_PROVIDER = Symbol('NEWS_PROVIDER');

export interface NewsProvider {
  readonly name: 'rss' | 'mock';
  readonly feeds: readonly NewsFeed[];
  /** Throws `SourceError(code)`. */
  fetchFeed(feed: NewsFeed, validators: FeedValidators | null): Promise<FeedResult>;
}
