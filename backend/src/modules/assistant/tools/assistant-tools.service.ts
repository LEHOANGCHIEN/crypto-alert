import { Injectable } from '@nestjs/common';
import { AppError } from '../../../common/app-error';
import { isNumberInText } from '../../../common/number-parse';
import { AlertsService } from '../../alerts/alerts.service';
import { PrismaService } from '../../../prisma/prisma.service';
import { CatalogService } from '../../catalog/catalog.service';
import { CandleCacheService } from '../../market/candle-cache.service';
import { SymbolRegistry } from '../../market/symbol-registry';
import { TickerStore } from '../../market/ticker-store';
import type { Ticker } from '../../market/market.types';
import { NewsService } from '../../news/news.service';
import { screen, screenerPath, type Filters } from '../../screener/screener-query';
import { ScreenerService, type ScreenerRow } from '../../screener/screener.service';
import { SentimentService } from '../../sentiment/sentiment.service';
import { SymbolsService } from '../../symbols/symbols.service';
import { capResult } from './cap-result';
import { TOOL_ARGS, type ToolArgs } from './tool-args';
import { TOOL_NAMES, type ToolName } from './tool-declarations';

/** What a tool run knows about the request. Never user data: only the language and the text of the latest message (for `draft_alert`). */
export type ToolContext = { locale: 'vi' | 'en'; userText: string; userId: number; now?: number };

/** API.md `ScreenRow` (decision §2): the compact row of the screen card and of `screen_coins`. */
export type ScreenRow = Pick<ScreenerRow, 'symbol' | 'name' | 'lastPrice' | 'change24hPct' | 'marketCapUsd' | 'quoteVolume' | 'rsi14'>;

/** One tool run: `response` goes back to the model as the function response; the rest is for the loop and the stored message. */
export type ToolOutcome = {
  name: string;
  /** The validated arguments (normalised symbols, defaults applied); `{}` when they were invalid or the tool is unknown (never what the model wrote). */
  args: Record<string, unknown>;
  ok: boolean;
  code: string | null;
  response: Record<string, unknown>;
  /** ISO time of the data, for `data_at`. */
  at: string | null;
  /** search_news: the article ids it returned (the only valid citations of this turn). */
  newsIds?: number[];
  /** screen_coins / draft_alert: what becomes the message's action. */
  screen?: { filters: Filters; sort: string; dir: 'asc' | 'desc'; total: number; rows: ScreenRow[] };
  draft?: { symbol: string; condition: 'ABOVE' | 'BELOW'; targetPrice: number; currentPrice: number };
};

export const OVERVIEW_MIN_VOLUME_USDT = 1_000_000;
const OVERVIEW_TOP = 5;
const NEWS_LIMIT = 5;

const fail = (name: string, args: Record<string, unknown>, code: string, at: string | null = null): ToolOutcome => ({
  name,
  args,
  ok: false,
  code,
  response: { ok: false, code },
  at,
});
const isToolName = (n: string): n is ToolName => (TOOL_NAMES as readonly string[]).includes(n);
const rounded = (v: number | null, digits = 8): number | null => (v === null ? null : Number(v.toFixed(digits)));

/**
 * The read-only tools of the assistant (reviews/phase-7f-assistant.decision.md §3). Every tool reads the same services, caches and
 * data as the pages; none sends the current user's data to the model (`draft_alert` only checks the alert limit on our side). Arguments are
 * validated here before anything runs; every result is JSON with `at` and at most 8,000 characters.
 */
@Injectable()
export class AssistantToolsService {
  constructor(
    private readonly registry: SymbolRegistry,
    private readonly tickers: TickerStore,
    private readonly candles: CandleCacheService,
    private readonly screener: ScreenerService,
    private readonly symbols: SymbolsService,
    private readonly sentiment: SentimentService,
    private readonly catalog: CatalogService,
    private readonly news: NewsService,
    private readonly alerts: AlertsService,
    private readonly prisma: PrismaService,
  ) {}

  async run(name: string, rawArgs: unknown, ctx: ToolContext): Promise<ToolOutcome> {
    const raw = rawArgs !== null && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? (rawArgs as Record<string, unknown>) : {};
    if (!isToolName(name)) return fail(name, {}, 'UNKNOWN_TOOL');
    const parsed = TOOL_ARGS[name].safeParse(raw);
    if (!parsed.success) return fail(name, {}, 'INVALID_ARGS');
    const args = parsed.data as Record<string, unknown>;
    try {
      const out = await this.execute(name, parsed.data, ctx);
      const response = capResult(out.response);
      const ok = response.ok !== false;
      // Citations may only name articles the model actually received: the list after the 8,000-character cap.
      const newsIds = name === 'search_news' ? (Array.isArray(response.articles) ? (response.articles as Array<{ id: number }>).map((a) => a.id) : []) : undefined;
      return { name, args, ok, code: ok ? null : String(response.code), response, at: out.at, newsIds, screen: out.screen, draft: out.draft };
    } catch (e) {
      // Our services throw AppError codes (SYMBOL_NOT_FOUND, MARKET_DATA_UNAVAILABLE, SOURCE_UNAVAILABLE…): the model explains them.
      if (e instanceof AppError) return fail(name, args, e.code);
      throw e;
    }
  }

