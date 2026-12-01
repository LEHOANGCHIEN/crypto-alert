import { downsample, htmlToPlainText, MAX_DESCRIPTION_CHARS, parseCategories, parseCoinProfile, parseGlobal, parseMarketCapChart, parseMarkets, parseTrending } from './coingecko.parsers';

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

describe('project info parsers (Phase 7c)', () => {
  it('htmlToPlainText removes tags and script bodies, decodes entities, keeps paragraphs, caps at 3000 characters', () => {
    expect(htmlToPlainText('A <a href="https://x.test">link</a> &amp; <b>bold</b><script>alert(1)</script>.<br/>Next&nbsp;line&lt;3&gt;')).toBe('A link & bold.\nNext line<3>');
    expect(htmlToPlainText('One.\r\n\r\n\r\n\r\nTwo.')).toBe('One.\n\nTwo.');
    const long = htmlToPlainText('x'.repeat(5000));
    expect(long.length).toBeLessThanOrEqual(MAX_DESCRIPTION_CHARS);
    expect(long.endsWith('…')).toBe(true);
  });

  it('parseCoinProfile keeps http(s) links only and the first non-empty value; a gap becomes null', () => {
    const p = parseCoinProfile({
      id: 'x',
      description: { en: '<p>Hello</p>' },
      hashing_algorithm: 'SHA-256',
      genesis_date: '2009-01-03',
      links: { homepage: ['', 'https://x.test'], blockchain_site: ['javascript:alert(1)'], repos_url: { github: [] }, whitepaper: 'ftp://x.test/w.pdf' },
    });
    expect(p).toEqual({ description: 'Hello', descriptionVi: null, homepageUrl: 'https://x.test', sourceCodeUrl: null, explorerUrl: null, whitepaperUrl: null, hashingAlgorithm: 'SHA-256', genesisDate: '2009-01-03' });
    expect(parseCoinProfile({ id: 'y', description: { en: '' }, genesis_date: 'soon' })).toMatchObject({ description: null, genesisDate: null, homepageUrl: null });
    expect(() => parseCoinProfile({})).toThrow('INVALID_RESPONSE');
  });

  it('parseCoinProfile reads description.vi with the same plain-text rules; empty or missing → null (Phase 7c2)', () => {
    const vi = parseCoinProfile({ id: 'x', description: { en: 'English', vi: '<p>Xin &amp; chào <script>alert(1)</script><a href="https://x.test">bạn</a></p>' } });
    expect(vi.description).toBe('English');
    expect(vi.descriptionVi).toBe('Xin & chào bạn');
    expect(parseCoinProfile({ id: 'x', description: { en: 'English', vi: '' } }).descriptionVi).toBeNull();
    expect(parseCoinProfile({ id: 'x', description: { en: 'English', vi: '  <br> ' } }).descriptionVi).toBeNull();
    expect(parseCoinProfile({ id: 'x', description: { en: 'English' } }).descriptionVi).toBeNull();
    expect(parseCoinProfile({ id: 'x', description: { vi: 'Chỉ tiếng Việt' } })).toMatchObject({ description: null, descriptionVi: 'Chỉ tiếng Việt' });
    const long = parseCoinProfile({ id: 'x', description: { vi: 'á'.repeat(5000) } }).descriptionVi!;
    expect(long.length).toBeLessThanOrEqual(MAX_DESCRIPTION_CHARS);
    expect(long.endsWith('…')).toBe(true);
  });

  it('parseMarketCapChart reads [ms, usd] rows and drops bad ones', () => {
    expect(parseMarketCapChart({ market_caps: [[1, 100], [2, null], ['x', 3], [3, 0], [4, 5]] })).toEqual([{ t: 1, marketCapUsd: 100 }, { t: 4, marketCapUsd: 5 }]);
    expect(() => parseMarketCapChart({})).toThrow('INVALID_RESPONSE');
  });
});
