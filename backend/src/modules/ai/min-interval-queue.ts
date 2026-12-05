const realSleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export type QueuePriority = 'high' | 'normal';
type Item = { task: () => Promise<unknown>; resolve: (v: unknown) => void; reject: (e: unknown) => void };

/**
 * Runs tasks one after the other, starting at most one per `minIntervalMs` (the free-tier requests-per-minute limit).
 * Two lanes (reviews/phase-7f-assistant.decision.md §7): a waiting `high` task (assistant, screener-nl) always starts before a waiting
 * `normal` one (jobs); a running task is never interrupted and there are never two at once.
 */
export class MinIntervalQueue {
  private readonly lanes: Record<QueuePriority, Item[]> = { high: [], normal: [] };
  private pumping = false;
  private lastStart = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly minIntervalMs: number,
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number) => Promise<void> = realSleep,
  ) {}

  run<T>(task: () => Promise<T>, priority: QueuePriority = 'normal'): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.lanes[priority].push({ task, resolve: resolve as (v: unknown) => void, reject });
      if (this.pumping) return;
      this.pumping = true;
      void Promise.resolve().then(() => this.pump()); // like before: a task never starts inside `run`
    });
  }

  private async pump(): Promise<void> {
    try {
      for (;;) {
        if (this.lanes.high.length === 0 && this.lanes.normal.length === 0) return;
        const wait = this.lastStart + this.minIntervalMs - this.now();
        if (wait > 0) await this.sleep(wait);
        // Chosen after the wait: a high task that arrived meanwhile goes first.
        const item = this.lanes.high.shift() ?? this.lanes.normal.shift();
        if (!item) return;
        this.lastStart = this.now();
        try {
          item.resolve(await item.task()); // a failed task never blocks the next one
        } catch (e) {
          item.reject(e);
        }
      }
    } finally {
      this.pumping = false;
    }
  }
}
