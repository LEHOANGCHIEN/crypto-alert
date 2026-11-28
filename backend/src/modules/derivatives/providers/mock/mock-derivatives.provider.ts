import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MockSourceControl } from '../../../sources/mock-source-control';
import { parseFuturesTickers, parseLongShortRatio, parseOpenInterest, parsePremiumIndex } from '../binance-futures/binance-futures.parsers';
import type { DerivativesProvider, ForceOrder, FuturesTicker, PremiumIndexItem } from '../../derivatives.types';

const read = <T>(file: string): T => JSON.parse(readFileSync(join(__dirname, 'fixtures', file), 'utf8')) as T;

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
    return parsePremiumIndex(read('premium-index.json'));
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

  subscribeLiquidations(onOrder: (order: ForceOrder) => void): () => void {
    this.listeners.add(onOrder);
    return () => void this.listeners.delete(onOrder);
  }

  /** POST /test/market/liquidation */
  pushLiquidation(order: ForceOrder): void {
    this.listeners.forEach((l) => l(order));
  }
}
