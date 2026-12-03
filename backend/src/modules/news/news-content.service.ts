import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { sha256 } from '../../common/sha256';
import { PrismaService } from '../../prisma/prisma.service';
import { errorCode, SourceError } from '../sources/source.types';
import { TestResetRegistry } from '../sources/test-reset.registry';
import { extractArticle } from './article-extract';
import { aiText, articleHtml } from './article-html';
import { ARTICLE_PAGE_PROVIDER, isTransient, siteOf, type ArticlePage, type ArticlePageProvider } from './article-page.types';
import { NEWS_FEEDS } from './news.types';
import { MockArticleProvider } from './providers/mock/mock-article.provider';

export const CONTENT_PER_RUN = 20;
export const CONTENT_MAX_ATTEMPTS = 2;

export type ContentRun = { ok: number; unavailable: number; failed: number };
export type ContentCounts = { pending: number; ok: number; unavailable: number; failed: number };
type Due = { id: number; url: string; source: string; title: string; contentAttempts: number };
type Outcome = { html: string } | { html: null; transient: boolean };

/** Not decided yet. A `FAILED` article always has a try left: after the last one it is `UNAVAILABLE`. */
const DUE = { contentStatus: { in: ['PENDING', 'FAILED'] } } satisfies Prisma.NewsArticleWhereInput;

/** Hash of what the AI reads of an article with full text (docs/AI.md §1). */
export const aiInputHashOf = (title: string, html: string): string => sha256(`${title}\n${aiText(html)}`);

/** The columns of an article whose full text arrived. Its AI text is made again from it, once; the old one stays until then. */
export const fullTextData = (title: string, html: string, now: Date) =>
  ({ contentHtml: html, contentStatus: 'OK', contentFetchedAt: now, aiInputHash: aiInputHashOf(title, html), aiStatus: 'PENDING', aiAttempts: 0 }) satisfies Prisma.NewsArticleUpdateInput;

/** Full text of the articles whose feed does not carry it: each page is asked once (a network failure: twice), in the job only (decision 7d §13). */
@Injectable()
export class NewsContentService implements OnModuleInit {
  private readonly log = new Logger('NewsContent');
  private readonly feeds = new Map(NEWS_FEEDS.map((f) => [f.id, f]));

  constructor(
    private readonly prisma: PrismaService,
    @Inject(ARTICLE_PAGE_PROVIDER) private readonly pages: ArticlePageProvider,
    private readonly resets: TestResetRegistry,
  ) {}

  onModuleInit(): void {
    this.resets.register(async () => {
      if (this.pages instanceof MockArticleProvider) this.pages.reset();
    });
  }

  isEnabled(): boolean {
    return this.pages.name !== 'off';
  }

  async hasWork(): Promise<boolean> {
    return this.isEnabled() && (await this.prisma.newsArticle.findFirst({ where: DUE, select: { id: true } })) !== null;
  }

  /** Job `news-content`: newest first. */
  async run(): Promise<ContentRun> {
    const result: ContentRun = { ok: 0, unavailable: 0, failed: 0 };
    if (!this.isEnabled()) return result;
    const due = await this.prisma.newsArticle.findMany({
      where: DUE,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: CONTENT_PER_RUN,
      select: { id: true, url: true, source: true, title: true, contentAttempts: true },
    });
    let longestParseMs = 0;
    const codes: Record<string, number> = {};
    for (const article of due) {
      let outcome: Outcome;
      try {
        const page = await this.fetch(article);
        const start = performance.now();
        outcome = this.read(page, article);
        longestParseMs = Math.max(longestParseMs, Math.round(performance.now() - start));
      } catch (e) {
        if (!(e instanceof SourceError)) throw e;
        outcome = { html: null, transient: isTransient(e.code) };
        const key = `${article.source}:${e.code}`;
        codes[key] = (codes[key] ?? 0) + 1;
      }
      const status = await this.save(article, outcome);
      if (status !== null) result[status] += 1;
    }
    if (due.length > 0) this.log.log(JSON.stringify({ ...result, longestParseMs, codes }));
    return result;
  }

  /** `/health` → `sources.news.content` */
  async counts(): Promise<ContentCounts> {
    const counts: ContentCounts = { pending: 0, ok: 0, unavailable: 0, failed: 0 };
    for (const row of await this.prisma.newsArticle.groupBy({ by: ['contentStatus'], _count: true })) counts[row.contentStatus.toLowerCase() as keyof ContentCounts] = row._count;
    return counts;
  }

  private fetch(article: Due): Promise<ArticlePage> {
    const feed = this.feeds.get(article.source);
    if (!feed) throw new SourceError('UNKNOWN_FEED');
    return this.pages.fetchPage(article.url, siteOf(feed.url));
  }

  /** A page the parser cannot handle is one without a readable article. */
  private read(page: ArticlePage, article: Due): Outcome {
    try {
      const raw = extractArticle(page.html, page.url);
      const html = raw === null ? null : articleHtml(raw, { url: page.url, title: article.title, sourceName: this.feeds.get(article.source)!.name });
      return html === null ? { html, transient: false } : { html };
    } catch (e) {
      this.log.warn(`article ${article.id} could not be parsed: ${errorCode(e)}`);
      return { html: null, transient: false };
    }
  }

  /** null = the article is gone or the feed delivered its text while the page was being fetched. */
  private async save(article: Due, outcome: Outcome): Promise<keyof ContentRun | null> {
    const now = new Date();
    const contentAttempts = article.contentAttempts + 1;
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.newsArticle.findUnique({ where: { id: article.id }, select: { title: true, contentStatus: true } }); // the feed may have changed the title meanwhile
      if (!row || row.contentStatus === 'OK') return null;
      if (outcome.html !== null) {
        await tx.newsArticle.update({ where: { id: article.id }, data: { ...fullTextData(row.title, outcome.html, now), contentAttempts } });
        return 'ok';
      }
      const contentStatus = outcome.transient && contentAttempts < CONTENT_MAX_ATTEMPTS ? 'FAILED' : 'UNAVAILABLE';
      await tx.newsArticle.update({ where: { id: article.id }, data: { contentStatus, contentAttempts, contentFetchedAt: now } });
      return contentStatus === 'FAILED' ? 'failed' : 'unavailable';
    });
  }
}
