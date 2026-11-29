import { CallBudgetService, BUDGET_EXHAUSTED } from './call-budget.service';
import type { CallCounterStore } from './call-counter.store';
import { SourceStatusRegistry } from './source-status.registry';
import { SourceError } from './source.types';

/** In-memory counter with the same semantics as the SQL upsert. */
class FakeStore implements CallCounterStore {
  readonly counts = new Map<string, number>();
  async tryIncrement(source: string, day: string, budget: number) {
    const k = `${source}|${day}`;
    const n = this.counts.get(k) ?? 0;
    if (budget <= 0 || n >= budget) return false;
    this.counts.set(k, n + 1);
    return true;
  }
  async get(source: string, day: string) {
    return this.counts.get(`${source}|${day}`) ?? 0;
  }
  async clear() {
    this.counts.clear();
  }
}

function setup(budget: number, start = '2026-11-29T10:00:00Z') {
  let now = new Date(start);
  const config = { get: (k: string) => ({ CATALOG_PROVIDER: 'mock', DERIVATIVES_PROVIDER: 'mock', SENTIMENT_PROVIDER: 'mock', COINGECKO_DAILY_CALL_BUDGET: budget })[k] } as never;
  const store = new FakeStore();
  const registry = new SourceStatusRegistry(config);
  const svc = new CallBudgetService(config, store, registry, () => now);
  return { svc, store, registry, setNow: (iso: string) => (now = new Date(iso)) };
}

describe('CallBudgetService (daily CoinGecko budget guard)', () => {
  it('lets exactly `budget` calls through per UTC day, then refuses and flags the catalog', async () => {
    const { svc, registry } = setup(3);
    const call = jest.fn(async () => 'data');
    for (let i = 0; i < 3; i++) expect(await svc.run(call)).toBe('data');
    await expect(svc.run(call)).rejects.toMatchObject({ code: BUDGET_EXHAUSTED });
    await expect(svc.run(call)).rejects.toBeInstanceOf(SourceError);
    expect(call).toHaveBeenCalledTimes(3); // the refused calls never reached the source
    expect(await svc.callsToday()).toBe(3);
    expect(registry.get('catalog').status).toBe('budget_exhausted');
  });

  it('counts per UTC day: a new day has a fresh budget', async () => {
    const { svc, setNow } = setup(1);
    await svc.consume();
    await expect(svc.consume()).rejects.toBeDefined();
    setNow('2026-11-29T23:59:59Z');
    await expect(svc.consume()).rejects.toBeDefined(); // still the same UTC day
    setNow('2026-11-30T00:00:01Z');
    await expect(svc.consume()).resolves.toBeUndefined();
    expect(await svc.callsToday()).toBe(1);
  });

  it('a budget of 0 refuses every call', async () => {
    const { svc } = setup(0);
    await expect(svc.consume()).rejects.toMatchObject({ code: BUDGET_EXHAUSTED });
  });

  it('a call that fails still used its slot (the quota is spent by the request)', async () => {
    const { svc } = setup(2);
    await expect(svc.run(async () => Promise.reject(new SourceError('HTTP_429')))).rejects.toMatchObject({ code: 'HTTP_429' });
    expect(await svc.callsToday()).toBe(1);
  });

  it('reset clears the counters (POST /test/reset)', async () => {
    const { svc } = setup(1);
    await svc.consume();
    await svc.reset();
    expect(await svc.callsToday()).toBe(0);
  });

  it('a restart on a day whose budget is already used up keeps the catalog `budget_exhausted`', async () => {
    const { svc, store, registry } = setup(2);
    const day = new Date().toISOString().slice(0, 10);
    store.counts.set(`coingecko|${day}`, 2);
    store.counts.set(`coingecko|2026-11-29`, 2);
    await svc.onModuleInit();
    registry.success('catalog', new Date()); // CatalogService.onModuleInit with a cached snapshot
    expect(registry.get('catalog').status).toBe('budget_exhausted');
  });
});
