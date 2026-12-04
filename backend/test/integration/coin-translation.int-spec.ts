import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { sha256 } from '../../src/common/sha256';
import { CoinTranslationService } from '../../src/modules/ai/coin-translation.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createTestApp } from '../helpers/app';

/** Mock catalog: BTC has CoinGecko's Vietnamese text, ETH only an English one, LINK has no text at all. */
describe('coin description translation (real test DB, mock LLM)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  const post = (path: string, body: object = {}) => http().post(`/api/v1/test/${path}`).send(body).expect(201);
  const translate = () => post('jobs/run', { job: 'ai-coin-translate' });
  const calls = async () => (await http().get('/api/v1/test/ai/calls').expect(200)).body.data as { counts: Record<string, number>; payloads: { task: string; input: string }[] };
  const profile = async (symbol: string) => (await http().get(`/api/v1/symbols/${symbol}/profile`).expect(200)).body.data;
  const row = () => prisma.coinDescriptionTranslation.findUnique({ where: { coingeckoId: 'ethereum' } });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await post('reset');
    await post('ai/budget', { key: 'llm:coin-translate', limit: 60 }); // the default 0 switches the task off
  });
  afterAll(async () => {
    await app.close();
  });

  it('translates each English text once; CoinGecko Vietnamese wins and is never sent', async () => {
    const english = (await profile('ETHUSDT')).description as string;
    expect(await profile('ETHUSDT')).toMatchObject({ descriptionVi: null, descriptionViSource: null });
    await translate();
    expect(await profile('ETHUSDT')).toMatchObject({ description: english, descriptionVi: `[vi] ${english.replace(/[<>]/g, '')}`, descriptionViSource: 'ai' });
    expect(await profile('BTCUSDT')).toMatchObject({ descriptionViSource: 'coingecko' });
    expect(await profile('LINKUSDT')).toMatchObject({ descriptionVi: null, descriptionViSource: null });
    expect(await row()).toMatchObject({ sourceHash: sha256(english), model: 'mock', attempts: 1, lastError: null });
    const first = await calls();
    expect(first.counts['coin-translate']).toBe(1);
    expect(first.payloads).toEqual([{ task: 'coin-translate', input: JSON.stringify({ text: english }) }]);
    await translate();
    await profile('ETHUSDT');
    expect((await calls()).counts['coin-translate']).toBe(1);
  });

  it('a changed English text hides the old translation at once and is translated again, only that coin', async () => {
    await translate();
    await post('catalog/profile-description', { coingeckoId: 'ethereum', description: 'A new English text with the number 42.' });
    expect(await profile('ETHUSDT')).toMatchObject({ description: 'A new English text with the number 42.', descriptionVi: null, descriptionViSource: null });
    await translate();
    expect(await profile('ETHUSDT')).toMatchObject({ descriptionVi: '[vi] A new English text with the number 42.', descriptionViSource: 'ai' });
    expect((await calls()).counts['coin-translate']).toBe(2);
    await http().post('/api/v1/test/catalog/profile-description').send({ coingeckoId: 'unknown-coin', description: 'x' }).expect(404);
  });

  it('unusable answers count an attempt (≤ 3 per text); a new text starts again', async () => {
    for (const mode of ['invalid-json', 'too-long', 'error']) {
      await post('ai/fail-next', { task: 'coin-translate', count: 1, mode });
      await translate();
    }
    expect(await row()).toMatchObject({ attempts: 3, text: '', translatedAt: null, lastError: 'HTTP_400' });
    expect(await profile('ETHUSDT')).toMatchObject({ descriptionVi: null, descriptionViSource: null });
    await translate();
    expect((await calls()).counts['coin-translate']).toBe(3); // given up for this text
    await post('catalog/profile-description', { coingeckoId: 'ethereum', description: 'Another text.' });
    await translate();
    expect(await row()).toMatchObject({ attempts: 1, text: '[vi] Another text.', lastError: null });
  });

  it('an outage stops the run without using up an attempt; HTML brackets never reach the database', async () => {
    await post('ai/fail-next', { task: 'coin-translate', count: 1, mode: 'rate-limit' });
    await expect(app.get(CoinTranslationService).run()).resolves.toEqual({ translated: 0, failed: 0, stoppedBy: 'HTTP_429' });
    expect(await row()).toBeNull();
    await post('ai/fail-next', { task: 'coin-translate', count: 1, mode: 'html' });
    await translate();
    expect((await row())!.text).toMatch(/^\[vi\] bEthereum/);
    expect((await row())!.text).not.toMatch(/[<>]/);
  });

  it('AI off or budget 0: nothing is called or stored and there is no work', async () => {
    await post('ai/enabled', { enabled: false });
    await translate();
    expect(await app.get(CoinTranslationService).hasWork()).toBe(false);
    await post('ai/enabled', { enabled: true });
    await post('ai/budget', { key: 'llm:coin-translate', limit: 0 });
    await translate();
    expect((await calls()).counts['coin-translate']).toBe(0);
    expect(await row()).toBeNull();
    expect(await app.get(CoinTranslationService).hasWork()).toBe(false);
    expect((await http().get('/api/v1/health').expect(200)).body.data.sources.llm.status).toBe('ok');
  });
});
