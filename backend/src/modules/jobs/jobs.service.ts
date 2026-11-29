import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { AppError } from '../../common/app-error';
import type { Env } from '../../config/env';
import type { Job } from './job';

const BOOT_DELAY_MS = 2_000;

/**
 * Runs the registered jobs. With `JOBS_ENABLED=false` (e2e, CI) nothing is scheduled and nothing runs at boot;
 * tests run one job on demand through `runNow`. A job never runs twice at once.
 */
@Injectable()
export class JobsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Jobs');
  private readonly jobs = new Map<string, Job>();
  private readonly running = new Map<string, Promise<void>>();
  private bootTimer: NodeJS.Timeout | null = null;
  private stopped = false;

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly scheduler: SchedulerRegistry,
  ) {}

  get enabled(): boolean {
    return this.config.get('JOBS_ENABLED', { infer: true });
  }

  /** Called by each job class in its constructor. */
  register(job: Job): void {
    if (this.jobs.has(job.name)) throw new Error(`duplicate job ${job.name}`);
    this.jobs.set(job.name, job);
  }

  list(): Job[] {
    return [...this.jobs.values()];
  }

  get(name: string): Job {
    const job = this.jobs.get(name);
    if (!job) throw new AppError('NOT_FOUND');
    return job;
  }

  /** Runs one job now and waits for it; if it is already running, waits for that run instead of starting another. */
  runNow(name: string): Promise<void> {
    const job = this.get(name);
    const current = this.running.get(name);
    if (current) return current;
    const p = (async () => {
      try {
        await job.run();
      } catch (e) {
        this.logger.warn(`job ${name} failed: ${(e as Error).message}`);
      } finally {
        this.running.delete(name);
      }
    })();
    this.running.set(name, p);
    return p;
  }

  onApplicationBootstrap(): void {
    if (!this.enabled) {
      this.logger.log('jobs disabled (JOBS_ENABLED=false)');
      return;
    }
    for (const job of this.jobs.values()) {
      const timer = setInterval(() => void this.runNow(job.name), job.intervalMs);
      timer.unref();
      this.scheduler.addInterval(`job:${job.name}`, timer);
    }
    // Catch-up: a job runs at boot only if its data is older than its interval (a redeploy must not re-spend the quota).
    this.bootTimer = setTimeout(() => void this.catchUp(), BOOT_DELAY_MS);
    this.bootTimer.unref();
    this.logger.log(`scheduled ${this.jobs.size} jobs`);
  }

  private async catchUp(): Promise<void> {
    for (const job of this.jobs.values()) {
      if (this.stopped) return;
      try {
        if (await job.isStale()) await this.runNow(job.name);
      } catch (e) {
        this.logger.warn(`boot check of ${job.name} failed: ${(e as Error).message}`);
      }
    }
  }

  onApplicationShutdown(): void {
    this.stopped = true;
    if (this.bootTimer) clearTimeout(this.bootTimer);
    for (const name of this.jobs.keys()) {
      try {
        this.scheduler.deleteInterval(`job:${name}`);
      } catch {
        /* not scheduled */
      }
    }
  }
}
