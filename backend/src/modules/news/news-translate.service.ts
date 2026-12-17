import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppError } from '../../common/app-error';
import { sha256 } from '../../common/sha256';
import { PrismaService } from '../../prisma/prisma.service';
import { AI_BUDGET_EXHAUSTED, AI_OFF, AiService } from '../ai/ai.service';
import { ResettableThrottlerStorage } from '../rate-limit/rate-limit.module';
import { errorCode, SourceError } from '../sources/source.types';
import { joinTranslation, planTranslation } from './article-chunks';
import { sanitizeArticle } from './article-html';
import { NewsContentService } from './news-content.service';
import { newsTranslateRequest, translatedPart } from './news-translate.prompt';
import { NEWS_FEEDS } from './news.types';

/** First key of `pg_advisory_xact_lock(namespace, article id)`: one translation of an article at a time, across server instances. */
export const TRANSLATE_LOCK_NAMESPACE = 75_003;
/** Bucket `news-translate` (decision §3): requests that reach the provider, per user and hour. */
export const TRANSLATIONS_PER_HOUR = 10;
const HOUR = 60 * 60_000;
/** Four requests that wait in the generate queue behind the jobs, each up to 60 s. */
export const TRANSLATE_TX_TIMEOUT_MS = 5 * 60_000;

const SOURCE_NAMES = new Map(NEWS_FEEDS.map((f) => [f.id, f.name]));
const ROW = { id: true, url: true, title: true, titleVi: true, source: true, contentStatus: true, contentHtml: true, contentHtmlVi: true, contentViHash: true } satisfies Prisma.NewsArticleSelect;
type Row = Prisma.NewsArticleGetPayload<{ select: typeof ROW }>;
type Db = Pick<PrismaService, 'newsArticle'>;
/** `POST /news/:id/translate` → 200. */
export type Translation = { contentHtmlVi: string; titleVi: string | null };

/** The stored translation, only while it was made from exactly the current full text. */
export const validTranslation = (row: { contentHtml: string | null; contentHtmlVi: string | null; contentViHash: string | null }): string | null =>
  row.contentHtml !== null && row.contentHtmlVi !== null && row.contentViHash === sha256(row.contentHtml) ? row.contentHtmlVi : null;

/**
 * `POST /news/:id/translate` (API.md §3.14, reviews/news-translate.decision.md): one provider translation per article and full text,
 * ever. A valid stored translation is returned at no cost; concurrent requests for the same text share one translation, in this
 * process (a map of running translations) and across instances (an advisory lock held while translating). Logs never hold text.
 */
