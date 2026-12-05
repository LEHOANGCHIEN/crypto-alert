import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppError } from '../../common/app-error';
import { escapeLike } from '../../common/like';
import { PrismaService } from '../../prisma/prisma.service';
import type { VectorLiteral } from '../ai/query-cache.repository';
import { QueryEmbeddingService } from '../ai/query-embedding.service';
import { CatalogService } from '../catalog/catalog.service';
import { SymbolRegistry } from '../market/symbol-registry';
import { SourceError } from '../sources/source.types';
import type { NewsListQueryDto, NewsSentimentName } from './dto/news.dto';
import { NewsContentService } from './news-content.service';
import { NewsTranslateService, validTranslation } from './news-translate.service';
import { decodeCursor, encodeCursor, type NewsCursor } from './news-cursor';
import { NewsVectorRepository, type NewsFilter } from './news-vector.repository';
import { NEWS_FEEDS, NEWS_PROVIDER, type NewsProvider } from './news.types';

export const PAGE_SIZE = 20;
export const SEMANTIC_MAX = 50;
export const RELATED_MAX = 5;

export type SearchMode = 'none' | 'keyword' | 'semantic';
export type NewsItem = {
  id: number;
  source: string;
  sourceName: string;
  url: string;
  title: string;
  titleVi: string | null;
  summaryVi: string | null;
  summaryEn: string | null;
  sentiment: NewsSentimentName | null;
  coins: { symbol: string; name: string }[];
  publishedAt: string;
};
export type NewsListItem = NewsItem & { sourceSummary: string };
/** One `search_news` result for the assistant (reviews/phase-7f-assistant.decision.md §3), texts in the asked language when stored. */
export type AssistantNewsItem = { id: number; title: string; source: string; publishedAt: string; summary: string; keyPoints: string[] };
export type NewsList = { items: NewsListItem[]; nextCursor: string | null; searchMode: SearchMode };
export type NewsArticleView = NewsListItem & {
  contentStatus: 'pending' | 'ok' | 'unavailable' | 'failed';
  contentHtml: string | null;
  /** Only a translation of exactly `contentHtml` (reviews/news-translate.decision.md). */
  contentHtmlVi: string | null;
  translatable: boolean;
  keyPoints: { vi: string[]; en: string[] };
  related: NewsItem[];
};

const SELECT = {
  id: true,
  source: true,
  url: true,
  title: true,
  titleNormHash: true,
  sourceSummary: true,
  titleVi: true,
  summaryVi: true,
  summaryEn: true,
  sentiment: true,
  publishedAt: true,
  coins: { select: { coin: { select: { binanceSymbol: true, name: true, marketCapRank: true } } } },
} satisfies Prisma.NewsArticleSelect;
type Row = Prisma.NewsArticleGetPayload<{ select: typeof SELECT }>;
/** Only the article page reads the full text. */
const ARTICLE_SELECT = { ...SELECT, contentStatus: true, contentHtml: true, contentHtmlVi: true, contentViHash: true, keyPointsVi: true, keyPointsEn: true } satisfies Prisma.NewsArticleSelect;

const NEWEST_FIRST = [{ publishedAt: 'desc' }, { id: 'desc' }] satisfies Prisma.NewsArticleOrderByWithRelationInput[];
const SOURCE_NAMES = new Map(NEWS_FEEDS.map((f) => [f.id, f.name]));
const EMPTY = { items: [], nextCursor: null };

function toItem(r: Row): NewsItem {
  return {
    id: r.id,
    source: r.source,
    sourceName: SOURCE_NAMES.get(r.source) ?? r.source,
    url: r.url,
    title: r.title,
    titleVi: r.titleVi,
    summaryVi: r.summaryVi,
    summaryEn: r.summaryEn,
    sentiment: r.sentiment === null ? null : (r.sentiment.toLowerCase() as NewsSentimentName),
    coins: r.coins
      .map((c) => c.coin)
      .sort((a, b) => (a.marketCapRank ?? Infinity) - (b.marketCapRank ?? Infinity) || a.name.localeCompare(b.name))
      .flatMap((c) => (c.binanceSymbol === null ? [] : [{ symbol: c.binanceSymbol, name: c.name }])), // a pair can be delisted later
    publishedAt: r.publishedAt.toISOString(),
  };
}
const toListItem = (r: Row): NewsListItem => ({ ...toItem(r), sourceSummary: r.sourceSummary });

