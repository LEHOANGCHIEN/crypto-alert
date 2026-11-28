import { SourceStatusRegistry } from './source-status.registry';
import { SourceError } from './source.types';

const config = (env: Record<string, unknown>) => ({ get: (k: string) => env[k] }) as never;
const mockEnv = { CATALOG_PROVIDER: 'mock', DERIVATIVES_PROVIDER: 'mock', SENTIMENT_PROVIDER: 'mock', COINGECKO_API_KEY: '' };

describe('SourceStatusRegistry', () => {
  it('mock sources start ok', () => {
    const r = new SourceStatusRegistry(config(mockEnv));
    expect(r.get('catalog')).toEqual({ provider: 'mock', status: 'ok', lastSuccessAt: null, lastErrorCode: null });
  });

  it('a real CoinGecko source without a key is `unconfigured`; the others wait for their first job', () => {
    const r = new SourceStatusRegistry(config({ ...mockEnv, CATALOG_PROVIDER: 'coingecko', DERIVATIVES_PROVIDER: 'binance-futures' }));
    expect(r.get('catalog').status).toBe('unconfigured');
    expect(r.get('derivatives').status).toBe('unavailable');
    expect(r.get('sentiment').status).toBe('ok');
  });

  it('with a key the real catalog starts unavailable (no data yet), not unconfigured', () => {
    const r = new SourceStatusRegistry(config({ ...mockEnv, CATALOG_PROVIDER: 'coingecko', COINGECKO_API_KEY: 'x' }));
    expect(r.get('catalog').status).toBe('unavailable');
  });

  it('failure keeps the error code: stale with a cache, unavailable without; success clears it', () => {
    const r = new SourceStatusRegistry(config(mockEnv));
    r.failure('derivatives', new SourceError('HTTP_451'), true);
    expect(r.get('derivatives')).toMatchObject({ status: 'stale', lastErrorCode: 'HTTP_451' });
    r.failure('derivatives', new Error('HTTP_429'), false);
    expect(r.get('derivatives')).toMatchObject({ status: 'unavailable', lastErrorCode: 'HTTP_429' });
    r.failure('derivatives', Object.assign(new Error('x'), { name: 'TimeoutError' }), false);
    expect(r.get('derivatives').lastErrorCode).toBe('TIMEOUT');
    r.success('derivatives', new Date('2026-11-29T00:00:00Z'));
    expect(r.get('derivatives')).toEqual({ provider: 'mock', status: 'ok', lastSuccessAt: '2026-11-29T00:00:00.000Z', lastErrorCode: null });
  });

  it('budget exhausted and reset', () => {
    const r = new SourceStatusRegistry(config(mockEnv));
    r.budgetExhausted('catalog');
    expect(r.get('catalog').status).toBe('budget_exhausted');
    r.reset('catalog');
    expect(r.get('catalog').status).toBe('ok');
  });

  it('get returns a copy', () => {
    const r = new SourceStatusRegistry(config(mockEnv));
    r.get('catalog').status = 'unavailable';
    expect(r.get('catalog').status).toBe('ok');
  });
});
