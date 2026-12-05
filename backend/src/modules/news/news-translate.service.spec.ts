import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import { sha256 } from '../../common/sha256';
import { validateEnv } from '../../config/env';
import type { PrismaService } from '../../prisma/prisma.service';
import { AiService } from '../ai/ai.service';
import { MockLlmProvider } from '../ai/mock-llm.provider';
import { ResettableThrottlerStorage } from '../rate-limit/rate-limit.module';
import type { PrismaCallCounterStore } from '../sources/call-counter.store';
import { TestResetRegistry } from '../sources/test-reset.registry';
import { TRANSLATE_CHUNK_MAX } from './article-chunks';
import type { NewsContentService } from './news-content.service';
import { NEWS_TRANSLATE_SYSTEM, newsTranslateRequest } from './news-translate.prompt';
import { NewsTranslateService, TRANSLATIONS_PER_HOUR, validTranslation } from './news-translate.service';

type Row = { id: number; url: string; title: string; titleVi: string | null; source: string; contentStatus: 'OK' | 'PENDING'; contentHtml: string | null; contentHtmlVi: string | null; contentViHash: string | null; contentViModel?: string | null };

const HTML = '<p>Bitcoin rose 5% to $100,000 on Monday.</p>\n<p>Read <a href="https://www.coindesk.com/r?a=1&amp;b=2" target="_blank" rel="noopener noreferrer nofollow">the report</a>.</p>';
const article = (over: Partial<Row> = {}): Row => ({ id: 1, url: 'https://www.coindesk.com/a', title: 'T', titleVi: null, source: 'coindesk', contentStatus: 'OK', contentHtml: HTML, contentHtmlVi: null, contentViHash: null, ...over });

/** The rows, `findUnique`, `updateMany` on equal fields (id, contentHtml / titleVi), and a transaction that runs its callback with the same delegate. */
function fakePrisma(rows: Row[]) {
  const newsArticle = {
    findUnique: async ({ where }: { where: { id: number } }) => {
      const r = rows.find((x) => x.id === where.id);
      return r ? { ...r } : null;
    },
    updateMany: async ({ where, data }: { where: Partial<Row>; data: Partial<Row> }) => {
      const r = rows.find((x) => Object.entries(where).every(([k, v]) => x[k as keyof Row] === v));
      if (r) Object.assign(r, data);
      return { count: r ? 1 : 0 };
    },
  };
  const locks: number[] = [];
  const tx = { newsArticle, $executeRaw: async (_s: TemplateStringsArray, _ns: number, id: number) => void locks.push(id) };
  return { locks, prisma: { newsArticle, $transaction: async <T>(run: (t: typeof tx) => Promise<T>) => run(tx) } };
}

function setup(rows: Row[], env: Record<string, string> = {}, fullText = true) {
  const mock = new MockLlmProvider();
  const counts = new Map<string, number>();
  const counters = {
    tryIncrement: async (key: string, _d: string, budget: number, amount = 1) => {
      const next = (counts.get(key) ?? 0) + amount;
      if (next > budget) return false;
      counts.set(key, next);
      return true;
    },
    get: async (key: string) => counts.get(key) ?? 0,
  };
  const values = validateEnv({ DATABASE_URL: 'postgresql://x', JWT_ACCESS_SECRET: 'a'.repeat(32), AI_MIN_INTERVAL_MS: '0', ...env });
  const ai = new AiService(mock, { get: (k: keyof typeof values) => values[k] } as never, counters as unknown as PrismaCallCounterStore, new TestResetRegistry());
  const { prisma, locks } = fakePrisma(rows);
  const content = { isEnabled: () => fullText } as unknown as NewsContentService;
  const service = new NewsTranslateService(prisma as unknown as PrismaService, ai, content, new ResettableThrottlerStorage());
  const calls = () => mock.calls().counts['news-translate'];
  return { service, mock, ai, counts, calls, locks, rows };
}

