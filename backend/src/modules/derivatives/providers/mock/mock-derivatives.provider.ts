import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MockSourceControl } from '../../../sources/mock-source-control';
import { FUNDING_LIMIT, fundingWindowStart, parseFundingHistory, parseFuturesTickers, parseLongShortHistory, parseLongShortRatio, parseOpenInterest, parseOpenInterestHist, parsePremiumIndex } from '../binance-futures/binance-futures.parsers';
import type { DailyPoint, DerivativesProvider, ForceOrder, FuturesTicker, PremiumIndexItem } from '../../derivatives.types';

const read = <T>(file: string): T => JSON.parse(readFileSync(join(__dirname, 'fixtures', file), 'utf8')) as T;

const DAY_MS = 86_400_000;
const FUNDING_MS = 8 * 3_600_000;
const MIN_FUNDING_MARGIN_MS = 10 * 60_000;

/**
 * The next funding settlement (00/08/16 UTC) the mock reports: never less than 10 minutes ahead, so a countdown test
 * that runs just before a settlement cannot hit 00:00:00 (a boundary closer than that is skipped for the following one).
 */
export function nextMockSettlement(now: number): number {
  const next = Math.floor(now / FUNDING_MS + 1) * FUNDING_MS;
  return next - now < MIN_FUNDING_MARGIN_MS ? next + FUNDING_MS : next;
}
const seed = (s: string): number => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

/**
 * Raw Binance-shaped history rows for the last `days` UTC days (today included), a deterministic function of the symbol and
 * the distance to today — so the shown values never depend on the calendar. The first row is the oldest day.
 */
/** Funding cadence per contract (hours between settlements; default 8): `fixtures/derivatives-history.json`. */
const FUNDING_HOURS = read<{ fundingIntervalHours: Record<string, number> }>('derivatives-history.json').fundingIntervalHours;

function rawHistory(kind: 'oi' | 'funding' | 'ratio', symbol: string, days: number): unknown[] {
  const today = Math.floor(Date.now() / DAY_MS) * DAY_MS;
  const base = (seed(symbol) % 90) + 10;
  const rows: unknown[] = [];
  for (let d = days - 1; d >= 0; d--) {
    const t = today - d * DAY_MS;
    const wave = Math.sin((d + base) / 4);
    if (kind === 'oi') rows.push({ symbol, sumOpenInterest: '1', sumOpenInterestValue: String(base * 1e8 * (1 + 0.1 * wave) * (1 - d * 0.002)), timestamp: t });
    else if (kind === 'ratio') rows.push({ symbol, longShortRatio: String((1.2 + 0.4 * wave).toFixed(4)), longAccount: '0.5', shortAccount: '0.5', timestamp: t });
    else {
      const hours = FUNDING_HOURS[symbol] ?? 8;
      for (let k = 0; k < 24 / hours; k++) rows.push({ symbol, fundingTime: t + k * hours * 3_600_000, fundingRate: String((0.0001 * wave + 0.00002 * (k - 1)).toFixed(8)) });
    }
  }
  return rows;
}

/**
 * Mock Binance Futures: raw Binance JSON fixtures through the same parsers as the real provider; liquidations are
 * pushed by `POST /test/market/liquidation`. Throws `HTTP_503` while the source is `failing`.
 */
export class MockDerivativesProvider implements DerivativesProvider {
  readonly name = 'mock' as const;
  private readonly listeners = new Set<(o: ForceOrder) => void>();
  private readonly openInterest = read<Record<string, unknown>>('open-interest.json');
  private readonly longShort = read<Record<string, unknown>>('long-short.json');

  constructor(private readonly control: MockSourceControl) {}

  async getPremiumIndex(): Promise<PremiumIndexItem[]> {
    this.control.assertWorking('derivatives');
    // The fixture's nextFundingTime is a fixed past instant: the mock reports the next settlement (00/08/16 UTC, ≥ 10 min ahead) instead.
    const next = nextMockSettlement(Date.now());
    return parsePremiumIndex(read('premium-index.json')).map((i) => ({ ...i, nextFundingTime: next }));
  }

  async getFuturesTickers(): Promise<FuturesTicker[]> {
    this.control.assertWorking('derivatives');
    return parseFuturesTickers(read('tickers-24hr.json'));
  }

  async getOpenInterest(symbol: string): Promise<number> {
    this.control.assertWorking('derivatives');
    return parseOpenInterest(this.openInterest[symbol]);
  }

  async getLongShortRatio(symbol: string): Promise<number | null> {
    this.control.assertWorking('derivatives');
    return parseLongShortRatio(this.longShort[symbol] ?? []);
  }

  /** The history series exist for every contract of the tickers fixture (a pair without a contract has none). */
  private assertContract(symbol: string): void {
    if (!(symbol in this.openInterest)) throw new Error(`mock: no contract ${symbol}`);
  }

  async getOpenInterestHistory(symbol: string, days: number): Promise<DailyPoint[]> {
    this.control.assertWorking('derivatives');
    this.assertContract(symbol);
    return parseOpenInterestHist(rawHistory('oi', symbol, days));
  }

  async getFundingHistory(symbol: string, days: number): Promise<DailyPoint[]> {
    this.control.assertWorking('derivatives');
    this.assertContract(symbol);
    return parseFundingHistory(rawHistory('funding', symbol, days), { windowStartMs: fundingWindowStart(days), limit: FUNDING_LIMIT });
  }

  async getLongShortHistory(symbol: string, days: number): Promise<DailyPoint[]> {
    this.control.assertWorking('derivatives');
    this.assertContract(symbol);
    return parseLongShortHistory(rawHistory('ratio', symbol, days));
  }

  subscribeLiquidations(onOrder: (order: ForceOrder) => void): () => void {
    this.listeners.add(onOrder);
    return () => void this.listeners.delete(onOrder);
  }

  /** POST /test/market/liquidation */
  pushLiquidation(order: ForceOrder): void {
    this.listeners.forEach((l) => l(order));
  }
}
