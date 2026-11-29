import { expect, type APIRequestContext, type Page } from '@playwright/test';

export type Source = 'catalog' | 'derivatives' | 'sentiment';

async function post(request: APIRequestContext, path: string, data: object) {
  const res = await request.post(`/api/v1/test/${path}`, { data });
  if (!res.ok()) throw new Error(`${path} → HTTP ${res.status()}`);
  return ((await res.json()) as { data: { status?: { status: string } } }).data;
}

export const setSource = (request: APIRequestContext, source: Source, failing: boolean, clearCache = false) =>
  post(request, 'sources/state', { source, failing, clearCache });

export const runJob = (request: APIRequestContext, job: string) => post(request, 'jobs/run', { job });

export const pushLiquidation = (request: APIRequestContext, symbol: string, side: 'BUY' | 'SELL', usd: number) =>
  post(request, 'market/liquidation', { symbol, side, usd });

export async function api<T>(request: APIRequestContext, path: string): Promise<T> {
  const res = await request.get(`/api/v1${path}`);
  if (!res.ok()) throw new Error(`${path} → HTTP ${res.status()}`);
  return ((await res.json()) as { data: T }).data;
}

/** Vietnamese (default UI language) number formats, mirroring shared/format without importing app code. */
export const vi = {
  compact: (v: number) => new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 }).format(v),
  usd: (v: number) => `${vi.compact(v)} USD`,
  price: (v: number, d = 2) => new Intl.NumberFormat('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }).format(v),
  /** Price without a pair precision (CoinGecko-only coins): ≥ 1 → 2 decimals, ≥ 0.01 → 4, else 6. */
  autoPrice: (v: number) => vi.price(v, Math.abs(v) >= 1 ? 2 : Math.abs(v) >= 0.01 ? 4 : 6),
  percent: (v: number) => {
    const abs = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(v));
    const r = Number(Math.abs(v).toFixed(2));
    return `${r === 0 ? '' : v > 0 ? '+' : '−'}${abs}%`;
  },
  decimal: (v: number, d: number) => new Intl.NumberFormat('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }).format(v),
  funding: (fraction: number) => {
    const pct = fraction * 100;
    const r = Number(Math.abs(pct).toFixed(4));
    return `${r === 0 ? '' : pct > 0 ? '+' : '−'}${new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 4, maximumFractionDigits: 4 }).format(Math.abs(pct))}%`;
  },
  /** epoch ms → "dd/MM/yyyy HH:mm" in Asia/Ho_Chi_Minh (guest timezone). */
  dateTime: (ms: number) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .formatToParts(ms)
        .map((x) => [x.type, x.value]),
    );
    return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
  },
  hm: (ms: number) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ms),
};

/** "1.234,56" / "−3,23%" → number. */
export const parseVi = (s: string): number => Number(s.replace(/[^\d,−-]/g, '').replace(/\./g, '').replace('−', '-').replace(',', '.'));

/** Waits for the realtime tickers subscription of a page (`data-live="true"`) before mock ticks are pushed. */
export const waitLive = (page: Page, pageTestId: string) => expect(page.getByTestId(pageTestId)).toHaveAttribute('data-live', 'true');

/** Records uncaught page errors; call `.expectNone()` at the end of a degraded-state check. */
export function trackPageErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { expectNone: () => expect(errors, 'uncaught page errors').toEqual([]) };
}

export type CatalogCoin = { id: string; symbol: string; name: string; rank: number; binanceSymbol: string | null; priceUsd: number | null; change24hPct: number | null; change7dPct: number | null; marketCapUsd: number | null; volume24hUsd: number | null; sparkline7d: number[]; categories: string[] };
export type ScreenerRow = { symbol: string; techRating: string | null; maRating: string | null; oscRating: string | null; rsi14: number | null; sma50: number | null; sma200: number | null; lastPrice: number; change24hPct: number; change7dPct: number | null; marketCapUsd: number | null; quoteVolume: number; fundingRate: number | null; category: string | null };
export type Ticker = { symbol: string; lastPrice: number; priceChangePercent: number; quoteVolume: number };
