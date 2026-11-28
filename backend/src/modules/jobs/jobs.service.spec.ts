import { SchedulerRegistry } from '@nestjs/schedule';
import { JobsService } from './jobs.service';
import type { Job } from './job';

const config = (enabled: boolean) => ({ get: () => enabled }) as never;

function job(name: string, run: () => Promise<void>, stale = true, intervalMs = 1_000_000): Job {
  return { name, intervalMs, source: null, isStale: async () => stale, run };
}

describe('JobsService', () => {
  afterEach(() => jest.useRealTimers());

  it('JOBS_ENABLED=false: nothing is scheduled or run at boot, runNow still works', async () => {
    jest.useFakeTimers();
    const scheduler = new SchedulerRegistry();
    const svc = new JobsService(config(false), scheduler);
    const run = jest.fn(async () => undefined);
    svc.register(job('a', run));
    svc.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(10_000_000);
    expect(run).not.toHaveBeenCalled();
    expect(scheduler.getIntervals()).toEqual([]);
    await svc.runNow('a');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('never runs a job twice at once: a second call waits for the running one', async () => {
    const svc = new JobsService(config(false), new SchedulerRegistry());
    let release!: () => void;
    const run = jest.fn(() => new Promise<void>((r) => (release = r)));
    svc.register(job('a', run));
    const p1 = svc.runNow('a');
    const p2 = svc.runNow('a');
    expect(p1).toBe(p2);
    release();
    await p1;
    expect(run).toHaveBeenCalledTimes(1);
    const p3 = svc.runNow('a'); // runs again after the first finished
    release();
    await p3;
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('a throwing job is logged, never rethrown', async () => {
    const svc = new JobsService(config(false), new SchedulerRegistry());
    svc.register(job('a', async () => Promise.reject(new Error('boom'))));
    await expect(svc.runNow('a')).resolves.toBeUndefined();
  });

  it('unknown job → NOT_FOUND', () => {
    const svc = new JobsService(config(false), new SchedulerRegistry());
    expect(() => svc.runNow('nope')).toThrow(expect.objectContaining({ code: 'NOT_FOUND' }));
  });

  it('enabled: schedules every job and, at boot, runs only the stale ones (catch-up rule)', async () => {
    jest.useFakeTimers();
    const scheduler = new SchedulerRegistry();
    const svc = new JobsService(config(true), scheduler);
    const stale = jest.fn(async () => undefined);
    const fresh = jest.fn(async () => undefined);
    svc.register(job('stale', stale, true, 60_000));
    svc.register(job('fresh', fresh, false, 60_000));
    svc.onApplicationBootstrap();
    expect(scheduler.getIntervals().sort()).toEqual(['job:fresh', 'job:stale']);
    await jest.advanceTimersByTimeAsync(5_000);
    expect(stale).toHaveBeenCalledTimes(1);
    expect(fresh).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(60_000); // the interval fires for both
    expect(stale).toHaveBeenCalledTimes(2);
    expect(fresh).toHaveBeenCalledTimes(1);
    svc.onApplicationShutdown();
    expect(scheduler.getIntervals()).toEqual([]);
  });

  it('rejects a duplicate job name', () => {
    const svc = new JobsService(config(false), new SchedulerRegistry());
    svc.register(job('a', async () => undefined));
    expect(() => svc.register(job('a', async () => undefined))).toThrow(/duplicate/);
  });
});