  private async execute<N extends ToolName>(name: N, a: ToolArgs[N], ctx: ToolContext): Promise<Omit<ToolOutcome, 'name' | 'args' | 'ok' | 'code'>> {
    const now = new Date(ctx.now ?? Date.now()).toISOString();
    switch (name) {
      case 'get_market_snapshot':
        return this.snapshot((a as ToolArgs['get_market_snapshot']).symbols, now);
      case 'get_technicals':
        return this.technicals(a as ToolArgs['get_technicals']);
      case 'get_price_history':
        return this.history(a as ToolArgs['get_price_history'], now);
      case 'get_derivatives':
        return this.derivatives((a as ToolArgs['get_derivatives']).symbol, now);
      case 'get_market_overview':
        return this.overview(now);
      case 'search_news':
        return this.searchNews(a as ToolArgs['search_news'], ctx, now);
      case 'screen_coins':
        return this.screenCoins(a as ToolArgs['screen_coins'], now);
      case 'draft_alert':
        return this.draftAlert(a as ToolArgs['draft_alert'], ctx, now);
      case 'decline':
        return { response: { ok: true }, at: null };
    }
    return { response: { ok: false, code: 'UNKNOWN_TOOL' }, at: null };
  }

  /** The screener rows with Binance's live price, 24h change and volume (the same overlay as the page). */
  private async liveRows(): Promise<ScreenerRow[]> {
    const [{ rows }, tickers] = await Promise.all([this.screener.get(), this.tickers.list()]);
    const bySymbol = new Map<string, Ticker>(tickers.map((t) => [t.symbol, t]));
    return rows.map((r) => {
      const t = bySymbol.get(r.symbol);
      return t ? { ...r, lastPrice: t.lastPrice, change24hPct: t.priceChangePercent, quoteVolume: t.quoteVolume } : r;
    });
  }

  private async snapshot(symbols: string[], now: string) {
    const unique = [...new Set(symbols)];
    const rows = await this.liveRows();
    const bySymbol = new Map(rows.map((r) => [r.symbol, r]));
    const items = unique.map((symbol) => {
      const r = bySymbol.get(symbol);
      if (!r) return { symbol, ok: false, code: 'SYMBOL_NOT_FOUND' };
      return {
        symbol: r.symbol,
        name: r.name,
        lastPrice: r.lastPrice,
        change24hPct: r.change24hPct,
        change7dPct: r.change7dPct,
        change30dPct: r.change30dPct,
        change1yPct: r.change1yPct,
        high52w: r.high52w,
        low52w: r.low52w,
        marketCapUsd: r.marketCapUsd,
        quoteVolume: r.quoteVolume,
        rsi14: rounded(r.rsi14, 2),
        sma50: r.sma50,
        sma200: r.sma200,
        techRating: r.techRating,
        fundingRate: r.fundingRate,
        openInterestUsd: r.openInterestUsd,
      };
    });
    return { response: { at: now, items }, at: now };
  }

  private async technicals({ symbol, interval }: ToolArgs['get_technicals']) {
    const t = await this.symbols.technicals(symbol, interval);
    const group = (g: typeof t.summary) => ({
      rating: g.rating,
      buy: g.buy,
      neutral: g.neutral,
      sell: g.sell,
      items: g.items.map((i) => ({ name: i.name, params: i.params, value: rounded(i.value, 8), action: i.action })),
    });
    const at = new Date(t.computedAt).toISOString();
    const summary = { rating: t.summary.rating, buy: t.summary.buy, neutral: t.summary.neutral, sell: t.summary.sell };
    return { response: { at, symbol, interval, summary, movingAverages: group(t.movingAverages), oscillators: group(t.oscillators) }, at };
  }

  private async history({ symbol, interval, bars }: ToolArgs['get_price_history'], now: string) {
    const candles = await this.candles.getKlines(symbol, interval, bars);
    if (candles.length === 0) return { response: { ok: false, code: 'MARKET_DATA_UNAVAILABLE' }, at: null };
    const first = candles[0];
    const last = candles[candles.length - 1];
    const response = {
      at: now,
      symbol,
      interval,
      bars: candles.length,
      from: new Date(first.openTime).toISOString(),
      open: first.open,
      close: last.close,
      changePct: rounded(((last.close - first.open) / first.open) * 100, 2),
      high: Math.max(...candles.map((c) => c.high)),
      low: Math.min(...candles.map((c) => c.low)),
      closes: candles.map((c) => c.close),
    };
    return { response, at: now };
  }

