const realSleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Runs tasks one after the other, starting at most one per `minIntervalMs` (the free-tier requests-per-minute limit). */
export class MinIntervalQueue {
  private tail: Promise<unknown> = Promise.resolve();
  private lastStart = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly minIntervalMs: number,
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number) => Promise<void> = realSleep,
  ) {}

  run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(async () => {
      const wait = this.lastStart + this.minIntervalMs - this.now();
      if (wait > 0) await this.sleep(wait);
      this.lastStart = this.now();
      return task();
    });
    this.tail = result.catch(() => undefined); // a failed task never blocks the next one
    return result;
  }
}
