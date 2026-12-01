import { AllPairsStore, toUsdt } from './all-pairs.store';
import type { PairInfo, Ticker } from './market.types';
import { PriceBus } from './price-bus';

const t = (symbol: string, lastPrice: number, quoteVolume: number, eventTime = 1): Ticker => ({ symbol, lastPrice, openPrice: lastPrice, highPrice: lastPrice, lowPrice: lastPrice, priceChangePercent: 1.5, volume: 1, quoteVolume, eventTime });

function store(pairs: PairInfo[], tickers: Ticker[], usdt: Ticker[]) {
  const bus = new PriceBus();
  const provider = { listAllPairs: () => pairs, getAll24hTickers: () => tickers };
  const s = new AllPairsStore(provider as never, bus, { list: async () => [] } as never, { peek: () => new Map(usdt.map((x) => [x.symbol, x])) } as never);
  s.onModuleInit();
  return { s, bus };
}

describe('toUsdt', () => {
  const usdt = new Map([['BTCUSDT', t('BTCUSDT', 50_000, 1)]]);
  it('USDT as is, other quotes via their own USDT pair, null when there is none (never assumed 1:1)', () => {
    expect(toUsdt('USDT', 10, usdt)).toBe(10);
    expect(toUsdt('BTC', 2, usdt)).toBe(100_000);
    expect(toUsdt('USDC', 10, usdt)).toBeNull();
  });
});

describe('AllPairsStore', () => {
  const pairs: PairInfo[] = [
    { symbol: 'BTCUSDT', baseAsset: 'BTC', quoteAsset: 'USDT' },
    { symbol: 'BTCUSDC', baseAsset: 'BTC', quoteAsset: 'USDC' },
    { symbol: 'ETHBTC', baseAsset: 'ETH', quoteAsset: 'BTC' },
    { symbol: 'BTCEUR', baseAsset: 'BTC', quoteAsset: 'EUR' },
  ];
  const usdt = [t('BTCUSDT', 50_000, 900)];

  it('lists the pairs of a base asset sorted by USDT volume desc, null last; pairs without a ticker are skipped', async () => {
    const { s } = store(pairs, [t('BTCUSDT', 50_000, 900), t('BTCUSDC', 50_010, 5_000), t('BTCEUR', 46_000, 70), t('ETHBTC', 0.05, 1)], usdt);
    const rows = await s.forBase('BTC');
    expect(rows.map((r) => r.symbol)).toEqual(['BTCUSDT', 'BTCEUR', 'BTCUSDC']);
    expect(rows.map((r) => r.quoteVolumeUsdt)).toEqual([900, null, null]);
    expect(await s.forBase('ETH')).toEqual([expect.objectContaining({ symbol: 'ETHBTC', quoteVolumeUsdt: 50_000 * 1 })]);
  });

  it('live allTicker events replace the snapshot values (same stream, no new connection)', async () => {
    const { s, bus } = store(pairs, [t('BTCUSDT', 50_000, 900, 1)], usdt);
    bus.emit('allTicker', t('BTCUSDT', 51_000, 950, 5));
    const [row] = await s.forBase('BTC');
    expect(row).toMatchObject({ lastPrice: 51_000, quoteVolume: 950 });
    // an older snapshot never overwrites the live value
    expect((await s.forBase('BTC'))[0].lastPrice).toBe(51_000);
  });
});
