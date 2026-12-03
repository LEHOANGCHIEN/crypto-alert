import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MockSourceControl } from '../../../sources/mock-source-control';
import { SourceError } from '../../../sources/source.types';
import { NEWS_FEEDS, type FeedResult, type NewsFeed, type NewsProvider, type RawNewsItem } from '../../news.types';

export type NewsFixture = { minutesAgo: number; title: string; link: string; summary: string };
export const loadNewsFixtures = (): Record<string, NewsFixture[]> => JSON.parse(readFileSync(join(__dirname, 'fixtures', 'feeds.json'), 'utf8')) as Record<string, NewsFixture[]>;

/** Three feeds with 16 items each (`fixtures/feeds.json`, "N minutes ago" counted from the last reset). Goes through the same ingest rules as the real feeds. */
export class MockNewsProvider implements NewsProvider {
  readonly name = 'mock' as const;
  readonly feeds: readonly NewsFeed[];
  private readonly fixtures = loadNewsFixtures();
  private current = new Map<string, { items: RawNewsItem[]; error: string | null }>();

  constructor(private readonly control: MockSourceControl) {
    this.feeds = NEWS_FEEDS.filter((f) => f.id in this.fixtures);
    this.reset();
  }

  async fetchFeed(feed: NewsFeed): Promise<FeedResult> {
    this.control.assertWorking('news');
    const { items, error } = this.current.get(feed.id)!;
    if (error !== null) throw new SourceError(error);
    return { notModified: false, items: items.map((i) => ({ ...i })), validators: null };
  }

  /** `POST /test/news/feed`; false = no such mock feed. */
  setFeed(id: string, items: RawNewsItem[], error: string | null): boolean {
    if (!this.current.has(id)) return false;
    this.current.set(id, { items, error });
    return true;
  }

  reset(now: number = Date.now()): void {
    this.current = new Map(
      this.feeds.map((f) => [f.id, { error: null, items: this.fixtures[f.id].map(({ minutesAgo, ...item }) => ({ ...item, publishedAt: new Date(now - minutesAgo * 60_000).toISOString() })) }]),
    );
  }
}
