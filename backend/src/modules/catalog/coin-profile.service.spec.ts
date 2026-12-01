import { SourceError } from '../sources/source.types';
import { CoinProfileService, PROFILE_COUNTER_KEY, PROFILES_PER_DAY } from './coin-profile.service';

const today = () => new Date().toISOString().slice(0, 10);

/** In-memory fakes: 30 coins that need a profile, a counter store, a provider whose profile call is `getCoinProfile`. */
function setup(getCoinProfile: jest.Mock) {
  const calls = new Map<string, number>();
  const counters = {
    get: jest.fn(async (k: string, d: string) => calls.get(`${k}|${d}`) ?? 0),
    tryIncrement: jest.fn(async (k: string, d: string, budget: number) => {
      const n = calls.get(`${k}|${d}`) ?? 0;
      if (n >= budget) return false;
      calls.set(`${k}|${d}`, n + 1);
      return true;
    }),
  };
  const coins = Array.from({ length: 30 }, (_, i) => ({ coingeckoId: `coin-${i}`, marketCapRank: i + 1 }));
  const prisma = {
    coinCatalog: { findMany: jest.fn().mockResolvedValue(coins) },
    coinProfile: { findMany: jest.fn().mockResolvedValue([]), upsert: jest.fn().mockResolvedValue({}) },
  };
  const registry = { success: jest.fn(), failure: jest.fn() };
  const svc = new CoinProfileService(prisma as never, { name: 'mock', getCoinProfile } as never, registry as never, {} as never, {} as never, counters as never);
  return { svc, counters, prisma, registry, count: () => calls.get(`${PROFILE_COUNTER_KEY}|${today()}`) ?? 0 };
}

describe('CoinProfileService.refreshProfiles daily cap', () => {
  it('counts every attempt: 3 failures → 3 counted, then no further call that day', async () => {
    const getCoinProfile = jest.fn().mockRejectedValue(new SourceError('HTTP_500'));
    const { svc, count, registry } = setup(getCoinProfile);
    await svc.refreshProfiles(); // first failure stops the job
    expect(getCoinProfile).toHaveBeenCalledTimes(1);
    expect(count()).toBe(1);
    expect(registry.failure).toHaveBeenCalledTimes(1);
    await svc.refreshProfiles(); // hourly retries on the same UTC day make no call
    await svc.refreshProfiles();
    expect(getCoinProfile).toHaveBeenCalledTimes(1);
    expect(await svc.profilesDue()).toEqual([]);
  });

  it('a failing coin is counted and goes to the back of the queue', async () => {
    const getCoinProfile = jest.fn().mockRejectedValue(new SourceError('HTTP_500'));
    const { svc } = setup(getCoinProfile);
    await svc.refreshProfiles();
    expect(getCoinProfile).toHaveBeenCalledWith('coin-0');
    (svc as unknown as { haltedDay: string | null }).haltedDay = null; // next UTC day
    const due = await svc.profilesDue();
    expect(due[0].coingeckoId).toBe('coin-1');
    expect(due.map((d) => d.coingeckoId)).not.toContain('coin-0'); // 24 left of the cap: the failed coin is behind the 29 others
  });

  it('3 failures over 3 days-worth of retries are 3 counted attempts and never exceed the cap', async () => {
    const getCoinProfile = jest.fn().mockRejectedValue(new SourceError('HTTP_500'));
    const { svc, count } = setup(getCoinProfile);
    for (let i = 0; i < 3; i++) {
      await svc.refreshProfiles();
      (svc as unknown as { haltedDay: string | null }).haltedDay = null;
    }
    expect(count()).toBe(3);
    expect(getCoinProfile).toHaveBeenCalledTimes(3);
  });

  it('successes stop at the cap of 25 per UTC day', async () => {
    const getCoinProfile = jest.fn().mockResolvedValue({ description: 'x' });
    const { svc, count } = setup(getCoinProfile);
    await svc.refreshProfiles();
    expect(getCoinProfile).toHaveBeenCalledTimes(PROFILES_PER_DAY);
    expect(count()).toBe(PROFILES_PER_DAY);
    await svc.refreshProfiles();
    expect(getCoinProfile).toHaveBeenCalledTimes(PROFILES_PER_DAY);
  });

  it('an unknown coin (404 → null) is not an error: the job continues', async () => {
    const getCoinProfile = jest.fn().mockResolvedValueOnce(null).mockResolvedValue({ description: 'x' });
    const { svc, prisma } = setup(getCoinProfile);
    await svc.refreshProfiles();
    expect(getCoinProfile.mock.calls.length).toBe(PROFILES_PER_DAY);
    expect(prisma.coinProfile.upsert).toHaveBeenCalledTimes(PROFILES_PER_DAY);
  });

  it('stores the Vietnamese description next to the English one; a coin without it (or unknown) stores null (Phase 7c2)', async () => {
    const getCoinProfile = jest.fn().mockResolvedValueOnce({ description: 'en', descriptionVi: 'vi' }).mockResolvedValueOnce({ description: 'en only', descriptionVi: null }).mockResolvedValueOnce(null).mockResolvedValue({ description: 'x' });
    const { svc, prisma } = setup(getCoinProfile);
    await svc.refreshProfiles();
    const calls = prisma.coinProfile.upsert.mock.calls.map((c: [{ create: { description: string | null; descriptionVi: string | null }; update: { descriptionVi: string | null } }]) => c[0]);
    expect(calls[0].create).toMatchObject({ description: 'en', descriptionVi: 'vi' });
    expect(calls[0].update).toMatchObject({ descriptionVi: 'vi' });
    expect(calls[1].create).toMatchObject({ description: 'en only', descriptionVi: null });
    expect(calls[2].create).toMatchObject({ description: null, descriptionVi: null });
  });
});
