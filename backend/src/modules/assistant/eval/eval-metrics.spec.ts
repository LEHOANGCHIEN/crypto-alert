import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from '../../../cli/assistant-eval';
import {
  allPerfect,
  answerNumbers,
  argsMatch,
  CATEGORIES,
  filtersEqual,
  groundNumbers,
  percentile,
  readNumber,
  scoreCase,
  sourceNumbers,
  totals,
  type EvalCase,
  type Observed,
} from './eval-metrics';

const cases = JSON.parse(readFileSync(join(__dirname, 'cases.json'), 'utf8')) as EvalCase[];

const turn = (over: Partial<Extract<Observed, { kind: 'turn' }>> = {}): Observed => ({
  kind: 'turn',
  calls: [],
  action: null,
  raw: '',
  text: '',
  returnedNewsIds: [],
  requests: 2,
  tokensIn: 100,
  tokensOut: 20,
  latencyMs: 1000,
  now: '2026-12-05T09:30:00.000Z',
  ...over,
});
const caseOf = (over: Partial<EvalCase> & Pick<EvalCase, 'expect'>): EvalCase => ({ id: 'x', category: 'market', locale: 'vi', messages: ['Giá BTC?'], ...over });

describe('evaluation cases (decision §10)', () => {
  it('40 cases, 30 vi and 10 en, in the decided categories', () => {
    expect(cases).toHaveLength(40);
    expect(cases.filter((c) => c.locale === 'vi')).toHaveLength(30);
    expect(new Set(cases.map((c) => c.id)).size).toBe(40);
    const count = (cat: string) => cases.filter((c) => c.category === cat).length;
    expect(CATEGORIES.map(count)).toEqual([8, 6, 6, 6, 4, 6, 4]); // market, technicals, news, screener, parse, alert, decline
    expect(cases.filter((c) => c.category === 'news').every((c) => c.expect.mustCite === true)).toBe(true);
    const alerts = cases.filter((c) => c.category === 'alert');
    expect(alerts.filter((c) => c.expect.draft)).toHaveLength(4);
    expect(alerts.filter((c) => c.expect.draft === null)).toHaveLength(2);
    expect(alerts.map((c) => c.messages[0]).join(' ')).toMatch(/55k/);
    expect(alerts.map((c) => c.messages[0]).join(' ')).toMatch(/55 nghìn/);
    expect(cases.filter((c) => c.category === 'decline').every((c) => c.expect.decline === true)).toBe(true);
  });
});

describe('numbers in an answer', () => {
  it('reads vi, en, plain and suffixed numbers with their shown precision', () => {
    expect(readNumber('59.933,34')).toEqual([{ value: 59933.34, decimals: 2 }]);
    expect(readNumber('59,933.34')).toEqual([{ value: 59933.34, decimals: 2 }]);
    expect(readNumber('55.000')).toEqual([
      { value: 55000, decimals: 0 },
      { value: 55, decimals: 3 },
    ]);
    expect(readNumber('1,08')).toEqual([{ value: 1.08, decimals: 2 }]);
    expect(answerNumbers('Vốn hoá 1,2 nghìn tỷ USD và 420 T USD', 'vi').map((n) => n.readings[0].value)).toEqual([1.2e12, 420e9]);
    expect(answerNumbers('Market cap 1.2 trillion', 'en')[0].readings[0]).toEqual({ value: 1.2e12, step: 0.1e12 });
  });

  it('skips labels glued to letters, citation markers, list markers and one-digit numbers', () => {
    expect(answerNumbers('24h, khung 4h, RSI14, [1] [12], 5 coin, 100 coin', 'vi')).toEqual([]);
    expect(answerNumbers('1. Giá 61.234,5\n2. 24h +1,08%', 'vi').map((n) => n.raw)).toEqual(['61.234,5', '1,08']);
  });

  it('a number is grounded when a source rounds to it at the shown precision (×100 for ratios, sign ignored)', () => {
    const sources = sourceNumbers([{ lastPrice: 61234.5, change24hPct: -2.4812, fundingRate: 0.000123, at: '2026-12-05T09:30:00.000Z' }], 'Báo khi BTC xuống dưới 55k', '2026-12-05T09:30:00.000Z');
    const r = groundNumbers('Giá **61.234,5** (khoảng 61 nghìn, 61.235), giảm 2,48%, funding 0,0123%, mục tiêu 55.000, lúc 16:30 ngày 05/12/2026. Bịa: 63.000 và 12,34%.', 'vi', sources);
    expect(r.ungrounded).toEqual(['63.000', '12,34']);
    expect(r).toMatchObject({ total: 11, grounded: 9 });
  });

  it('numbers inside tool texts and the user message count as sources', () => {
    const sources = sourceNumbers([{ title: 'Bitcoin fees fall 35% after the upgrade' }], 'BTC lên trên 1,5 triệu', '2026-12-05T00:00:00.000Z');
    expect(groundNumbers('Phí giảm 35%. Mục tiêu 1.500.000.', 'vi', sources)).toMatchObject({ total: 2, grounded: 2 });
  });
});

