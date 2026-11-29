import { DerivativesService } from './derivatives.service';

type Row = { long: number; short: number };

/** Fake DB: `$executeRaw` returns a deferred write; `$transaction` applies all of them or none (like Postgres). */
function setup(failFirst: boolean) {
  const db = new Map<string, Row>();
  let fail = failFirst;
  const prisma = {
    $executeRaw: (sql: { values: unknown[] }) => () => {
      const [symbol, hour, long, short] = sql.values as [string, Date, number, number];
      const k = `${symbol}|${hour.getTime()}`;
      const cur = db.get(k) ?? { long: 0, short: 0 };
      db.set(k, { long: cur.long + long, short: cur.short + short });
    },
    $transaction: async (writes: (() => void)[]) => {
      if (fail) {
        fail = false;
        throw new Error('db down');
      }
      for (const w of writes) w();
    },
  };
  const svc = new DerivativesService(prisma as never, {} as never, {} as never, {} as never, {} as never);
  const at = Date.parse('2026-11-29T10:30:00Z');
  const feed = (): void => {
    const on = (svc as unknown as { onLiquidation: (o: object) => void }).onLiquidation.bind(svc);
    on({ symbol: 'BTCUSDT', side: 'SELL', usd: 100, at });
    on({ symbol: 'BTCUSDT', side: 'BUY', usd: 40, at });
    on({ symbol: 'ETHUSDT', side: 'SELL', usd: 7, at });
  };
  return { svc, db, feed };
}

describe('DerivativesService.flush (liquidation buckets)', () => {
  it('a failing write followed by a successful flush gives the same totals as one successful flush', async () => {
    const ok = setup(false);
    ok.feed();
    await ok.svc.flush();

    const bad = setup(true);
    bad.feed();
    await expect(bad.svc.flush()).rejects.toThrow('db down');
    expect(bad.db.size).toBe(0); // nothing committed by the failed attempt
    await bad.svc.flush();

    expect([...bad.db.entries()]).toEqual([...ok.db.entries()]);
    expect(bad.db.get(`BTCUSDT|${Date.parse('2026-11-29T10:00:00Z')}`)).toEqual({ long: 100, short: 40 });
  });
});
