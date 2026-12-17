import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { errorCode } from '../sources/source.types';
import { resanitizeArticles, type ResanitizeResult } from './news-resanitize';
import { clearFailedViTexts, repairViDiacritics, type ViRepairResult } from './news-vi-repair';

/** Row of `app_markers` once the stored articles were cleaned with the header rule of news-ai-fixes §4. */
export const RESANITIZE_MARKER = 'maintenance:resanitize-2026-12-05';
/** Row of `app_markers` once the Vietnamese AI texts without diacritics were queued again (vi-diacritics §4). */
export const VI_DIACRITICS_MARKER = 'maintenance:vi-diacritics-2026-12-16';
/** Row of `app_markers` once the articles that had already failed on diacritics were emptied of Vietnamese texts (Phase 8 §6). */
export const VI_FAILED_MARKER = 'maintenance:vi-diacritics-failed-2026-12-16';

/**
 * One-time maintenance at startup (news-ai-fixes §4): the stored `content_html` / `content_html_vi` are cleaned again with the
 * current rules, once per database. In the background: never delays or fails the start, no page request, no AI call, logs counts
 * only. The marker is written after a complete run, so an interrupted run is simply done again (cleaning is repeatable and every
 * write is conditional, so two instances at once are harmless). Off together with the jobs (`JOBS_ENABLED=false`, tests).
 */
@Injectable()
export class NewsMaintenanceService implements OnApplicationBootstrap {
  private readonly log = new Logger('NewsMaintenance');
  private readonly enabled: boolean;
  private readonly mockLlm: boolean;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService<Env, true>,
  ) {
    this.enabled = config.get('JOBS_ENABLED', { infer: true });
    this.mockLlm = config.get('LLM_PROVIDER', { infer: true }) === 'mock';
  }

  onApplicationBootstrap(): void {
    if (this.enabled) void this.runOnce().then(() => this.repairViOnce()).then(() => this.clearFailedViOnce());
  }

  /** The counts of a run, or null when it already ran on this database or failed (logged, tried again at the next start). */
  async runOnce(): Promise<ResanitizeResult | null> {
    try {
      if ((await this.prisma.appMarker.count({ where: { key: RESANITIZE_MARKER } })) > 0) return null;
      const result = await resanitizeArticles(this.prisma);
      await this.prisma.appMarker.createMany({ data: [{ key: RESANITIZE_MARKER }], skipDuplicates: true });
      this.log.log(JSON.stringify({ task: 'resanitize', marker: RESANITIZE_MARKER, ...result }));
      return result;
    } catch (e) {
      this.log.warn(JSON.stringify({ task: 'resanitize', marker: RESANITIZE_MARKER, result: errorCode(e) }));
      return null;
    }
  }

  /** vi-diacritics §4: the counts of the run, or null when it already ran on this database or failed. Logs counts only. */
  async repairViOnce(): Promise<ViRepairResult | null> {
    try {
      if ((await this.prisma.appMarker.count({ where: { key: VI_DIACRITICS_MARKER } })) > 0) return null;
      const result = await repairViDiacritics(this.prisma, this.mockLlm);
      await this.prisma.appMarker.createMany({ data: [{ key: VI_DIACRITICS_MARKER }], skipDuplicates: true });
      this.log.log(JSON.stringify({ task: 'vi-diacritics', marker: VI_DIACRITICS_MARKER, ...result }));
      return result;
    } catch (e) {
      this.log.warn(JSON.stringify({ task: 'vi-diacritics', marker: VI_DIACRITICS_MARKER, result: errorCode(e) }));
      return null;
    }
  }

  /** Phase 8 §6: the number of rows emptied, or null when it already ran on this database or failed. */
  async clearFailedViOnce(): Promise<{ cleared: number } | null> {
    try {
      if ((await this.prisma.appMarker.count({ where: { key: VI_FAILED_MARKER } })) > 0) return null;
      const result = await clearFailedViTexts(this.prisma);
      await this.prisma.appMarker.createMany({ data: [{ key: VI_FAILED_MARKER }], skipDuplicates: true });
      this.log.log(JSON.stringify({ task: 'vi-diacritics-failed', marker: VI_FAILED_MARKER, ...result }));
      return result;
    } catch (e) {
      this.log.warn(JSON.stringify({ task: 'vi-diacritics-failed', marker: VI_FAILED_MARKER, result: errorCode(e) }));
      return null;
    }
  }
}
