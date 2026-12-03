import type { PrismaService } from '../../prisma/prisma.service';
import { sanitizeArticle } from './article-html';
import { NEWS_FEEDS } from './news.types';

export const RESANITIZE_BATCH = 100;
export type ResanitizeResult = { checked: number; changed: number; skipped: number };

/**
 * The current cleaning rules for every stored article (after they changed). Reads and writes `content_html` only: no page request, no
 * LLM call, and no hash changes, so no article is enriched or embedded again. A second run changes nothing.
 */
export async function resanitizeArticles(prisma: PrismaService): Promise<ResanitizeResult> {
  const names = new Map(NEWS_FEEDS.map((f) => [f.id, f.name]));
  const result: ResanitizeResult = { checked: 0, changed: 0, skipped: 0 };
  for (let lastId = 0; ; ) {
    const rows = await prisma.newsArticle.findMany({
      where: { id: { gt: lastId }, contentHtml: { not: null } },
      orderBy: { id: 'asc' },
      take: RESANITIZE_BATCH,
      select: { id: true, url: true, title: true, source: true, contentHtml: true },
    });
    if (rows.length === 0) return result;
    lastId = rows.at(-1)!.id;
    for (const row of rows) {
      result.checked += 1;
      const html = sanitizeArticle(row.contentHtml!, { url: row.url, title: row.title, sourceName: names.get(row.source) ?? row.source });
      if (html === row.contentHtml) continue;
      // Only if nobody (a running server) wrote the text meanwhile; the next run looks at it again.
      const { count } = await prisma.newsArticle.updateMany({ where: { id: row.id, contentHtml: row.contentHtml }, data: { contentHtml: html } });
      result[count === 1 ? 'changed' : 'skipped'] += 1;
    }
  }
}
