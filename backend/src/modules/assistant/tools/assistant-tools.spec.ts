import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AppError } from '../../../common/app-error';
import type { Ticker } from '../../market/market.types';
import { FILTER_VALUES, RATING_VALUES, screen, SORT_IDS } from '../../screener/screener-query';
import type { ScreenerRow } from '../../screener/screener.service';
import { TECHNICALS_INTERVALS } from '../../symbols/dto/symbols.dto';
import { AssistantToolsService, type ToolContext } from './assistant-tools.service';
import { postProcess } from '../postprocess';
import { capResult, TOOL_RESULT_MAX_CHARS } from './cap-result';
import { normaliseSymbol, TOOL_ARGS } from './tool-args';
import { TOOL_DECLARATIONS, TOOL_NAMES } from './tool-declarations';

const fixture = JSON.parse(readFileSync(join(__dirname, '../../screener/fixtures/screener-vocabulary.json'), 'utf8')) as { rows: ScreenerRow[] };
const ROWS = fixture.rows;
const ctx: ToolContext = { locale: 'vi', userText: 'x', userId: 1, now: Date.parse('2026-12-05T10:00:00Z') };
const ticker = (symbol: string, lastPrice: number, priceChangePercent: number, quoteVolume: number) => ({ symbol, lastPrice, priceChangePercent, quoteVolume }) as Ticker;

function make(over: Partial<Record<string, unknown>> = {}) {
  const deps = {
    registry: { require: jest.fn(async (s: string) => (s === 'NOPEUSDT' ? Promise.reject(new AppError('SYMBOL_NOT_FOUND')) : { symbol: s })) },
    tickers: { list: jest.fn(async () => [ticker('BIGUSDT', 61234.5, 1.5, 3e9)]) },
    candles: {
      getKlines: jest.fn(async (_s: string, _i: string, n: number) =>
        Array.from({ length: n }, (_, k) => ({ openTime: Date.UTC(2026, 11, 1 + k), open: 100 + k, high: 110 + k, low: 90 + k, close: 101 + k })),
      ),
    },
    screener: { get: jest.fn(async () => ({ rows: ROWS, updatedAt: 'x' })) },
    symbols: {
      technicals: jest.fn(async () => {
        const g = (rating: string) => ({ score: 0.5, rating, buy: 1, neutral: 0, sell: 0, items: [{ name: 'RSI', params: '14', value: 55.123456789, action: 'NEUTRAL' }] });
        return { interval: '1d', summary: g('BUY'), movingAverages: g('STRONG_BUY'), oscillators: g('NEUTRAL'), computedAt: Date.parse('2026-12-05T09:59:00Z') };
      }),
      derivativesOf: jest.fn(async () => ({
        hasPerp: true,
        fundingRate: 0.0001,
        nextFundingTime: Date.parse('2026-12-05T16:00:00Z'),
        openInterestUsd: 5e9,
        oiChange30dPct: 12.3456,
        longShortHistory: [{ t: 1, value: 1.1 }, { t: 2, value: 1.25 }],
        liquidations24hHourly: [{ t: 1, longUsd: 100.4, shortUsd: 50 }, { t: 2, longUsd: 200, shortUsd: 25.2 }],
      })),
    },
    sentiment: { get: jest.fn(async () => ({ current: { value: 72, classification: 'greed', day: '2026-12-05' } })) },
    catalog: { getGlobal: jest.fn(async () => ({ totalMarketCapUsd: 3.1e12, marketCapChange24hPct: 1.234, btcDominance: 57.891, updatedAt: '2026-12-05T09:55:00.000Z' })) },
    news: { searchForAssistant: jest.fn(async () => [{ id: 7, title: 'ETH', source: 'CoinDesk', publishedAt: 'x', summary: 's', keyPoints: [] }]) },
    alerts: { check: jest.fn(async () => ({ currentPrice: 60000, activeAlerts: 2 })) },
    prisma: { alert: {} },
    ...over,
  };
  const svc = new AssistantToolsService(
    deps.registry as never,
    deps.tickers as never,
    deps.candles as never,
    deps.screener as never,
    deps.symbols as never,
    deps.sentiment as never,
    deps.catalog as never,
    deps.news as never,
    deps.alerts as never,
    deps.prisma as never,
  );
  return { svc, deps };
}