describe('NewsTranslateService', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('translates once, under the advisory lock, and stores the sanitized result with the hash of the text it was made from', async () => {
    const { service, calls, rows, locks, counts } = setup([article()]);
    const { contentHtmlVi } = await service.translate(1, 7);
    expect(contentHtmlVi).toBe('<p>[vi] Bitcoin rose 5% to $100,000 on Monday.</p>\n<p>[vi] Read <a href="https://www.coindesk.com/r?a=1&amp;b=2" target="_blank" rel="noopener noreferrer nofollow">[vi] the report</a>[vi] .</p>');
    expect(rows[0]).toMatchObject({ contentHtmlVi, contentViHash: sha256(HTML), contentViModel: 'mock' });
    expect(locks).toEqual([1]);
    expect(calls()).toBe(1);
    expect(counts.get('llm:news-translate')).toBe(1);
    // Stored and valid: no call, no budget.
    await expect(service.translate(1, 8)).resolves.toEqual({ contentHtmlVi, titleVi: '[vi] T' });
    expect(calls()).toBe(1);
    expect(counts.get('llm:news-translate')).toBe(1);
  });

  it('the first request also translates the title when there is none: same call, stored only while still empty (news-ai-fixes §3)', async () => {
    const long = Array.from({ length: 2 }, (_, i) => `<p>${String(i).repeat(TRANSLATE_CHUNK_MAX - 100)}</p>`).join('');
    const { service, mock, calls, rows } = setup([article({ title: 'Bitcoin <b>rises</b>', contentHtml: long }), article({ id: 2, titleVi: 'Tiêu đề có sẵn' })]);
    await expect(service.translate(1, 7)).resolves.toMatchObject({ titleVi: '[vi] Bitcoin brises/b' });
    expect(calls()).toBe(2); // two parts, no extra call for the title
    const inputs = mock.calls().payloads.map((p) => Object.keys(JSON.parse(p.input) as object));
    expect(inputs).toEqual([['title', 'html'], ['html']]);
    expect(rows[0].titleVi).toBe('[vi] Bitcoin brises/b');
    await expect(service.translate(2, 7)).resolves.toMatchObject({ titleVi: 'Tiêu đề có sẵn' });
    expect(Object.keys(JSON.parse(mock.calls().payloads.at(-1)!.input) as object)).toEqual(['html']);
    expect(rows[1].titleVi).toBe('Tiêu đề có sẵn');
  });

  it('a bad title is not stored, the translated text still is; a title the enrichment wrote meanwhile is kept', async () => {
    for (const bad of ['', ' <> ', 'x'.repeat(201), 42]) {
      const { service, mock, rows } = setup([article()]);
      const real = mock.generateJson.bind(mock);
      jest.spyOn(mock, 'generateJson').mockImplementation(async (req) => ({ ...(await real<object>(req)), title: bad }) as never);
      await expect(service.translate(1, 7)).resolves.toMatchObject({ titleVi: null });
      expect(rows[0]).toMatchObject({ titleVi: null, contentHtmlVi: expect.stringContaining('[vi] Bitcoin') });
    }
    const { service, mock, rows } = setup([article()]);
    const real = mock.generateJson.bind(mock);
    jest.spyOn(mock, 'generateJson').mockImplementation(async (req) => {
      rows[0].titleVi = 'Tiêu đề của bản tóm tắt'; // the enrichment finished while the translation ran
      return real(req);
    });
    await expect(service.translate(1, 7)).resolves.toMatchObject({ titleVi: 'Tiêu đề của bản tóm tắt' });
    expect(rows[0].titleVi).toBe('Tiêu đề của bản tóm tắt');
  });

  it('single flight: two parallel requests for the same article make one provider call and get the same text', async () => {
    const { service, calls } = setup([article()]);
    const [a, b] = await Promise.all([service.translate(1, 7), service.translate(1, 8)]);
    expect(a).toEqual(b);
    expect(calls()).toBe(1);
  });

  it('a stored translation of an older text is not valid and is made again, once', async () => {
    const { service, calls, rows } = setup([article({ contentHtmlVi: '<p>cũ</p>', contentViHash: sha256('<p>old</p>') })]);
    expect(validTranslation(rows[0])).toBeNull();
    await service.translate(1, 7);
    expect(calls()).toBe(1);
    expect(validTranslation(rows[0])).toContain('[vi] Bitcoin');
  });

  it('checks the budget of every request before the first one: not enough → AI_BUDGET_EXHAUSTED, nothing sent or spent', async () => {
    const long = Array.from({ length: 3 }, (_, i) => `<p>${String(i).repeat(TRANSLATE_CHUNK_MAX - 100)}</p>`).join('');
    const { service, calls, counts, rows } = setup([article({ contentHtml: long })], { AI_BUDGET_NEWS_TRANSLATE: '2' });
    await expect(service.translate(1, 7)).rejects.toMatchObject({ code: 'AI_BUDGET_EXHAUSTED' });
    expect(calls()).toBe(0);
    expect(counts.get('llm:news-translate')).toBeUndefined();
    expect(rows[0].contentHtmlVi).toBeNull();
  });

  it.each([
    ['a changed tag', 'html'],
    ['a changed link', 'link'],
    ['no tags left', 'too-long'],
    ['unusable JSON', 'invalid-json'],
    ['a provider error', 'error'],
  ] as const)('%s → AI_UNAVAILABLE, nothing stored, no retry in the same request', async (_name, mode) => {
    const { service, mock, calls, rows } = setup([article()]);
    mock.failNext('news-translate', 1, mode);
    await expect(service.translate(1, 7)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(calls()).toBe(1);
    expect(rows[0].contentHtmlVi).toBeNull();
  });

  it('sanitizes after translating: an event handler or a style added to a kept tag is not stored', async () => {
    const { service, mock, rows } = setup([article()]);
    const real = mock.generateJson.bind(mock);
    jest.spyOn(mock, 'generateJson').mockImplementation(async (req) => {
      const { html } = await real<{ html: string }>(req);
      return { html: html.replace('<p>', '<p onclick="window.hacked=1" style="position:fixed">').replace('<a href', '<a onmouseover="x()" href') } as never;
    });
    const { contentHtmlVi } = await service.translate(1, 7);
    expect(contentHtmlVi).not.toMatch(/onclick|onmouseover|style/);
    expect(contentHtmlVi.startsWith('<p>[vi] Bitcoin')).toBe(true);
    expect(rows[0].contentHtmlVi).toBe(contentHtmlVi);
  });

  it('refuses articles it may not translate, without a call', async () => {
    const none = setup([article({ contentStatus: 'PENDING', contentHtml: null })]);
    await expect(none.service.translate(1, 7)).rejects.toMatchObject({ code: 'NEWS_NOT_TRANSLATABLE' });
    await expect(none.service.translate(2, 7)).rejects.toMatchObject({ code: 'NEWS_NOT_FOUND' });
    const off = setup([article()], {}, false);
    expect(off.service.isTranslatable('OK')).toBe(false);
    await expect(off.service.translate(1, 7)).rejects.toMatchObject({ code: 'NEWS_NOT_TRANSLATABLE' });
    const zero = setup([article()], { AI_BUDGET_NEWS_TRANSLATE: '0' });
    expect(zero.service.isTranslatable('OK')).toBe(false);
    await expect(zero.service.translate(1, 7)).rejects.toMatchObject({ code: 'NEWS_NOT_TRANSLATABLE' });
    const aiOff = setup([article()]);
    aiOff.mock.setEnabled(false);
    await expect(aiOff.service.translate(1, 7)).rejects.toMatchObject({ code: 'NEWS_NOT_TRANSLATABLE' });
    for (const s of [none, off, zero, aiOff]) expect(s.calls()).toBe(0);
  });

  it(`counts only requests that need a translation: the ${TRANSLATIONS_PER_HOUR + 1}th of a user → RATE_LIMITED with Retry-After`, async () => {
    const rows = Array.from({ length: TRANSLATIONS_PER_HOUR + 1 }, (_, i) => article({ id: i + 1 }));
    const { service, calls } = setup(rows);
    for (let id = 1; id <= TRANSLATIONS_PER_HOUR; id++) await service.translate(id, 7);
    await service.translate(1, 7); // stored: not counted
    await expect(service.translate(TRANSLATIONS_PER_HOUR + 1, 7)).rejects.toMatchObject({ code: 'RATE_LIMITED', retryAfter: expect.any(Number) });
    await expect(service.translate(TRANSLATIONS_PER_HOUR + 1, 8)).resolves.toBeDefined(); // another user
    expect(calls()).toBe(TRANSLATIONS_PER_HOUR + 1);
  });

  it('sends only the article part, and docs/AI.md holds the prompt word for word', () => {
    const req = newsTranslateRequest('<p>x</p>');
    expect(req).toMatchObject({ task: 'news-translate', system: NEWS_TRANSLATE_SYSTEM, schema: { type: 'object', properties: { html: { type: 'string' } } } });
    expect(JSON.parse(req.input)).toEqual({ html: '<p>x</p>' });
    expect(newsTranslateRequest('<p>x</p>', 'Title')).toMatchObject({ input: '{"title":"Title","html":"<p>x</p>"}', schema: { properties: { title: { type: 'string' }, html: { type: 'string' } } } });
    expect(readFileSync(join(__dirname, '../../../../docs/AI.md'), 'utf8')).toContain(NEWS_TRANSLATE_SYSTEM);
  });
});
