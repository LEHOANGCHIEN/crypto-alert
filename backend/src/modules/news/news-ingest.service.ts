import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SourceStatusRegistry } from '../sources/source-status.registry';
import { errorCode, SourceError } from '../sources/source.types';
import { TestResetRegistry } from '../sources/test-reset.registry';
import { cleanItem, SAME_TITLE_MS, type CleanNewsItem } from './news-item';
import { NEWS_PROVIDER, type FeedResult, type FeedValidators, type NewsFeed, type NewsProvider } from './news.types';
import { MockNewsProvider } from './providers/mock/mock-news.provider';

export const RETENTION_DAYS = 180;
const DAY_MS = 86_400_000;

export type IngestResult = { inserted: number; updated: number; skipped: number; failedFeeds: string[] };
type Fetched = { feed: NewsFeed; result?: FeedResult; error?: SourceError };

/** RSS items → `news_articles` (docs/DATA-SOURCES.md §3e). Headline, the publisher's summary as plain text and the link; never the article. */
@Injectable()
export class NewsIngestService implements OnModuleInit {
  private readonly log = new Logger('News');
  private readonly validators = new Map<string, FeedValidators | null>();

  constructor(
    private readonly prisma: PrismaService,
    @Inject(NEWS_PROVIDER) private readonly provider: NewsProvider,
    private readonly status: SourceStatusRegistry,
    private readonly resets: TestResetRegistry,
  ) {}

  onModuleInit(): void {
    this.status.registerCacheClearer('news', async () => {
      this.validators.clear();
      await this.prisma.newsArticle.deleteMany();
    });
    this.resets.register(async () => {
      this.validators.clear();
      if (this.provider instanceof MockNewsProvider) this.provider.reset();
    });
  }

  /** Age of the newest stored or changed article (boot catch-up). */
  async ageMs(): Promise<number> {
    const { _max } = await this.prisma.newsArticle.aggregate({ _max: { fetchedAt: true } });
    return _max.fetchedAt === null ? Infinity : Date.now() - _max.fetchedAt.getTime();
  }

  /** Job `news-ingest`: feeds are fetched together and stored one after the other in their fixed order, so the first one keeps a shared headline. */
  async run(): Promise<IngestResult> {
    const now = new Date();
    const total: IngestResult = { inserted: 0, updated: 0, skipped: 0, failedFeeds: [] };
    const seen = new Set<string>();
    const failures: Fetched[] = [];
    for (const f of await Promise.all(this.provider.feeds.map((feed) => this.fetch(feed)))) {
      if (!f.result) {
        failures.push(f);
        continue;
      }
      if (!f.result.notModified) {
        for (const raw of f.result.items) {
          const item = cleanItem(raw, now, f.feed.name);
          total[item === null || seen.has(item.url) ? 'skipped' : await this.store(f.feed, item, now)] += 1;
          if (item) seen.add(item.url);
        }
        this.validators.set(f.feed.id, f.result.validators); // only now: an answer that was not stored must be fetched again
      }
      this.status.success('news', new Date(), f.feed.id);
    }
    if (failures.length > 0) {
      const hasCache = (await this.prisma.newsArticle.findFirst({ select: { id: true } })) !== null;
      for (const { feed, error } of failures) {
        const code = `${feed.id}:${error!.code}`;
        this.status.failure('news', new SourceError(code), hasCache, feed.id);
        total.failedFeeds.push(code);
      }
      this.log.warn(`feeds failed: ${total.failedFeeds.join(', ')}`);
    }
    if (total.inserted > 0 || total.updated > 0) this.log.log(JSON.stringify(total));
    return total;
  }

  /** Job `news-retention`. */
  async deleteExpired(): Promise<number> {
    return (await this.prisma.newsArticle.deleteMany({ where: { publishedAt: { lt: new Date(Date.now() - RETENTION_DAYS * DAY_MS) } } })).count;
  }

  private async fetch(feed: NewsFeed): Promise<Fetched> {
    try {
      return { feed, result: await this.provider.fetchFeed(feed, this.validators.get(feed.id) ?? null) };
    } catch (e) {
      return { feed, error: new SourceError(errorCode(e)) };
    }
  }

  private async store(feed: NewsFeed, item: CleanNewsItem, now: Date): Promise<'inserted' | 'updated' | 'skipped'> {
    const old = await this.prisma.newsArticle.findUnique({ where: { url: item.url }, select: { id: true, source: true, contentHash: true } });
    if (old) {
      if (old.source !== feed.id || old.contentHash === item.contentHash) return 'skipped';
      // The AI text, sentiment and coins belong to the old content: cleared here, written again by `ai-news-enrich`. The publication time never moves.
      await this.prisma.$transaction([
        this.prisma.newsArticleCoin.deleteMany({ where: { articleId: old.id } }),
        this.prisma.newsArticle.update({
          where: { id: old.id },
          data: {
            title: item.title,
            titleNormHash: item.titleNormHash,
            sourceSummary: item.sourceSummary,
            contentHash: item.contentHash,
            fetchedAt: now,
            aiStatus: 'PENDING',
            aiAttempts: 0,
            aiContentHash: null,
            titleVi: null,
            summaryVi: null,
            summaryEn: null,
            sentiment: null,
            aiModel: null,
            aiAt: null,
          },
        }),
      ]);
      return 'updated';
    }
    const at = item.publishedAt.getTime();
    const copy = await this.prisma.newsArticle.findFirst({
      where: { titleNormHash: item.titleNormHash, publishedAt: { gte: new Date(at - SAME_TITLE_MS), lte: new Date(at + SAME_TITLE_MS) } },
      select: { id: true },
    });
    if (copy) return 'skipped';
    await this.prisma.newsArticle.create({ data: { source: feed.id, fetchedAt: now, ...item } });
    return 'inserted';
  }
}