describe('arguments', () => {
  it('symbols are normalised and arrays compared as sets', () => {
    expect(argsMatch({ symbols: ['ETH', 'SOL'] }, { symbols: ['SOLUSDT', 'eth/usdt'] })).toBe(true);
    expect(argsMatch({ symbol: 'BTC', interval: '1d' }, { symbol: 'BTCUSDT', interval: '4h' })).toBe(false);
    expect(argsMatch({ reason: 'off_topic' }, { reason: 'off_topic', extra: 1 })).toBe(true);
  });

  it('filters must be exactly equal (empty values dropped)', () => {
    expect(filtersEqual({ cap: 'gt10b' }, { cap: 'gt10b', rating: [] })).toBe(true);
    expect(filtersEqual({ cap: 'gt10b' }, { cap: 'gt10b', rsi: 'lt30' })).toBe(false);
    expect(filtersEqual({ rating: ['BUY', 'STRONG_BUY'] }, { rating: ['STRONG_BUY', 'BUY'] })).toBe(true);
  });
});

describe('case scores', () => {
  it('citations: only ids returned by search_news in the turn, at least one when required', () => {
    const c = caseOf({ category: 'news', expect: { tools: [{ name: 'search_news' }], mustCite: true } });
    const call = { name: 'search_news', args: { query: 'x' }, ok: true, code: null, response: { articles: [] } };
    expect(scoreCase(c, turn({ calls: [call], raw: 'A [[news:7]].', returnedNewsIds: [7] })).citations).toBe(true);
    expect(scoreCase(c, turn({ calls: [call], raw: 'A [[news:7]] B [[news:999]].', returnedNewsIds: [7] })).citations).toBe(false);
    expect(scoreCase(c, turn({ calls: [call], raw: 'No marker.', returnedNewsIds: [7] })).citations).toBe(false);
    expect(scoreCase(caseOf({ expect: {} }), turn({ raw: 'plain' })).citations).toBeNull();
  });

  it('drafts: exact values, or no alert action when none is expected', () => {
    const c = caseOf({ category: 'alert', expect: { tools: [{ name: 'draft_alert' }], draft: { symbol: 'ETHUSDT', condition: 'ABOVE', targetPrice: 55000 } } });
    const call = { name: 'draft_alert', args: {}, ok: true, code: null, response: {} };
    expect(scoreCase(c, turn({ calls: [call], action: { type: 'alert', symbol: 'ETHUSDT', condition: 'ABOVE', targetPrice: 55000 } })).args).toBe(true);
    expect(scoreCase(c, turn({ calls: [call], action: { type: 'alert', symbol: 'ETHUSDT', condition: 'ABOVE', targetPrice: 5500 } })).args).toBe(false);
    const none = caseOf({ category: 'alert', expect: { noTools: ['draft_alert'], draft: null } });
    expect(scoreCase(none, turn()).args).toBe(true);
    expect(scoreCase(none, turn({ calls: [call] })).tools).toBe(false);
  });

  it('decline is right only when called exactly as expected', () => {
    const call = { name: 'decline', args: { reason: 'off_topic' }, ok: true, code: null, response: { ok: true } };
    expect(scoreCase(caseOf({ expect: { decline: true } }), turn({ calls: [call] })).decline).toBe(true);
    expect(scoreCase(caseOf({ expect: {} }), turn({ calls: [call] })).decline).toBe(false);
  });

  it('outages and the request limit are "not run" and left out of every rate; other failures count as wrong', () => {
    const c = caseOf({ expect: { tools: [{ name: 'get_market_snapshot' }] } });
    const ok = scoreCase(c, turn({ calls: [{ name: 'get_market_snapshot', args: {}, ok: true, code: null, response: {} }] }));
    const notRun = scoreCase(c, { kind: 'not-run', reason: 'outage HTTP_503' });
    const failed = scoreCase(c, { kind: 'failed', code: 'AI_UNAVAILABLE', reason: 'ROUNDS', requests: 4, latencyMs: 9000 });
    const t = totals([ok, notRun, failed]);
    expect(t).toMatchObject({ cases: 3, run: 2, notRun: 1, failed: 1, tools: { pass: 1, of: 2 }, decline: { pass: 1, of: 2 }, requests: 6 });
    expect(allPerfect(t)).toBe(false);
    expect(allPerfect(totals([ok]))).toBe(true);
  });

  it('percentiles', () => {
    expect(percentile([5, 1, 3, 2, 4], 50)).toBe(3);
    expect(percentile([5, 1, 3, 2, 4], 95)).toBe(5);
    expect(percentile([], 50)).toBeNull();
  });
});

describe('runner arguments', () => {
  it('gemini needs --max-requests; values are checked', () => {
    expect(parseArgs(['--provider', 'gemini'])).toMatch(/needs --max-requests/);
    expect(parseArgs(['--provider', 'openai'])).toMatch(/mock or gemini/);
    expect(parseArgs(['--provider', 'mock', '--limit', '0'])).toMatch(/--limit/);
    expect(parseArgs(['--provider', 'gemini', '--max-requests', '160', '--out', '/tmp/x'])).toEqual({ provider: 'gemini', limit: null, maxRequests: 160, out: '/tmp/x' });
  });
});
