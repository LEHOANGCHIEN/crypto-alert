import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { COIN_TRANSLATE_SYSTEM } from '../ai/coin-translate.prompt';
import { decodeCursor, encodeCursor } from './news-cursor';
import { NEWS_ENRICH_SYSTEM, NewsEnrichAnswer, newsEnrichRequest, validCards } from './news-enrich.prompt';
import { coinIndex, enrichBatches } from './news-enrich.service';

const card = (over: object = {}) => ({ id: 1, titleVi: 'Tiêu đề', summaryVi: 'Tóm tắt.', summaryEn: 'Summary.', sentiment: 'NEUTRAL', coins: ['BTC'], ...over });

describe('news-enrich answer', () => {
  it('asks for every field of the card; docs/AI.md holds both prompts word for word', () => {
    const req = newsEnrichRequest([{ id: 1, title: 'T', summary: 'S' }]);
    expect(JSON.parse(req.input)).toEqual([{ id: 1, title: 'T', summary: 'S' }]);
    const items = (req.schema as unknown as { properties: { items: { items: { properties: object } } } }).properties.items.items.properties;
    expect(Object.keys(items)).toEqual(Object.keys(card()));
    const doc = readFileSync(join(__dirname, '../../../../docs/AI.md'), 'utf8');
    expect(doc).toContain(NEWS_ENRICH_SYSTEM);
    expect(doc).toContain(COIN_TRANSLATE_SYSTEM);
  });

  it('takes the valid items only; the others cost nothing but their own article', () => {
    const bad = [
      card({ id: 2, summaryVi: 'x'.repeat(401) }),
      card({ id: 3, titleVi: 'x'.repeat(201) }),
      card({ id: 4, titleVi: ' <> ' }),
      card({ id: 5, sentiment: 'BULLISH' }),
      card({ id: 6, coins: ['A', 'B', 'C', 'D', 'E', 'F'] }),
      card({ id: '7' }),
      { id: 8 },
      null,
      'text',
      card({ id: 99 }), // was not sent
    ];
    expect([...validCards([card(), card({ titleVi: 'second' }), ...bad], [1, 2, 3, 4, 5, 6, 7, 8]).values()]).toEqual([card()]);
    expect(NewsEnrichAnswer.safeParse({ items: 'x' }).success).toBe(false);
    expect(NewsEnrichAnswer.safeParse({ items: [null] }).success).toBe(true);
  });

  it('texts become one line without angle brackets or NUL, and are measured after that', () => {
    const c = validCards([card({ titleVi: ' A\n <b>B</b>\u0000 ', summaryVi: `${'x'.repeat(400)}<>` })], [1]).get(1)!;
    expect(c.titleVi).toBe('A bB/b');
    expect(c.summaryVi).toHaveLength(400);
  });
});

describe('enrichment rules', () => {
  it('new articles in batches of five, articles that failed before alone and last', () => {
    const due = [1, 0, 0, 0, 0, 0, 0, 2].map((aiAttempts, id) => ({ id, aiAttempts }));
    expect(enrichBatches(due).map((b) => b.map((a) => a.id))).toEqual([[1, 2, 3, 4, 5], [6], [0], [7]]);
    expect(enrichBatches([])).toEqual([]);
  });

  it('coins are found by ticker or id; a ticker wins over an id, the better rank over a shared ticker', () => {
    const index = coinIndex([
      { coingeckoId: 'bitcoin', symbol: 'btc', marketCapRank: 1 },
      { coingeckoId: 'other-link', symbol: 'link', marketCapRank: null },
      { coingeckoId: 'chainlink', symbol: 'link', marketCapRank: 12 },
      { coingeckoId: 'sol', symbol: 'xyz', marketCapRank: 400 },
      { coingeckoId: 'solana', symbol: 'sol', marketCapRank: 5 },
    ]);
    expect(['btc', 'bitcoin', 'link', 'sol', 'fakecoin'].map((k) => index.get(k))).toEqual(['bitcoin', 'bitcoin', 'chainlink', 'solana', undefined]);
  });
});

describe('news cursor', () => {
  it('round trip; anything else is a validation error', () => {
    for (const c of [{ kind: 'time', at: new Date('2026-12-03T10:00:00.123Z'), id: 7 }, { kind: 'rank', offset: 20 }] as const) expect(decodeCursor(encodeCursor(c))).toEqual(c);
    for (const text of ['', 'x', 't.1', 't.-1.2', 't.1.99999999999', 't.999999999999999999.1', 'r.-1', 'r.1000', 'r.1;']) {
      expect(() => decodeCursor(Buffer.from(text).toString('base64url'))).toThrow('VALIDATION_ERROR');
    }
  });
});