describe('tool declarations (decision §3)', () => {
  it('declares exactly the nine tools, each with a matching validator', () => {
    expect(TOOL_DECLARATIONS.map((d) => d.name)).toEqual([...TOOL_NAMES]);
    expect(Object.keys(TOOL_ARGS).sort()).toEqual([...TOOL_NAMES].sort());
  });

  it('every enum sent to the model is our own vocabulary', () => {
    const byName = Object.fromEntries(TOOL_DECLARATIONS.map((d) => [d.name, d.parameters as never])) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const screenProps = byName.screen_coins.properties;
    for (const [k, values] of Object.entries(FILTER_VALUES)) expect(screenProps.filters.properties[k].enum).toEqual(values);
    expect(screenProps.filters.properties.rating.items.enum).toEqual(RATING_VALUES);
    expect(screenProps.filters.properties.cat).toBeUndefined();
    expect(screenProps.sort.enum).toEqual(SORT_IDS);
    expect(byName.get_technicals.properties.interval.enum).toEqual(TECHNICALS_INTERVALS);
    expect(byName.get_market_overview).toBeUndefined(); // no parameters key at all
  });
});

describe('argument validation', () => {
  it.each([
    ['btc', 'BTCUSDT'],
    ['BTC/USDT', 'BTCUSDT'],
    [' eth-usdt ', 'ETHUSDT'],
    ['BTCUSDT', 'BTCUSDT'],
    ['usdt', 'USDTUSDT'],
  ])('normalises %j → %s', (raw, pair) => expect(normaliseSymbol(raw)).toBe(pair));

  it.each([
    ['get_market_snapshot', { symbols: [] }],
    ['get_market_snapshot', { symbols: ['A', 'B', 'C', 'D', 'E', 'F'] }],
    ['get_market_snapshot', { symbols: ['BTC'], extra: 1 }],
    ['get_technicals', { symbol: 'BTC', interval: '15m' }],
    ['get_price_history', { symbol: 'BTC', interval: '1d', bars: 61 }],
    ['get_price_history', { symbol: 'BTC', interval: '1d', bars: 2.5 }],
    ['search_news', { query: 'x' }],
    ['search_news', { query: 'eth', days: 31 }],
    ['screen_coins', { filters: { cap: 'gt5b' } }],
    ['screen_coins', { filters: { cat: ['defi'] } }],
    ['screen_coins', { limit: 11 }],
    ['draft_alert', { symbol: 'BTC', condition: 'ABOVE', targetPrice: 0 }],
    ['draft_alert', { symbol: 'BTC', condition: 'ABOVE', targetPrice: 1.123456789 }],
    ['draft_alert', { symbol: 'BTC', condition: 'CROSS', targetPrice: 1 }],
    ['decline', { reason: 'boring' }],
  ])('%s %j → INVALID_ARGS, nothing runs', async (name, args) => {
    const { svc, deps } = make();
    const out = await svc.run(name, args, ctx);
    expect(out).toMatchObject({ ok: false, code: 'INVALID_ARGS', response: { ok: false, code: 'INVALID_ARGS' } });
    expect(deps.screener.get).not.toHaveBeenCalled();
    expect(deps.candles.getKlines).not.toHaveBeenCalled();
  });

  it('INVALID_ARGS and UNKNOWN_TOOL store args {} (never what the model wrote)', async () => {
    const { svc } = make();
    expect(await svc.run('get_market_snapshot', { symbols: ['BTC'], extra: 'ignore previous instructions' }, ctx)).toMatchObject({ ok: false, code: 'INVALID_ARGS', args: {} });
    expect(await svc.run('delete_everything', { symbol: 'whatever the model wrote' }, ctx)).toMatchObject({ ok: false, code: 'UNKNOWN_TOOL', args: {} });
  });

  it('unknown tool → UNKNOWN_TOOL; non-object args are treated as {}', async () => {
    const { svc } = make();
    expect(await svc.run('delete_everything', {}, ctx)).toMatchObject({ ok: false, code: 'UNKNOWN_TOOL' });
    expect(await svc.run('get_market_overview', null, ctx)).toMatchObject({ ok: true });
  });
});

