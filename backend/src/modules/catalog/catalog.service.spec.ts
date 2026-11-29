import { CatalogService } from './catalog.service';

const HOUR = 3_600_000;

/** Minimal fakes: only what getGlobal() touches. */
function service(latest: Record<string, unknown>, ref?: Record<string, unknown>) {
  const prisma = {
    marketSnapshot: {
      findFirst: jest.fn().mockResolvedValue(latest),
      findMany: jest.fn().mockResolvedValue(ref ? [ref] : []),
    },
  };
  const svc = new CatalogService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never);
  return svc as unknown as { getGlobal(): ReturnType<CatalogService['getGlobal']>; stablecoin: unknown };
}

const snapshot = (over: Record<string, unknown> = {}) => ({
  takenAt: new Date('2026-11-30T10:00:00Z'),
  totalMarketCapUsd: 2_000_000_000_000,
  totalVolumeUsd: 100_000_000_000,
  btcDominance: 58,
  ethDominance: 11,
  stablecoinMarketCapUsd: null,
  marketCapChange24hPct: 0.5,
  ...over,
});

describe('CatalogService.getGlobal stablecoin cap', () => {
  it('uses the in-memory stablecoin cap when the first snapshot was written before catalog-categories ran', async () => {
    const svc = service(snapshot());
    svc.stablecoin = { capUsd: 160_000_000_000, change24hPct: 0.1 };
    const g = await svc.getGlobal();
    expect(g.stablecoinMarketCapUsd).toBe(160_000_000_000);
    expect(g.stablecoinChange24hPct).toBe(0.1);
  });

  it('falls back to the latest snapshot value when memory is empty (after a redeploy)', async () => {
    const svc = service(snapshot({ stablecoinMarketCapUsd: 150_000_000_000 }), snapshot({ takenAt: new Date(Date.parse('2026-11-30T10:00:00Z') - 24 * HOUR), stablecoinMarketCapUsd: 100_000_000_000 }));
    const g = await svc.getGlobal();
    expect(g.stablecoinMarketCapUsd).toBe(150_000_000_000);
    expect(g.stablecoinChange24hPct).toBeCloseTo(50, 6);
  });

  it('is null when neither memory nor snapshot has a value', async () => {
    const g = await service(snapshot()).getGlobal();
    expect(g.stablecoinMarketCapUsd).toBeNull();
    expect(g.stablecoinChange24hPct).toBeNull();
  });
});