/** API.md §3.14. Reads the DB only; the one exception is the cached query embedding of a logged-in search (translations: `NewsTranslateService`). */
@Injectable()
export class NewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly vectors: NewsVectorRepository,
    private readonly queries: QueryEmbeddingService,
    private readonly symbols: SymbolRegistry,
    private readonly catalog: CatalogService,
    @Inject(NEWS_PROVIDER) private readonly provider: NewsProvider,
    private readonly content: NewsContentService,
    private readonly translator: NewsTranslateService,
  ) {}

  sources(): { id: string; name: string }[] {
    return this.provider.feeds.map(({ id, name }) => ({ id, name }));
  }

  async list(query: NewsListQueryDto, loggedIn: boolean): Promise<NewsList> {
    const limit = query.limit ?? PAGE_SIZE;
    const cursor = query.cursor === undefined ? null : decodeCursor(query.cursor);
    if (cursor?.kind === 'rank' && query.q === undefined) throw new AppError('VALIDATION_ERROR', [{ field: 'cursor', code: 'INVALID_TYPE' }]);
    const filter: NewsFilter = { source: query.source, sentiment: query.sentiment?.toUpperCase() as NewsFilter['sentiment'] };
    let noSuchCoin = false;
    if (query.coin !== undefined) {
      await this.symbols.require(query.coin);
      const coin = await this.catalog.coinOf(query.coin);
      if (coin) filter.coingeckoId = coin.coingeckoId;
      else noSuchCoin = true;
    }

    if (query.q === undefined) return { ...(noSuchCoin ? EMPTY : await this.newest(filter, [], cursor, limit)), searchMode: 'none' };
    // A list keeps the mode of its first page: the cursor says which one that was.
    if (cursor?.kind !== 'time') {
      const vector = loggedIn ? await this.embed(query.q) : null;
      if (vector !== null) return { ...(noSuchCoin ? EMPTY : await this.semantic(vector, filter, cursor?.offset ?? 0, limit)), searchMode: 'semantic' };
      if (cursor) return { ...EMPTY, searchMode: 'keyword' }; // AI went off between two pages: the list ends here
    }
    const words = [...new Set(query.q.normalize('NFC').split(/\s+/))];
    return { ...(noSuchCoin ? EMPTY : await this.newest(filter, words, cursor, limit)), searchMode: 'keyword' };
  }

  async get(id: number): Promise<NewsArticleView> {
    const row = await this.prisma.newsArticle.findUnique({ where: { id }, select: ARTICLE_SELECT });
    if (!row) throw new AppError('NEWS_NOT_FOUND');
    const withheld = row.contentStatus === 'OK' && !this.content.isEnabled(); // `NEWS_FULLTEXT=off` also stops showing what is stored
    return {
      ...toListItem(row),
      contentStatus: withheld ? 'unavailable' : (row.contentStatus.toLowerCase() as NewsArticleView['contentStatus']),
      contentHtml: withheld ? null : row.contentHtml,
      contentHtmlVi: withheld ? null : validTranslation(row),
      translatable: this.translator.isTranslatable(row.contentStatus),
      keyPoints: { vi: row.keyPointsVi, en: row.keyPointsEn },
      related: (await this.byIds(await this.vectors.related(row, RELATED_MAX))).map(toItem),
    };
  }

  /**
   * The assistant's `search_news` (Phase 7f): the same semantic search as `GET /news?q=` (cached query embedding, budget
   * `llm:search`), limited to the last `days`; by keyword when embeddings are unavailable, and the newest news of the coin when
   * no article contains every word.
   */
  async searchForAssistant(input: { query: string; symbol?: string; days: number; locale: 'vi' | 'en'; limit: number; now?: number }): Promise<AssistantNewsItem[]> {
    const filter: NewsFilter = { since: new Date((input.now ?? Date.now()) - input.days * 86_400_000) };
    if (input.symbol !== undefined) {
      const coin = await this.catalog.coinOf(input.symbol);
      if (!coin) return []; // no catalog coin = no article can be tagged with it
      filter.coingeckoId = coin.coingeckoId;
    }
    const vector = await this.embed(input.query);
    let ids: number[];
    if (vector !== null) ids = await this.vectors.nearest(vector, filter, input.limit);
    else {
      const words = [...new Set(input.query.normalize('NFC').split(/[\s,.;:!?]+/).filter((w) => w.length >= 3))];
      ids = (await this.newest(filter, words, null, input.limit)).items.map((i) => i.id);
      if (ids.length === 0 && filter.coingeckoId !== undefined) ids = (await this.newest(filter, [], null, input.limit)).items.map((i) => i.id);
    }
    if (ids.length === 0) return [];
    const rows = await this.prisma.newsArticle.findMany({
      where: { id: { in: ids } },
      select: { id: true, source: true, title: true, titleVi: true, sourceSummary: true, summaryVi: true, summaryEn: true, keyPointsVi: true, keyPointsEn: true, publishedAt: true },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const vi = input.locale === 'vi';
    return ids.flatMap((id) => {
      const r = byId.get(id);
      if (!r) return [];
      return [
        {
          id: r.id,
          title: (vi ? r.titleVi : null) ?? r.title,
          source: SOURCE_NAMES.get(r.source) ?? r.source,
          publishedAt: r.publishedAt.toISOString(),
          summary: (vi ? r.summaryVi : r.summaryEn) ?? r.sourceSummary,
          keyPoints: vi ? r.keyPointsVi : r.keyPointsEn,
        },
      ];
    });
  }

  /** null = search by keyword instead: AI off, `llm:search` used up or a provider error. */
  private async embed(q: string): Promise<VectorLiteral | null> {
    if (!this.queries.isEnabled()) return null;
    try {
      return await this.queries.embed(q);
    } catch (e) {
      if (e instanceof SourceError) return null;
      throw e;
    }
  }

  /** Newest first, every word somewhere in the texts we show; keyset on (publishedAt, id). */
  private async newest(filter: NewsFilter, words: string[], cursor: NewsCursor | null, limit: number): Promise<Omit<NewsList, 'searchMode'>> {
    const and: Prisma.NewsArticleWhereInput[] = words.map((word) => {
      const contains = { contains: escapeLike(word), mode: 'insensitive' as const };
      return { OR: [{ title: contains }, { titleVi: contains }, { sourceSummary: contains }, { summaryVi: contains }, { summaryEn: contains }] };
    });
    if (cursor?.kind === 'time') and.push({ OR: [{ publishedAt: { lt: cursor.at } }, { publishedAt: cursor.at, id: { lt: cursor.id } }] });
    const rows = await this.prisma.newsArticle.findMany({
      where: {
        AND: and,
        source: filter.source,
        sentiment: filter.sentiment,
        ...(filter.since === undefined ? {} : { publishedAt: { gte: filter.since } }),
        ...(filter.coingeckoId === undefined ? {} : { coins: { some: { coingeckoId: filter.coingeckoId } } }),
      },
      orderBy: NEWEST_FIRST,
      take: limit + 1,
      select: SELECT,
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return { items: page.map(toListItem), nextCursor: rows.length > limit && last ? encodeCursor({ kind: 'time', at: last.publishedAt, id: last.id }) : null };
  }

  private async semantic(vector: VectorLiteral, filter: NewsFilter, offset: number, limit: number): Promise<Omit<NewsList, 'searchMode'>> {
    const ids = await this.vectors.nearest(vector, filter, SEMANTIC_MAX);
    const end = offset + limit;
    return { items: (await this.byIds(ids.slice(offset, end))).map(toListItem), nextCursor: end < ids.length ? encodeCursor({ kind: 'rank', offset: end }) : null };
  }

  /** The cited articles of assistant answers (an id deleted by the retention is simply missing). */
  async itemsByIds(ids: number[]): Promise<Map<number, NewsItem>> {
    return new Map((await this.byIds([...new Set(ids)])).map((r) => [r.id, toItem(r)]));
  }

  private async byIds(ids: number[]): Promise<Row[]> {
    if (ids.length === 0) return [];
    const rows = new Map((await this.prisma.newsArticle.findMany({ where: { id: { in: ids } }, select: SELECT })).map((r) => [r.id, r]));
    return ids.flatMap((id) => rows.get(id) ?? []);
  }
}