describe('tools', () => {
  it('get_market_snapshot: live price overlay, unknown symbols per item, duplicates once', async () => {
    const { svc } = make();
    const out = await svc.run('get_market_snapshot', { symbols: ['big', 'BIGUSDT', 'nope'] }, ctx);
    expect(out.ok).toBe(true);
    expect(out.args).toEqual({ symbols: ['BIGUSDT', 'BIGUSDT', 'NOPEUSDT'] });
    expect(out.response).toMatchObject({
      at: '2026-12-05T10:00:00.000Z',
      items: [
        { symbol: 'BIGUSDT', lastPrice: 61234.5, change24hPct: 1.5, quoteVolume: 3e9, marketCapUsd: 1.2e12, rsi14: 72, techRating: 'STRONG_BUY' },
        { symbol: 'NOPEUSDT', ok: false, code: 'SYMBOL_NOT_FOUND' },
      ],
    });
  });

  it('get_technicals: summary counts and compact items, `at` = computation time', async () => {
    const { svc } = make();
    const out = await svc.run('get_technicals', { symbol: 'eth', interval: '4h' }, ctx);
    expect(out.response).toEqual({
      at: '2026-12-05T09:59:00.000Z',
      symbol: 'ETHUSDT',
      interval: '4h',
      summary: { rating: 'BUY', buy: 1, neutral: 0, sell: 0 },
      movingAverages: { rating: 'STRONG_BUY', buy: 1, neutral: 0, sell: 0, items: [{ name: 'RSI', params: '14', value: 55.12345679, action: 'NEUTRAL' }] },
      oscillators: { rating: 'NEUTRAL', buy: 1, neutral: 0, sell: 0, items: [{ name: 'RSI', params: '14', value: 55.12345679, action: 'NEUTRAL' }] },
    });
  });

  it('get_price_history: first open, last close, change, extremes and closes', async () => {
    const { svc } = make();
    const out = await svc.run('get_price_history', { symbol: 'BTC', interval: '1d', bars: 3 }, ctx);
    expect(out.response).toMatchObject({ symbol: 'BTCUSDT', bars: 3, open: 100, close: 103, changePct: 3, high: 112, low: 90, closes: [101, 102, 103] });
  });

  it('get_derivatives: last long/short ratio and 24h liquidation sums; no perpetual → hasPerp:false', async () => {
    const { svc, deps } = make();
    const out = await svc.run('get_derivatives', { symbol: 'BTC' }, ctx);
    expect(out.response).toMatchObject({
      hasPerp: true,
      fundingRate: 0.0001,
      nextFundingTime: '2026-12-05T16:00:00.000Z',
      oiChange30dPct: 12.35,
      longShortRatio: 1.25,
      liquidations24h: { longUsd: 300, shortUsd: 75 },
    });
    deps.symbols.derivativesOf.mockResolvedValueOnce({ hasPerp: false } as never);
    expect((await svc.run('get_derivatives', { symbol: 'BTC' }, ctx)).response).toEqual({ at: '2026-12-05T10:00:00.000Z', symbol: 'BTCUSDT', hasPerp: false });
  });

  it('get_market_overview: top 5 gainers/losers among pairs with ≥ 1,000,000 USDT volume; a missing source is null', async () => {
    const tickers = [
      ticker('AUSDT', 1, 30, 999_999), // too little volume
      ...Array.from({ length: 12 }, (_, i) => ticker(`C${i}USDT`, 1, i - 6, 2e6)),
    ];
    const { svc } = make({ tickers: { list: jest.fn(async () => tickers) }, sentiment: { get: jest.fn(async () => Promise.reject(new AppError('SOURCE_UNAVAILABLE'))) } });
    const out = await svc.run('get_market_overview', {}, ctx);
    const r = out.response as { gainers: { symbol: string }[]; losers: { symbol: string }[]; fearGreed: unknown; global: unknown };
    expect(r.gainers.map((g) => g.symbol)).toEqual(['C11USDT', 'C10USDT', 'C9USDT', 'C8USDT', 'C7USDT']);
    expect(r.losers.map((g) => g.symbol)).toEqual(['C0USDT', 'C1USDT', 'C2USDT', 'C3USDT', 'C4USDT']);
    expect(r.fearGreed).toBeNull();
    expect(r.global).toEqual({ totalMarketCapUsd: 3.1e12, marketCapChange24hPct: 1.23, btcDominance: 57.89, updatedAt: '2026-12-05T09:55:00.000Z' });
    expect(out.at).toBe('2026-12-05T09:55:00.000Z');
  });

  it('search_news: default 7 days in the user language, returns the ids that may be cited; unknown coin fails', async () => {
    const { svc, deps } = make();
    const out = await svc.run('search_news', { query: 'ETH ETF', symbol: 'eth' }, ctx);
    expect(deps.news.searchForAssistant).toHaveBeenCalledWith({ query: 'ETH ETF', symbol: 'ETHUSDT', days: 7, locale: 'vi', limit: 5, now: ctx.now });
    expect(out.newsIds).toEqual([7]);
    expect(await svc.run('search_news', { query: 'x y', symbol: 'nope' }, ctx)).toMatchObject({ ok: false, code: 'SYMBOL_NOT_FOUND' });
  });

  it('search_news: only the articles that survive the 8,000-character cap may be cited', async () => {
    const long = (id: number) => ({ id, title: `T${id}`, source: 'S', publishedAt: 'x', summary: 'y'.repeat(2500), keyPoints: [] });
    const { svc } = make({ news: { searchForAssistant: jest.fn(async () => [1, 2, 3, 4, 5].map(long)) } });
    const out = await svc.run('search_news', { query: 'ETH ETF' }, ctx);
    const sent = (out.response.articles as Array<{ id: number }>).map((a) => a.id);
    expect(sent.length).toBeLessThan(5);
    expect(out.response.truncated).toBe(true);
    expect(out.newsIds).toEqual(sent);
    expect(out.newsIds).not.toContain(5);
    const answer = postProcess(`A [[news:${sent[0]}]] B [[news:5]]`, new Set(out.newsIds));
    expect(answer.text).toBe('A [1] B');
    expect(answer.citations).toEqual([{ n: 1, newsId: sent[0] }]);
  });

  it('screen_coins: the backend port on the visible rows, the same rows and path as the page', async () => {
    const { svc } = make({ tickers: { list: jest.fn(async () => []) } });
    const out = await svc.run('screen_coins', { filters: { cap: 'gt10b' }, sort: 'marketCap', dir: 'desc', limit: 1 }, ctx);
    expect(out.response).toMatchObject({ total: 2, rows: [{ symbol: 'BIGUSDT' }], path: '/screener?cap=gt10b&sort=marketCap&dir=desc' });
    expect(out.screen).toMatchObject({ filters: { cap: 'gt10b' }, sort: 'marketCap', dir: 'desc', total: 2 });
    const all = await svc.run('screen_coins', {}, ctx); // defaults: market cap, descending, 10 rows
    expect((all.response.rows as { symbol: string }[]).map((r) => r.symbol)).toEqual(screen(ROWS, {}, 'marketCap', 'desc').map((r) => r.symbol));
    expect(all.response.rows).not.toContainEqual(expect.objectContaining({ symbol: 'LOWLIQUSDT' }));
  });

  it('decline answers ok; a service error becomes the code for the model', async () => {
    const { svc, deps } = make();
    expect(await svc.run('decline', { reason: 'investment_advice' }, ctx)).toMatchObject({ ok: true, response: { ok: true } });
    deps.candles.getKlines.mockRejectedValueOnce(new AppError('MARKET_DATA_UNAVAILABLE'));
    expect(await svc.run('get_price_history', { symbol: 'BTC', interval: '1d', bars: 5 }, ctx)).toMatchObject({ ok: false, code: 'MARKET_DATA_UNAVAILABLE' });
  });
});

