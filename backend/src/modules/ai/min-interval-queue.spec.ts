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
});
