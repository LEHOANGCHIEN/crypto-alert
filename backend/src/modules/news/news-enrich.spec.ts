import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { COIN_TRANSLATE_SYSTEM } from '../ai/coin-translate.prompt';
import { decodeCursor, encodeCursor } from './news-cursor';
import { checkCards, MISSING_ITEM, VI_NO_DIACRITICS, NEWS_ENRICH_SYSTEM, NewsEnrichAnswer, newsEnrichRequest, validCards } from './news-enrich.prompt';
import { coinIndex, enrichBatches } from './news-enrich.service';

const card = (over: object = {}) => ({ id: 1, titleVi: 'Tiêu đề', summaryVi: 'Tóm tắt.', summaryEn: 'Summary.', keyPointsVi: [] as string[], keyPointsEn: [] as string[], sentiment: 'NEUTRAL', coins: ['BTC'], ...over });

const short = (id: number) => ({ id, title: 'T', summary: 'S' });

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
    expect([...validCards([card(), card({ titleVi: 'second' }), ...bad], [1, 2, 3, 4, 5, 6, 7, 8].map(short)).values()]).toEqual([card()]);
    expect(NewsEnrichAnswer.safeParse({ items: 'x' }).success).toBe(false);
    expect(NewsEnrichAnswer.safeParse({ items: [null] }).success).toBe(true);
  });

  it('an article sent with its text may have a long summary and needs 3 to 5 key points in both languages', () => {
    const points = (n: number) => Array.from({ length: n }, (_, i) => `Point ${i}`);
    const long = (over: object = {}) => card({ summaryVi: 'x'.repeat(2_000), keyPointsVi: points(3), keyPointsEn: points(5), ...over });
    const valid = (c: object) => validCards([c], [{ id: 1, title: 'T', text: 'Text' }]).get(1);
    expect(valid(long())).toEqual(long());
    for (const bad of [{ summaryVi: 'x'.repeat(2_001) }, { summaryEn: 'x'.repeat(401) }, { keyPointsVi: points(2) }, { keyPointsEn: points(6) }, { keyPointsVi: undefined }, { keyPointsEn: ['a', 'b', ' <> '] }, { keyPointsVi: ['a', 'b', 'x'.repeat(251)] }]) expect(valid(long(bad))).toBeUndefined();
    expect(valid(long({ keyPointsVi: ['<b>a</b>\n1', 'b', 'c'] }))!.keyPointsVi[0]).toBe('ba/b 1');
  });

  it('a Vietnamese field without diacritics makes only that card invalid; Vietnamese fields are stored NFC (vi-diacritics §2)', () => {
    const points = (text: string) => [text, text, text];
    const long = (over: object = {}) => card({ summaryVi: 'Giá Bitcoin tăng mạnh sau khi quỹ ETF ghi nhận dòng vốn lớn', keyPointsVi: points('Giá Bitcoin tăng mạnh sau tin quỹ ETF'), keyPointsEn: points('Point'), ...over });
    const sent = [{ id: 1, title: 'T', text: 'Text' }];
    const result = (c: object) => checkCards([c], sent, false).get(1);
    expect(typeof result(long())).toBe('object');
    for (const bad of [{ titleVi: 'Nha phat trien Bitcoin co ke hoach du phong' }, { summaryVi: 'Gia Bitcoin tang manh sau khi quy ETF ghi nhan dong von lon' }, { keyPointsVi: points('Gia Bitcoin tang manh sau tin quy ETF') }]) expect(result(long(bad))).toBe(VI_NO_DIACRITICS);
    expect(checkCards([{ ...card(), titleVi: 'Nha phat trien Bitcoin co ke hoach du phong' }, { ...card({ id: 2 }) }], [short(1), short(2)], false).get(2)).toMatchObject({ id: 2 });
    const nfd = 'Giá Bitcoin tăng mạnh sau khi quỹ ETF ghi nhận dòng vốn lớn'.normalize('NFD');
    expect((result(long({ summaryVi: nfd })) as { summaryVi: string }).summaryVi).toBe(nfd.normalize('NFC'));
  });

  it('a slightly long text is shortened at a sentence end before it is checked (diagnosis: summaryEn of 406–534 characters)', () => {
    const sentence = 'Bitcoin treasury firm bought another 154 BTC this week, its first purchase of the year. ';
    const en = sentence.repeat(5).trim(); // 444 characters
    const c = validCards([card({ summaryEn: en })], [short(1)]).get(1)!;
    expect(c.summaryEn).toBe(sentence.repeat(4).trim());
    const vi = validCards([card({ summaryVi: `${'từ '.repeat(140)}cuối` })], [short(1)]).get(1)!.summaryVi; // 424, no sentence end
    expect(vi.length).toBeLessThanOrEqual(400);
    expect(vi.endsWith('từ…')).toBe(true);
    expect(validCards([card({ summaryEn: sentence.repeat(10) })], [short(1)]).size).toBe(0); // more than twice the limit
  });

  it('says per article why it has no card: first issue as path + rule, or a missing item', () => {
    const points = (n: number) => Array.from({ length: n }, (_, i) => `Point ${i}`);
    const full = (id: number, over: object = {}) => card({ id, summaryVi: 'Tóm tắt.', keyPointsVi: points(3), keyPointsEn: points(3), ...over });
    const sent = [1, 2, 3, 4, 5, 6, 7].map((id) => ({ id, title: 'T', text: 'Text' }));
    const result = checkCards(
      [full(1), full(2, { summaryEn: 'x'.repeat(401) }), full(3, { keyPointsVi: ['a', 'b', 'x'.repeat(251)] }), full(4, { sentiment: 'BULLISH' }), full(5, { keyPointsEn: points(2) }), full(6, { titleVi: 7 })],
      sent,
      false,
    );
    expect([...result].map(([id, c]) => [id, typeof c === 'string' ? c : 'card'])).toEqual([
      [1, 'card'],
      [2, 'INVALID_RESPONSE:summaryEn.max'],
      [3, 'INVALID_RESPONSE:keyPointsVi.2.max'],
      [4, 'INVALID_RESPONSE:sentiment.enum'],
      [5, 'INVALID_RESPONSE:keyPointsEn.min'],
      [6, 'INVALID_RESPONSE:titleVi.type'],
      [7, MISSING_ITEM],
    ]);
    expect(checkCards([full(1, { summaryEn: 'x'.repeat(401) }), full(1)], sent.slice(0, 1), false).get(1)).toEqual(full(1)); // a later valid item wins
  });

  it('an article sent with its summary only keeps the short limit and no key points', () => {
    expect(validCards([card({ summaryVi: 'x'.repeat(401) })], [short(1)]).size).toBe(0);
    expect(validCards([card({ keyPointsVi: ['invented'], keyPointsEn: 'x' })], [short(1)]).get(1)).toEqual(card());
  });

  it('texts become one line without angle brackets or NUL, and are measured after that', () => {
    const c = validCards([card({ titleVi: ' A\n <b>B</b>\u0000 ', summaryVi: `${'x'.repeat(400)}<>` })], [short(1)]).get(1)!;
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

  it('after a cut-off answer its articles go in batches of the halved size, the others still in fives', () => {
    const due = [0, 1, 2, 3, 4, 5, 6, 7].map((id) => ({ id, aiAttempts: id === 7 ? 1 : 0 }));
    const sizes = new Map([[1, 2], [2, 2], [3, 2], [4, 1], [5, 1]]); // prettier-ignore
    expect(enrichBatches(due, sizes).map((b) => b.map((a) => a.id))).toEqual([[0, 6], [1, 2], [3], [4], [5], [7]]);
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
