import { downsample, parseCategories, parseGlobal, parseMarkets, parseTrending } from './coingecko.parsers';

describe('CoinGecko parsers', () => {
  it('parseGlobal reads cap, volume, dominance and 24h change; a gap is INVALID_RESPONSE', () => {
    const body = { data: { total_market_cap: { usd: 2e12 }, total_volume: { usd: 9e10 }, market_cap_percentage: { btc: 59.1, eth: 10.2 }, market_cap_change_percentage_24h_usd: -0.6 } };
    expect(parseGlobal(body)).toEqual({ totalMarketCapUsd: 2e12, totalVolumeUsd: 9e10, btcDominance: 59.1, ethDominance: 10.2, marketCapChange24hPct: -0.6 });
    expect(() => parseGlobal({ data: {} })).toThrow('INVALID_RESPONSE');
    expect(() => parseGlobal(null)).toThrow('INVALID_RESPONSE');
  });

  it('parseMarkets maps the *_in_currency changes, nulls for gaps, drops items without id, downsamples the sparkline', () => {
    const spark = Array.from({ length: 168 }, (_, i) => i + 1);
    const [c, ...rest] = parseMarkets([
      {
        id: 'bitcoin', symbol: 'btc', name: 'Bitcoin', current_price: 60000, market_cap: 1.2e12, market_cap_rank: 1, fully_diluted_valuation: null, total_volume: 8e10,
        circulating_supply: 19.9e6, total_supply: 21e6, max_supply: 21e6, ath: 73000, price_change_percentage_24h_in_currency: -1, price_change_percentage_7d_in_currency: -3,
        price_change_percentage_30d_in_currency: -8, price_change_percentage_1y_in_currency: 40, sparkline_in_7d: { price: spark },
      },
      { symbol: 'x', name: 'No id' },
      { id: 'weird', symbol: 'wd', name: 'Weird', market_cap_rank: 0, current_price: 'n/a' },
    ]);
    expect(rest.map((r) => r.id)).toEqual(['weird']);
    expect(c).toMatchObject({ id: 'bitcoin', symbol: 'btc', rank: 1, fdvUsd: null, maxSupply: 21e6, change24hPct: -1, change7dPct: -3, change30dPct: -8, change1yPct: 40 });
    expect(c.sparkline7d).toHaveLength(84);
    expect(c.sparkline7d[0]).toBe(1);
    expect(c.sparkline7d[83]).toBe(168);
    expect(rest[0]).toMatchObject({ rank: null, priceUsd: null, sparkline7d: [] });
    expect(() => parseMarkets({})).toThrow('INVALID_RESPONSE');
  });

  it('downsample keeps short series untouched', () => {
    expect(downsample([1, 2, 3], 84)).toEqual([1, 2, 3]);
  });

  it('parseCategories / parseTrending', () => {
    expect(parseCategories([{ id: 'meme-token', market_cap: 5e10, market_cap_change_24h: 1.5 }, { name: 'x' }])).toEqual([{ id: 'meme-token', marketCapUsd: 5e10, marketCapChange24hPct: 1.5 }]);
    expect(parseTrending({ coins: [{ item: { id: 'pepe', name: 'Pepe', symbol: 'PEPE', market_cap_rank: 25 } }, { item: {} }] })).toEqual([{ id: 'pepe', name: 'Pepe', symbol: 'PEPE', rank: 25 }]);
    expect(() => parseTrending({})).toThrow('INVALID_RESPONSE');
  });
});
