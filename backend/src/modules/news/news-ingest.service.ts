import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SourceStatusRegistry } from '../sources/source-status.registry';
import { errorCode, SourceError } from '../sources/source.types';
import { TestResetRegistry } from '../sources/test-reset.registry';
import { articleHtml } from './article-html';
import { aiInputHashOf, fullTextData, NewsContentService } from './news-content.service';
import { cleanItem, SAME_TITLE_MS, type CleanNewsItem } from './news-item';
import { NEWS_PROVIDER, type FeedResult, type FeedValidators, type NewsFeed, type NewsProvider, type RawNewsItem } from './news.types';
import { MockNewsProvider } from './providers/mock/mock-news.provider';

export const RETENTION_DAYS = 180;
const DAY_MS = 86_400_000;

export type IngestResult = { inserted: number; updated: number; skipped: number; failedFeeds: string[] };
type Fetched = { feed: NewsFeed; result?: FeedResult; error?: SourceError };

/** RSS items → `news_articles` (docs/DATA-SOURCES.md §3e). Headline, the publisher's summary as plain text, the link, and the full text when the feed itself carries it. */
@Injectable()
export class NewsIngestService implements OnModuleInit {
  private readonly log = new Logger('News');
  private readonly validators = new Map<string, FeedValidators | null>();

  constructor(
    private readonly prisma: PrismaService,
    @Inject(NEWS_PROVIDER) private readonly provider: NewsProvider,
    private readonly content: NewsContentService,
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
          total[item === null || seen.has(item.url) ? 'skipped' : await this.store(f.feed, item, raw, now)] += 1;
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

  private async store(feed: NewsFeed, item: CleanNewsItem, raw: RawNewsItem, now: Date): Promise<'inserted' | 'updated' | 'skipped'> {
    const old = await this.prisma.newsArticle.findUnique({ where: { url: item.url }, select: { id: true, source: true, title: true, contentHash: true, contentStatus: true, contentHtml: true } });
    if (old) {
      if (old.source !== feed.id) return 'skipped';
      const changed = old.contentHash !== item.contentHash;
      if (changed) await this.update(old, item, now);
      if (old.contentStatus === 'PENDING') {
        const html = this.fullText(feed, item, raw);
        if (html !== null) await this.prisma.newsArticle.update({ where: { id: old.id }, data: fullTextData(item.title, html, now) });
      }
      return changed ? 'updated' : 'skipped';
    }
    const at = item.publishedAt.getTime();
    const copy = await this.prisma.newsArticle.findFirst({
      where: { titleNormHash: item.titleNormHash, publishedAt: { gte: new Date(at - SAME_TITLE_MS), lte: new Date(at + SAME_TITLE_MS) } },
      select: { id: true },
    });
    if (copy) return 'skipped';
    const html = this.fullText(feed, item, raw);
    await this.prisma.newsArticle.create({ data: { source: feed.id, fetchedAt: now, ...item, ...(html === null ? {} : fullTextData(item.title, html, now)) } });
    return 'inserted';
  }

  /** The text of the feed itself, when it is the whole article: then its page is never asked. */
  private fullText(feed: NewsFeed, item: CleanNewsItem, raw: RawNewsItem): string | null {
    return raw.content && this.content.isEnabled() ? articleHtml(raw.content, { url: item.url, title: item.title, sourceName: feed.name }) : null;
  }

  /** The publisher changed the title or the summary. The publication time never moves, a full text stays as it was fetched. */
  private async update(old: { id: number; title: string; contentHtml: string | null }, item: CleanNewsItem, now: Date): Promise<void> {
    const data = { title: item.title, titleNormHash: item.titleNormHash, sourceSummary: item.sourceSummary, contentHash: item.contentHash, fetchedAt: now };
    // With full text the AI never read the summary: when only that changed, its text is still right. (Not decided by the hash: `news:resanitize` may have cleaned the text since.)
    if (old.contentHtml !== null && old.title === item.title) {
      await this.prisma.newsArticle.update({ where: { id: old.id }, data });
      return;
    }
    // Else the AI text, sentiment and coins belong to the old content: cleared here, written again by `ai-news-enrich`.
    await this.prisma.$transaction([
      this.prisma.newsArticleCoin.deleteMany({ where: { articleId: old.id } }),
      this.prisma.newsArticle.update({
        where: { id: old.id },
        data: {
          ...data,
          aiStatus: 'PENDING',
          aiAttempts: 0,
          aiInputHash: old.contentHtml === null ? null : aiInputHashOf(item.title, old.contentHtml),
          aiContentHash: null,
          titleVi: null,
          summaryVi: null,
          summaryEn: null,
          keyPointsVi: [],
          keyPointsEn: [],
          sentiment: null,
          aiModel: null,
          aiAt: null,
        },
      }),
    ]);
  }
}