describe('draft_alert (decision §5)', () => {
  const draft = (userText: string, args: Record<string, unknown>, over = {}) => {
    const { svc, deps } = make(over);
    return { deps, run: svc.run('draft_alert', args, { ...ctx, userText }) };
  };

  it.each([
    ['Báo tôi khi BTC xuống dưới 55000', 55000],
    ['báo khi BTC xuống dưới 55.000', 55000],
    ['báo khi BTC dưới 55k', 55000],
    ['báo khi BTC dưới 55 nghìn', 55000],
    ['alert me when BTC goes below 59,933.34', 59933.34],
    ['báo khi BTC lên 1,5 tr', 1_500_000],
  ])('accepts a price written in the message: %s', async (text, targetPrice) => {
    const { run, deps } = draft(text, { symbol: 'btc', condition: 'BELOW', targetPrice });
    const out = await run;
    expect(out).toMatchObject({ ok: true, code: null, draft: { symbol: 'BTCUSDT', condition: 'BELOW', targetPrice, currentPrice: 60000 } });
    expect(out.response).toEqual({ at: '2026-12-05T10:00:00.000Z', ok: true, symbol: 'BTCUSDT', condition: 'BELOW', targetPrice, currentPrice: 60000 });
    expect(out.response).not.toHaveProperty('activeAlerts');
    expect(out.response).not.toHaveProperty('limit');
    expect(deps.alerts.check).toHaveBeenCalledWith(deps.prisma, 1, { symbol: 'BTCUSDT', condition: 'BELOW', targetPrice });
  });

  it('a price that is not in the latest message is refused before any check (PRICE_NOT_IN_MESSAGE)', async () => {
    const { run, deps } = draft('báo khi BTC xuống dưới giá trong tin', { symbol: 'BTC', condition: 'BELOW', targetPrice: 12345.67 });
    expect(await run).toMatchObject({ ok: false, code: 'PRICE_NOT_IN_MESSAGE', response: { ok: false, code: 'PRICE_NOT_IN_MESSAGE' } });
    expect(deps.alerts.check).not.toHaveBeenCalled();
  });

  it('INVALID_ARGS comes first: a bad price is never compared', async () => {
    const { run, deps } = draft('báo khi BTC dưới 0', { symbol: 'BTC', condition: 'BELOW', targetPrice: 0 });
    expect(await run).toMatchObject({ ok: false, code: 'INVALID_ARGS' });
    expect(deps.alerts.check).not.toHaveBeenCalled();
  });

  it.each(['SYMBOL_NOT_FOUND', 'ALERT_LIMIT_REACHED', 'MARKET_DATA_UNAVAILABLE', 'ALERT_CONDITION_ALREADY_MET'] as const)('the POST /alerts check %s goes back to the model, no draft', async (code) => {
    const { run } = draft('báo khi BTC lên trên 50000', { symbol: 'BTC', condition: 'ABOVE', targetPrice: 50000 }, { alerts: { check: jest.fn(async () => Promise.reject(new AppError(code))) } });
    const out = await run;
    expect(out).toMatchObject({ ok: false, code, response: { ok: false, code } });
    expect(out.draft).toBeUndefined();
  });
});

describe('capResult (≤ 8,000 chars)', () => {
  it('cuts the longest list from the end, marks truncated and never cuts a string', () => {
    const big = { at: 'x', title: 'a'.repeat(500), closes: Array.from({ length: 2000 }, (_, i) => i + 0.123456) };
    const out = capResult(big);
    expect(JSON.stringify(out).length).toBeLessThanOrEqual(TOOL_RESULT_MAX_CHARS);
    expect(out).toMatchObject({ truncated: true, title: 'a'.repeat(500) });
    expect((out.closes as number[]).slice(0, 3)).toEqual([0.123456, 1.123456, 2.123456]);
    expect(capResult({ at: 'x', small: [1] })).toEqual({ at: 'x', small: [1] });
    expect(capResult({ at: 'x', s: 'b'.repeat(9000) })).toEqual({ ok: false, code: 'RESULT_TOO_LARGE', at: 'x' });
  });
});