  private async derivatives(symbol: string, now: string) {
    const d = await this.symbols.derivativesOf(symbol);
    if (!d.hasPerp) return { response: { at: now, symbol, hasPerp: false }, at: now };
    const lastLs = d.longShortHistory.at(-1)?.value ?? null;
    const liq = d.liquidations24hHourly.reduce((s, p) => ({ longUsd: s.longUsd + p.longUsd, shortUsd: s.shortUsd + p.shortUsd }), { longUsd: 0, shortUsd: 0 });
    const response = {
      at: now,
      symbol,
      hasPerp: true,
      fundingRate: d.fundingRate,
      nextFundingTime: d.nextFundingTime === null ? null : new Date(d.nextFundingTime).toISOString(),
      openInterestUsd: d.openInterestUsd,
      oiChange30dPct: rounded(d.oiChange30dPct, 2),
      longShortRatio: rounded(lastLs, 4),
      liquidations24h: { longUsd: Math.round(liq.longUsd), shortUsd: Math.round(liq.shortUsd) },
    };
    return { response, at: now };
  }

  private async overview(now: string) {
    const optional = async <T>(f: () => Promise<T>): Promise<T | null> => {
      try {
        return await f();
      } catch (e) {
        if (e instanceof AppError) return null; // one missing source does not hide the others
        throw e;
      }
    };
    const [fg, global, tickers] = await Promise.all([optional(() => this.sentiment.get(1)), optional(() => this.catalog.getGlobal()), this.tickers.list()]);
    const liquid = tickers.filter((t) => t.quoteVolume >= OVERVIEW_MIN_VOLUME_USDT);
    const row = (t: Ticker) => ({ symbol: t.symbol, lastPrice: t.lastPrice, change24hPct: t.priceChangePercent });
    const byChange = [...liquid].sort((a, b) => b.priceChangePercent - a.priceChangePercent || a.symbol.localeCompare(b.symbol));
    const response = {
      at: now,
      fearGreed: fg === null ? null : { value: fg.current.value, classification: fg.current.classification, day: fg.current.day },
      global:
        global === null
          ? null
          : { totalMarketCapUsd: global.totalMarketCapUsd, marketCapChange24hPct: rounded(global.marketCapChange24hPct, 2), btcDominance: rounded(global.btcDominance, 2), updatedAt: global.updatedAt },
      gainers: byChange.slice(0, OVERVIEW_TOP).map(row),
      losers: byChange.slice(-OVERVIEW_TOP).reverse().map(row),
    };
    return { response, at: global?.updatedAt ?? now };
  }

  private async searchNews({ query, symbol, days }: ToolArgs['search_news'], ctx: ToolContext, now: string) {
    if (symbol !== undefined) await this.registry.require(symbol);
    const articles = await this.news.searchForAssistant({ query, symbol, days, locale: ctx.locale, limit: NEWS_LIMIT, now: ctx.now });
    return { response: { at: now, articles }, at: now };
  }

  /**
   * Decision §5: the checks of `POST /alerts` in their order, without creating anything. The target must be a number written in the
   * user's latest message (any vi/en reading, k/nghìn/tr/triệu/m suffixes): a price invented by the model or read in a news text is
   * refused with `PRICE_NOT_IN_MESSAGE` before anything else. The user's alert count is only checked on our side (`ALERT_LIMIT_REACHED`); it is never part of what the model receives.
   */
  private async draftAlert({ symbol, condition, targetPrice }: ToolArgs['draft_alert'], ctx: ToolContext, now: string) {
    if (!isNumberInText(targetPrice, ctx.userText)) return { response: { ok: false, code: 'PRICE_NOT_IN_MESSAGE' }, at: null };
    const { currentPrice } = await this.alerts.check(this.prisma, ctx.userId, { symbol, condition, targetPrice });
    return {
      response: { at: now, ok: true, symbol, condition, targetPrice, currentPrice },
      at: now,
      draft: { symbol, condition, targetPrice, currentPrice },
    };
  }

  private async screenCoins({ filters, sort, dir, limit }: ToolArgs['screen_coins'], now: string) {
    const rows = await this.liveRows();
    const matched = screen(rows, filters, sort, dir);
    const top: ScreenRow[] = matched.slice(0, limit).map((r) => ({
      symbol: r.symbol,
      name: r.name,
      lastPrice: r.lastPrice,
      change24hPct: r.change24hPct,
      marketCapUsd: r.marketCapUsd,
      quoteVolume: r.quoteVolume,
      rsi14: rounded(r.rsi14, 2),
    }));
    const path = screenerPath(filters, sort, dir);
    return {
      response: { at: now, total: matched.length, rows: top, path },
      at: now,
      screen: { filters, sort, dir, total: matched.length, rows: top },
    };
  }
}
