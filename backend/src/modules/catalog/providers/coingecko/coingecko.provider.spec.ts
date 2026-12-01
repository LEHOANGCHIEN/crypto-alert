import { CallBudgetService } from '../../../sources/call-budget.service';
import { CoinGeckoProvider } from './coingecko.provider';

const budget = (): CallBudgetService => ({ consume: jest.fn(async () => undefined) }) as unknown as CallBudgetService;
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;

describe('CoinGeckoProvider', () => {
  afterEach(() => jest.restoreAllMocks());

  it('without an API key no call is made and the budget is not touched (UNCONFIGURED)', async () => {
    const b = budget();
    const fetchSpy = jest.spyOn(global, 'fetch');
    const p = new CoinGeckoProvider('https://x.test/api/v3', '', b);
    await expect(p.getGlobal()).rejects.toMatchObject({ code: 'UNCONFIGURED' });
    await expect(p.getTrending()).rejects.toMatchObject({ code: 'UNCONFIGURED' });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(b.consume).not.toHaveBeenCalled();
  });

  it('every call passes the budget guard first, sends the demo key header and the documented query', async () => {
    const order: string[] = [];
    const b = { consume: jest.fn(async () => void order.push('budget')) } as unknown as CallBudgetService;
    const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async () => {
      order.push('fetch');
      return ok([]);
    });
    const p = new CoinGeckoProvider('https://x.test/api/v3/', 'secret-key', b);
    await p.getMarkets(2);
    await p.getCategoryMembers('meme-token');
    await p.getCategoriesSummary();
    expect(order).toEqual(['budget', 'fetch', 'budget', 'fetch', 'budget', 'fetch']);
    const [url, init] = fetchSpy.mock.calls[0] as [URL, RequestInit];
    expect(url.pathname).toBe('/api/v3/coins/markets');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ vs_currency: 'usd', order: 'market_cap_desc', per_page: '250', page: '2', sparkline: 'true', price_change_percentage: '24h,7d,30d,1y' });
    expect((init.headers as Record<string, string>)['x-cg-demo-api-key']).toBe('secret-key');
    expect(new URL((fetchSpy.mock.calls[1] as [URL])[0]).searchParams.get('category')).toBe('meme-token');
  });

  it('the coin profile request asks for localised descriptions (still one call per coin; Phase 7c2 O1)', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(ok({ id: 'bitcoin', description: { en: 'English', vi: 'Tiếng Việt' } }));
    const p = new CoinGeckoProvider('https://x.test/api/v3', 'k', budget());
    await expect(p.getCoinProfile('bitcoin')).resolves.toMatchObject({ description: 'English', descriptionVi: 'Tiếng Việt' });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url] = fetchSpy.mock.calls[0] as [URL];
    expect(url.pathname).toBe('/api/v3/coins/bitcoin');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ localization: 'true', tickers: 'false', market_data: 'false' });
  });

  it('a refused budget means no HTTP call', async () => {
    const b = { consume: jest.fn(async () => Promise.reject(Object.assign(new Error('BUDGET_EXHAUSTED'), { code: 'BUDGET_EXHAUSTED' }))) } as unknown as CallBudgetService;
    const fetchSpy = jest.spyOn(global, 'fetch');
    await expect(new CoinGeckoProvider('https://x.test', 'k', b).getGlobal()).rejects.toMatchObject({ code: 'BUDGET_EXHAUSTED' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('HTTP errors, timeouts and bad JSON become source error codes', async () => {
    const p = new CoinGeckoProvider('https://x.test', 'k', budget());
    jest.spyOn(global, 'fetch').mockResolvedValueOnce({ ok: false, status: 429 } as Response);
    await expect(p.getGlobal()).rejects.toMatchObject({ code: 'HTTP_429' });
    jest.spyOn(global, 'fetch').mockRejectedValueOnce(Object.assign(new Error('t'), { name: 'TimeoutError' }));
    await expect(p.getGlobal()).rejects.toMatchObject({ code: 'TIMEOUT' });
    jest.spyOn(global, 'fetch').mockRejectedValueOnce(new Error('ECONNRESET'));
    await expect(p.getGlobal()).rejects.toMatchObject({ code: 'NETWORK' });
    jest.spyOn(global, 'fetch').mockResolvedValueOnce({ ok: true, status: 200, json: async () => Promise.reject(new Error('x')) } as unknown as Response);
    await expect(p.getGlobal()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });
});
