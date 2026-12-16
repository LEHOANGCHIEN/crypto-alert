import { htmlToText } from '../../common/plain-text';
import { lacksVietnameseDiacritics } from '../../common/vi-text';
import type { PrismaService } from '../../prisma/prisma.service';
import { VI_NO_DIACRITICS } from './news-enrich.prompt';

export const VI_REPAIR_BATCH = 100;
/** The Vietnamese card fields of an article that has none. */
export const NO_VI_TEXT = { titleVi: null, summaryVi: null, keyPointsVi: [] as string[] };
export type ViRepairResult = { checked: number; requeued: number; translationsCleared: number };

/**
 * One-time repair of what the model wrote without Vietnamese diacritics before the check existed (vi-diacritics §4). No LLM call:
 * - a finished article (`DONE`) whose title, summary or key points lack diacritics goes back to `PENDING` with 0 attempts, so the
 *   normal `ai-news-enrich` runs write it again; its current texts stay visible until the new answer replaces them;
 * - a stored translation (`content_html_vi`) whose text lacks diacritics is deleted with its hash, so the reader can press "Dịch" again.
 * Reads in batches by id. Every write is conditional on what was read, so a second run (or a running server) changes nothing twice.
 */
export async function repairViDiacritics(prisma: PrismaService, mockMarkerAllowed: boolean): Promise<ViRepairResult> {
  const result: ViRepairResult = { checked: 0, requeued: 0, translationsCleared: 0 };
  for (let lastId = 0; ; ) {
    const rows = await prisma.newsArticle.findMany({
      where: { id: { gt: lastId }, OR: [{ aiStatus: 'DONE' }, { contentHtmlVi: { not: null } }] },
      orderBy: { id: 'asc' },
      take: VI_REPAIR_BATCH,
      select: { id: true, aiStatus: true, titleVi: true, summaryVi: true, keyPointsVi: true, contentHtmlVi: true },
    });
    if (rows.length === 0) return result;
    lastId = rows.at(-1)!.id;
    for (const row of rows) {
      result.checked += 1;
      const badCard = row.aiStatus === 'DONE' && [row.titleVi ?? '', row.summaryVi ?? '', row.keyPointsVi.join(' ')].some((text) => lacksVietnameseDiacritics(text, mockMarkerAllowed));
      if (badCard) {
        const { count } = await prisma.newsArticle.updateMany({
          where: { id: row.id, aiStatus: 'DONE', titleVi: row.titleVi, summaryVi: row.summaryVi },
          data: { aiStatus: 'PENDING', aiAttempts: 0, aiLastError: VI_NO_DIACRITICS },
        });
        result.requeued += count;
      }
      if (row.contentHtmlVi !== null && lacksVietnameseDiacritics(htmlToText(row.contentHtmlVi), mockMarkerAllowed)) {
        const { count } = await prisma.newsArticle.updateMany({
          where: { id: row.id, contentHtmlVi: row.contentHtmlVi },
          data: { contentHtmlVi: null, contentViHash: null },
        });
        result.translationsCleared += count;
      }
    }
  }
}

/**
 * One-time (Phase 8 §6): articles that already ended FAILED on diacritics lose the unaccented Vietnamese texts they still carry.
 * No LLM call; returns how many rows changed.
 */
export async function clearFailedViTexts(prisma: PrismaService): Promise<{ cleared: number }> {
  const { count } = await prisma.newsArticle.updateMany({
    where: { aiStatus: 'FAILED', aiLastError: VI_NO_DIACRITICS, OR: [{ titleVi: { not: null } }, { summaryVi: { not: null } }, { keyPointsVi: { isEmpty: false } }] },
    data: NO_VI_TEXT,
  });
  return { cleared: count };
}
