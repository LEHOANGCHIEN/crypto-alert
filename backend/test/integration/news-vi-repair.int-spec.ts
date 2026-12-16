import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { sha256 } from '../../src/common/sha256';
import { NewsMaintenanceService, VI_DIACRITICS_MARKER, VI_FAILED_MARKER } from '../../src/modules/news/news-maintenance.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createTestApp } from '../helpers/app';

const GOOD = 'Giá Bitcoin tăng mạnh sau khi quỹ ETF ghi nhận dòng vốn lớn';
const ASCII = 'Nha phat trien Bitcoin co ke hoach du phong cho may tinh luong tu';
const MIXED = 'Mot tho đào Bitcoin gom duoc 1,1 triêu USD tu vi cu';

describe('vi-diacritics repair of stored rows (real test DB, no AI call)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const calls = async () => (await request(app.getHttpServer()).get('/api/v1/test/ai/calls').expect(200)).body.data.counts as Record<string, number>;
  const seed = (name: string, vi: { titleVi: string; summaryVi: string; keyPointsVi?: string[] }, over: object = {}) =>
    prisma.newsArticle.create({
      data: {
        source: 'decrypt',
        url: `https://x.test/${name}`,
        title: name,
        titleNormHash: sha256(name),
        sourceSummary: 'S',
        contentHash: sha256(name),
        publishedAt: new Date(),
        fetchedAt: new Date(),
        aiStatus: 'DONE',
        aiAttempts: 1,
        aiContentHash: sha256(name),
        keyPointsVi: [],
        ...vi,
        ...over,
      },
    });
  const state = async () =>
    (await prisma.newsArticle.findMany({ orderBy: { title: 'asc' } })).map((r) => [r.title, r.aiStatus, r.aiAttempts, r.aiLastError, r.titleVi, r.contentHtmlVi, r.contentViHash]);

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await request(app.getHttpServer()).post('/api/v1/test/reset').send({}).expect(201);
    await prisma.appMarker.deleteMany({ where: { key: { in: [VI_DIACRITICS_MARKER, VI_FAILED_MARKER] } } });
  });
  afterAll(async () => {
    await prisma.appMarker.deleteMany({ where: { key: { in: [VI_DIACRITICS_MARKER, VI_FAILED_MARKER] } } });
    await app.close();
  });

  it('only the ASCII-only and the mixed article are queued again, their texts stay; a second start changes nothing (marker)', async () => {
    await seed('a-accented', { titleVi: GOOD, summaryVi: GOOD });
    await seed('b-ascii', { titleVi: ASCII, summaryVi: ASCII }, { aiLastError: null });
    await seed('c-mixed', { titleVi: MIXED, summaryVi: GOOD });
    await seed('d-pending', { titleVi: ASCII, summaryVi: ASCII }, { aiStatus: 'PENDING', aiAttempts: 2, aiLastError: 'CUT_OFF' }); // not DONE: left alone
    const before = await calls();
    const maintenance = app.get(NewsMaintenanceService);
    expect(await maintenance.repairViOnce()).toEqual({ checked: 3, requeued: 2, translationsCleared: 0 });
    expect(await state()).toEqual([
      ['a-accented', 'DONE', 1, null, GOOD, null, null],
      ['b-ascii', 'PENDING', 0, 'INVALID_RESPONSE:vi_no_diacritics', ASCII, null, null],
      ['c-mixed', 'PENDING', 0, 'INVALID_RESPONSE:vi_no_diacritics', MIXED, null, null],
      ['d-pending', 'PENDING', 2, 'CUT_OFF', ASCII, null, null],
    ]);
    expect(await prisma.appMarker.count({ where: { key: VI_DIACRITICS_MARKER } })).toBe(1);
    expect(await calls()).toEqual(before); // no LLM call, no embedding
    await prisma.newsArticle.update({ where: { url: 'https://x.test/a-accented' }, data: { titleVi: ASCII } });
    expect(await maintenance.repairViOnce()).toBeNull(); // once per database
    expect((await prisma.newsArticle.findUniqueOrThrow({ where: { url: 'https://x.test/a-accented' } })).aiStatus).toBe('DONE');
  });

  it('a stored translation without diacritics is cleared with its hash; a good one is kept', async () => {
    const html = (text: string) => `<p>${text}</p>`;
    await seed('a-good', { titleVi: GOOD, summaryVi: GOOD }, { contentHtml: '<p>x</p>', contentHtmlVi: html(GOOD), contentViHash: sha256('<p>x</p>') });
    await seed('b-bad', { titleVi: GOOD, summaryVi: GOOD }, { contentHtml: '<p>y</p>', contentHtmlVi: html(`${ASCII}. ${ASCII}`), contentViHash: sha256('<p>y</p>') });
    expect(await app.get(NewsMaintenanceService).repairViOnce()).toEqual({ checked: 2, requeued: 0, translationsCleared: 1 });
    expect((await state()).map((r) => [r[0], r[1], r[5], r[6]])).toEqual([['a-good', 'DONE', html(GOOD), sha256('<p>x</p>')], ['b-bad', 'DONE', null, null]]);
  });

  it('an article that already ended FAILED on diacritics loses its Vietnamese texts, once; other rows keep theirs (Phase 8 §6)', async () => {
    const failed = { aiStatus: 'FAILED', aiAttempts: 3, aiLastError: 'INVALID_RESPONSE:vi_no_diacritics' };
    await seed('a-failed', { titleVi: ASCII, summaryVi: ASCII, keyPointsVi: [ASCII] }, { ...failed, summaryEn: 'Summary.', keyPointsEn: ['Point'] });
    await seed('b-other-error', { titleVi: ASCII, summaryVi: ASCII }, { ...failed, aiLastError: 'INVALID_RESPONSE:summaryEn.max' });
    await seed('c-done', { titleVi: GOOD, summaryVi: GOOD });
    const before = await calls();
    const maintenance = app.get(NewsMaintenanceService);
    expect(await maintenance.clearFailedViOnce()).toEqual({ cleared: 1 });
    expect((await state()).map((r) => [r[0], r[1], r[4]])).toEqual([['a-failed', 'FAILED', null], ['b-other-error', 'FAILED', ASCII], ['c-done', 'DONE', GOOD]]);
    expect(await prisma.newsArticle.findUniqueOrThrow({ where: { url: 'https://x.test/a-failed' } })).toMatchObject({ summaryVi: null, keyPointsVi: [], summaryEn: 'Summary.', keyPointsEn: ['Point'] });
    expect(await calls()).toEqual(before); // no LLM call
    expect(await maintenance.clearFailedViOnce()).toBeNull(); // once per database
  });
});
