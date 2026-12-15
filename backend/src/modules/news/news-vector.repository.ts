import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { VectorLiteral } from '../ai/query-cache.repository';

/** `since` is set only by the assistant's `search_news` (Phase 7f); `GET /news` never sets it. */
export type NewsFilter = { coingeckoId?: string; sentiment?: 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE'; source?: string; since?: Date };
export type EmbedDue = { id: number; title: string; sourceSummary: string; contentHash: string };

/** All SQL on `news_articles.embedding` (Prisma has no vector type; DATABASE.md, "Phase 7d" migration notes). */
@Injectable()
export class NewsVectorRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Articles without an embedding of their current text, newest first. */
  due(limit: number): Promise<EmbedDue[]> {
    return this.prisma.$queryRaw<EmbedDue[]>(Prisma.sql`
      SELECT id, title, source_summary AS "sourceSummary", content_hash AS "contentHash"
      FROM news_articles
      WHERE embedding_hash IS DISTINCT FROM content_hash
      ORDER BY published_at DESC, id DESC
      LIMIT ${limit}`);
  }

  /** Writes only while the article still has the text that was embedded. */
  async save(id: number, contentHash: string, embedding: VectorLiteral): Promise<boolean> {
    return (await this.prisma.$executeRaw(Prisma.sql`UPDATE news_articles SET embedding = ${embedding}::vector, embedding_hash = content_hash WHERE id = ${id} AND content_hash = ${contentHash}`)) > 0;
  }

  /** Ids of the articles nearest to `query` (cosine), most similar first. */
  async nearest(query: VectorLiteral, filter: NewsFilter, limit: number): Promise<number[]> {
    const where = [
      ...(filter.coingeckoId === undefined ? [] : [Prisma.sql`AND EXISTS (SELECT 1 FROM news_article_coins c WHERE c.article_id = a.id AND c.coingecko_id = ${filter.coingeckoId})`]),
      ...(filter.sentiment === undefined ? [] : [Prisma.sql`AND a.sentiment = ${filter.sentiment}::news_sentiment`]),
      ...(filter.source === undefined ? [] : [Prisma.sql`AND a.source = ${filter.source}`]),
      ...(filter.since === undefined ? [] : [Prisma.sql`AND a.published_at >= ${filter.since}`]),
    ];
    return this.search(query, where, limit, where.length > 0);
  }

  /** Ids nearest to the stored embedding of `article`, without itself and without copies of the same headline; `[]` when it has none. */
  async related(article: { id: number; titleNormHash: string }, limit: number): Promise<number[]> {
    const [own] = await this.prisma.$queryRaw<{ embedding: string | null }[]>(Prisma.sql`SELECT embedding::text AS embedding FROM news_articles WHERE id = ${article.id}`);
    if (!own?.embedding) return [];
    return this.search(own.embedding, [Prisma.sql`AND a.id <> ${article.id} AND a.title_norm_hash <> ${article.titleNormHash}`], limit, false);
  }

  /**
   * The HNSW index is approximate and applies conditions only after the index scan, so a selective filter could lose results:
   * `exact` scans all rows (≤ 180 days of headlines). Otherwise the index looks at many more candidates than are returned.
   */
  private async search(vector: VectorLiteral, conditions: Prisma.Sql[], limit: number, exact: boolean): Promise<number[]> {
    const [, rows] = await this.prisma.$transaction([
      this.prisma.$executeRawUnsafe(exact ? 'SET LOCAL enable_indexscan = off' : 'SET LOCAL hnsw.ef_search = 200'),
      this.prisma.$queryRaw<{ id: number }[]>(Prisma.sql`
        SELECT id FROM (
          SELECT a.id, a.embedding <=> ${vector}::vector AS distance FROM news_articles a
          WHERE a.embedding IS NOT NULL ${conditions.length > 0 ? Prisma.join(conditions, ' ') : Prisma.empty}
          ORDER BY distance LIMIT ${limit}
        ) n ORDER BY distance, id DESC`),
    ]);
    return rows.map((r) => r.id);
  }
}