@Injectable()
export class NewsTranslateService {
  private readonly log = new Logger('NewsTranslate');
  private readonly running = new Map<string, Promise<Translation>>();
  /** One translation at a time in this process: the generate queue sends one request at a time anyway, and only one database connection waits. */
  private gate: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly content: NewsContentService,
    private readonly limits: ResettableThrottlerStorage,
  ) {}

  /** Full text shown, and the task is switched on (a used-up day still shows the button; the click explains it). */
  isTranslatable(contentStatus: Row['contentStatus']): boolean {
    return contentStatus === 'OK' && this.content.isEnabled() && this.ai.isEnabled('llm:news-translate');
  }

  async translate(id: number, userId: number): Promise<Translation> {
    const row = await this.checked(this.prisma, id);
    const valid = validTranslation(row);
    if (valid !== null) return { contentHtmlVi: valid, titleVi: row.titleVi };
    const key = `${id}:${sha256(row.contentHtml!)}`;
    const running = this.running.get(key);
    if (running) return running;

    const { isBlocked, timeToExpire } = await this.limits.increment(`news-translate:${userId}`, HOUR, TRANSLATIONS_PER_HOUR);
    if (isBlocked) throw new AppError('RATE_LIMITED', undefined, timeToExpire);
    let flight = this.running.get(key); // another request may have started it meanwhile
    if (!flight) {
      flight = this.oneAtATime(() => this.translateLocked(id)).finally(() => this.running.delete(key));
      this.running.set(key, flight);
    }
    return flight;
  }

  private async checked(db: Db, id: number): Promise<Row> {
    const row = await db.newsArticle.findUnique({ where: { id }, select: ROW });
    if (!row) throw new AppError('NEWS_NOT_FOUND');
    if (!this.isTranslatable(row.contentStatus) || row.contentHtml === null) throw new AppError('NEWS_NOT_TRANSLATABLE');
    return row;
  }

  private oneAtATime<T>(run: () => Promise<T>): Promise<T> {
    const result = this.gate.then(run);
    this.gate = result.catch(() => undefined);
    return result;
  }

  private async translateLocked(id: number): Promise<Translation> {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(${TRANSLATE_LOCK_NAMESPACE}::int, ${id}::int)`;
          const row = await this.checked(tx, id); // another instance may have translated it while we waited
          const valid = validTranslation(row);
          return valid === null ? await this.translateRow(tx, row) : { contentHtmlVi: valid, titleVi: row.titleVi };
        },
        { timeout: TRANSLATE_TX_TIMEOUT_MS, maxWait: 10_000 },
      );
    } catch (e) {
      if (e instanceof AppError) throw e;
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2028') {
        this.log.warn(JSON.stringify({ task: 'news-translate', articleId: id, result: 'TIMEOUT' }));
        throw new AppError('AI_UNAVAILABLE');
      }
      throw e;
    }
  }

  /** The first request also carries the title when the article has no Vietnamese title yet (news-ai-fixes §3): no extra call. */
  private async translateRow(tx: Db, row: Row): Promise<Translation> {
    const html = row.contentHtml!;
    const plan = planTranslation(html);
    const parts = plan.parts.filter((p) => p.translate);
    if (parts.length === 0) throw new AppError('NEWS_NOT_TRANSLATABLE'); // nothing short enough to send
    const withTitle = row.titleVi === null;
    const summary = { task: 'news-translate', articleId: row.id, chunks: parts.length, keptEnglish: plan.parts.length - parts.length, rest: plan.rest !== '', title: withTitle };
    let answers: { html: string; title: string | null }[];
    try {
      answers = await this.ai.generateAll(
        parts.map((p, i) => {
          const title = withTitle && i === 0;
          return { req: newsTranslateRequest(p.html, title ? row.title : undefined), validate: translatedPart(p.html, title, this.ai.isMock) };
        }),
      );
    } catch (e) {
      if (!(e instanceof SourceError)) throw e;
      const code = errorCode(e);
      this.log.log(JSON.stringify({ ...summary, result: code }));
      if (code === AI_OFF) throw new AppError('NEWS_NOT_TRANSLATABLE');
      throw new AppError(code === AI_BUDGET_EXHAUSTED ? 'AI_BUDGET_EXHAUSTED' : 'AI_UNAVAILABLE');
    }
    const titleViKnown = row.titleVi ?? answers[0].title; // a header line with the Vietnamese title is dropped like the English one
    const vi = sanitizeArticle(joinTranslation(plan, answers.map((a) => a.html)), { url: row.url, title: row.title, sourceName: SOURCE_NAMES.get(row.source) ?? row.source, titleVi: titleViKnown });
    // Only for the text that was translated: a job or a re-sanitizing run may have changed it meanwhile.
    const { count } = await tx.newsArticle.updateMany({
      where: { id: row.id, contentHtml: html },
      data: { contentHtmlVi: vi, contentViHash: sha256(html), contentViModel: this.ai.model, contentViAt: new Date() },
    });
    // Only while no title exists: a title of the enrichment wins, and a later enrichment may replace this one.
    const title = answers[0].title;
    const titled = title === null ? 0 : (await tx.newsArticle.updateMany({ where: { id: row.id, titleVi: null }, data: { titleVi: title } })).count;
    this.log.log(JSON.stringify({ ...summary, result: count === 1 ? 'ok' : 'changed', titleStored: titled === 1 }));
    const titleVi = titled === 1 ? title : ((await tx.newsArticle.findUnique({ where: { id: row.id }, select: { titleVi: true } }))?.titleVi ?? null);
    return { contentHtmlVi: vi, titleVi };
  }
}
