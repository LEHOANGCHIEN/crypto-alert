import { MinIntervalQueue } from './min-interval-queue';

/** A clock that only moves when the queue sleeps or a task takes time. */
const fakeClock = () => {
  let t = 0;
  return { now: () => t, sleep: async (ms: number) => void (t += ms), advance: (ms: number) => void (t += ms) };
};

describe('MinIntervalQueue', () => {
  it('starts at most one task per interval and never two at once', async () => {
    const c = fakeClock();
    const q = new MinIntervalQueue(4500, c.now, c.sleep);
    const starts: number[] = [];
    let running = 0;
    const task = async () => {
      starts.push(c.now());
      expect(++running).toBe(1);
      await Promise.resolve();
      c.advance(1000);
      running -= 1;
    };
    await Promise.all([q.run(task), q.run(task), q.run(task)]);
    expect(starts).toEqual([0, 4500, 9000]);
  });

  it('does not wait when the interval is already over', async () => {
    const c = fakeClock();
    const q = new MinIntervalQueue(1000, c.now, c.sleep);
    await q.run(async () => undefined);
    c.advance(5000);
    await q.run(async () => expect(c.now()).toBe(5000));
  });

  it('a failed task rejects its own caller only', async () => {
    const q = new MinIntervalQueue(0);
    const bad = q.run(async () => {
      throw new Error('boom');
    });
    const good = q.run(async () => 'ok');
    await expect(bad).rejects.toThrow('boom');
    await expect(good).resolves.toBe('ok');
  });
  it('waiting high tasks start before waiting normal tasks; the running one is never interrupted (7f §7)', async () => {
    const c = fakeClock();
    const q = new MinIntervalQueue(4500, c.now, c.sleep);
    const order: string[] = [];
    let running = 0;
    const task = (name: string) => async () => {
      order.push(`${name}@${c.now()}`);
      expect(++running).toBe(1);
      await Promise.resolve();
      c.advance(1000);
      running -= 1;
    };
    const a = q.run(task('A'));
    await Promise.resolve(); // A starts (alone in the queue)
    const b = q.run(task('B'));
    const h = q.run(task('H'), 'high');
    const b2 = q.run(task('B2'));
    const h2 = q.run(task('H2'), 'high');
    await Promise.all([a, b, h, b2, h2]);
    expect(order).toEqual(['A@0', 'H@4500', 'H2@9000', 'B@13500', 'B2@18000']);
  });

  it('tasks queued together: high first, then normal in arrival order', async () => {
    const q = new MinIntervalQueue(0);
    const order: string[] = [];
    await Promise.all([q.run(async () => void order.push('N1')), q.run(async () => void order.push('H'), 'high'), q.run(async () => void order.push('N2'))]);
    expect(order).toEqual(['H', 'N1', 'N2']);
  });

  it('a high task that arrives while a normal one runs is the next to start', async () => {
    const c = fakeClock();
    const q = new MinIntervalQueue(0, c.now, c.sleep);
    const order: string[] = [];
    let release!: () => void;
    const first = q.run(() => new Promise<void>((r) => (release = () => (order.push('A'), r()))));
    const later = q.run(async () => void order.push('B'));
    await Promise.resolve();
    await Promise.resolve();
    const urgent = q.run(async () => void order.push('H'), 'high');
    release();
    await Promise.all([first, later, urgent]);
    expect(order).toEqual(['A', 'H', 'B']);
  });
});
