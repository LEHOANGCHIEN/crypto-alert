import { sha256 } from '../../common/sha256';
import type { PrismaService } from '../../prisma/prisma.service';
import { sanitizeArticle } from './article-html';
import { validTranslation } from './news-translate.service';
import { NEWS_FEEDS } from './news.types';

export const RESANITIZE_BATCH = 100;
export type ResanitizeResult = { checked: number; changed: number; skipped: number };

/**
 * The current cleaning rules for every stored article (after they changed). Reads and writes `content_html` and its Vietnamese
 * translation only: no page request, no LLM call, and no hash of the AI jobs changes, so no article is enriched or embedded again.
 * A translation that was valid for the old text is cleaned too and stays valid (its hash moves to the cleaned text): new cleaning
 * rules are no reason to pay for it again. A second run changes nothing.
 */
export async function resanitizeArticles(prisma: PrismaService): Promise<ResanitizeResult> {
  const names = new Map(NEWS_FEEDS.map((f) => [f.id, f.name]));
  const result: ResanitizeResult = { checked: 0, changed: 0, skipped: 0 };
  for (let lastId = 0; ; ) {
    const rows = await prisma.newsArticle.findMany({
      where: { id: { gt: lastId }, contentHtml: { not: null } },
      orderBy: { id: 'asc' },
      take: RESANITIZE_BATCH,
      select: { id: true, url: true, title: true, titleVi: true, source: true, contentHtml: true, contentHtmlVi: true, contentViHash: true },
    });
    if (rows.length === 0) return result;
    lastId = rows.at(-1)!.id;
    for (const row of rows) {
      result.checked += 1;
      const context = { url: row.url, title: row.title, sourceName: names.get(row.source) ?? row.source };
      const html = sanitizeArticle(row.contentHtml!, context);
      const valid = validTranslation(row);
      const vi = valid === null ? null : sanitizeArticle(valid, { ...context, titleVi: row.titleVi });
      if (html === row.contentHtml && vi === valid) continue;
      const translation = vi === null ? {} : { contentHtmlVi: vi, contentViHash: sha256(html) };
      // Only if nobody (a running server) wrote the texts meanwhile; the next run looks at it again.
      const { count } = await prisma.newsArticle.updateMany({
        where: { id: row.id, contentHtml: row.contentHtml, contentHtmlVi: row.contentHtmlVi },
        data: { contentHtml: html, ...translation },
      });
      result[count === 1 ? 'changed' : 'skipped'] += 1;
    }
  }
}
