import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { z } from 'zod';
import type { Env } from '../../config/env';
import { PrismaCallCounterStore } from '../sources/call-counter.store';
import { errorCode, SourceError } from '../sources/source.types';
import { TestResetRegistry } from '../sources/test-reset.registry';
import { assertEmbeddings, INVALID_RESPONSE } from './llm-json';
import { LLM_PROVIDER, type ChatAnswer, type ChatRequest, type EmbedKind, type GenerateRequest, type GenerateTask, type LlmProvider } from './llm-provider.interface';
import { MinIntervalQueue, type QueuePriority } from './min-interval-queue';
import { MockLlmProvider } from './mock-llm.provider';

/** Rows of `source_call_counters`: `llm:embed` and `llm:search` count embedded texts, the others count requests (docs/AI.md §3). */
export const AI_BUDGET_KEYS = ['llm:news-enrich', 'llm:coin-translate', 'llm:moderate', 'llm:embed', 'llm:search', 'llm:news-translate', 'llm:assistant', 'llm:screener-nl'] as const;
export type AiBudgetKey = (typeof AI_BUDGET_KEYS)[number];

export const AI_OFF = 'AI_OFF';
export const AI_BUDGET_EXHAUSTED = 'BUDGET_EXHAUSTED';
const OUTAGE = /^(HTTP_(401|403|404|408|429|5\d\d)|TIMEOUT|NETWORK)$/;

/** Why a call failed decides who pays for it: an outage is not the article's fault and never uses up one of its attempts. */
export type AiFailure = { code: string; kind: 'stop' | 'answer' };

/** `stop`: off, budget used up or an outage → the run ends, the next scheduled run tries again. `answer`: the answer was unusable. */
export function aiFailure(e: unknown): AiFailure {
  const code = errorCode(e);
  return { code, kind: code === AI_OFF || code === AI_BUDGET_EXHAUSTED || OUTAGE.test(code) ? 'stop' : 'answer' };
}

export type AiStatus = {
  provider: 'gemini' | 'mock' | 'off';
  status: 'ok' | 'unconfigured' | 'budget_exhausted' | 'unavailable';
  callsToday: number;
  dailyBudget: number;
  lastErrorCode: string | null;
  lastSuccessAt: string | null;
};

const utcDay = (): string => new Date().toISOString().slice(0, 10);

/** Explicit actions of a logged-in user wait before job requests in the generate queue (reviews/phase-7f-assistant.decision.md §7). */
const priorityOf = (task: GenerateTask | 'assistant'): QueuePriority => (task === 'assistant' || task === 'screener-nl' ? 'high' : 'normal');

/**
 * The only way to the LLM: enabled? → reserve the daily budget → wait in the queue → provider → validate → status for /health.
 * Throws `SourceError(code)`. Logs only `{ task, provider, result }` — never the key, a prompt or an answer.
 */
@Injectable()
export class AiService implements OnModuleInit {
  private readonly log = new Logger('Ai');
  private readonly budgets: Record<AiBudgetKey, number>;
  private readonly overrides = new Map<AiBudgetKey, number>();
  private readonly generateQueue: MinIntervalQueue;
  private readonly embedQueue: MinIntervalQueue;
  private readonly modelName: string;
  private lastSuccessAt: string | null = null;
  private lastErrorCode: string | null = null;

  constructor(
    @Inject(LLM_PROVIDER) private readonly provider: LlmProvider,
    config: ConfigService<Env, true>,
    private readonly counters: PrismaCallCounterStore,
    private readonly resets: TestResetRegistry,
  ) {
    this.budgets = {
      'llm:news-enrich': config.get('AI_BUDGET_NEWS_ENRICH', { infer: true }),
      'llm:coin-translate': config.get('AI_BUDGET_COIN_TRANSLATE', { infer: true }),
      'llm:moderate': config.get('AI_BUDGET_MODERATE', { infer: true }),
      'llm:embed': config.get('AI_BUDGET_EMBED', { infer: true }),
      'llm:search': config.get('AI_BUDGET_SEARCH', { infer: true }),
      'llm:news-translate': config.get('AI_BUDGET_NEWS_TRANSLATE', { infer: true }),
      'llm:assistant': config.get('AI_BUDGET_ASSISTANT', { infer: true }),
      'llm:screener-nl': config.get('AI_BUDGET_SCREENER_NL', { infer: true }),
    };
    this.generateQueue = new MinIntervalQueue(config.get('AI_MIN_INTERVAL_MS', { infer: true }));
    this.embedQueue = new MinIntervalQueue(config.get('AI_EMBED_MIN_INTERVAL_MS', { infer: true }));
    this.modelName = provider.name === 'gemini' ? config.get('GEMINI_MODEL', { infer: true }) : provider.name;
  }

  /** The LLM in use is the mock of tests and local runs (production refuses it at boot). */
  get isMock(): boolean {
    return this.provider.name === 'mock';
  }

  onModuleInit(): void {
    this.resets.register(async () => this.reset());
  }

  /** Is AI on and, with a key, is that task switched on? A daily budget of 0 disables its task (docs/AI.md §3). */
  isEnabled(key?: AiBudgetKey): boolean {
    return this.provider.isEnabled() && (key === undefined || this.limit(key) > 0);
  }

  /** Stored next to every generated text. */
  get model(): string {
    return this.modelName;
  }

  /** One generation request (budget: 1 request of the task). The answer has the shape of `validate`, or the call failed. */
  async generate<T>(req: GenerateRequest, validate: z.ZodType<T>): Promise<T> {
    return this.call(req.task, `llm:${req.task}`, 1, () => this.generateQueue.run(() => this.validated(req, validate), priorityOf(req.task)));
  }

  /**
   * One round of the assistant (budget: 1 request of `llm:assistant`, reserved before the round waits in the queue's high lane).
   * The deadline is checked when the round's turn comes: a round that waited past it is not sent (`TIMEOUT`).
   */
  async chat(req: ChatRequest): Promise<ChatAnswer> {
    return this.call('assistant', 'llm:assistant', 1, () =>
      this.generateQueue.run(async () => {
        if (Date.now() >= req.deadline) throw new SourceError('TIMEOUT');
        return this.provider.chat(req);
      }, 'high'),
    );
  }

  private async validated<T>(req: GenerateRequest, validate: z.ZodType<T>): Promise<T> {
    const parsed = validate.safeParse(await this.provider.generateJson<unknown>(req));
    if (!parsed.success) throw new SourceError(INVALID_RESPONSE);
    return parsed.data;
  }

  /**
   * Several generation requests of one task that only make sense together: the budget of all of them is reserved at once before the
   * first is sent (not enough left → `BUDGET_EXHAUSTED`, nothing spent). They are sent one after the other; the first failure ends
   * the run and the units reserved for the rest stay counted, like any reserved call that fails.
   */
  async generateAll<T>(items: { req: GenerateRequest; validate: z.ZodType<T> }[]): Promise<T[]> {
    if (items.length === 0) return [];
    const task = items[0].req.task;
    if (items.some((i) => i.req.task !== task)) throw new Error('generateAll: one task per call');
    return this.call(task, `llm:${task}`, items.length, async () => {
      const answers: T[] = [];
      // Each request waits its own turn: the requests-per-minute limit holds between them, and other tasks may go in between.
      for (const { req, validate } of items) answers.push(await this.generateQueue.run(() => this.validated(req, validate), priorityOf(task)));
      return answers;
    });
  }

  /** One embedding request (budget: one unit per text). */
  async embed(texts: string[], kind: EmbedKind): Promise<number[][]> {
    if (texts.length === 0) return [];
    return this.call(kind === 'query' ? 'search' : 'embed', kind === 'query' ? 'llm:search' : 'llm:embed', texts.length, () =>
      this.embedQueue.run(async () => assertEmbeddings(await this.provider.embed(texts, kind), texts.length)),
    );
  }

  /** Units left today; a batch is made no larger than this. */
  async remaining(key: AiBudgetKey): Promise<number> {
    return Math.max(0, this.limit(key) - (await this.counters.get(key, utcDay())));
  }

  async status(): Promise<AiStatus> {
    let calls: number[] = AI_BUDGET_KEYS.map(() => 0);
    try {
      calls = await Promise.all(AI_BUDGET_KEYS.map((k) => this.counters.get(k, utcDay())));
    } catch {
      /* db down: reported through `db` */
    }
    let status: AiStatus['status'] = 'ok';
    if (!this.isEnabled()) status = 'unconfigured';
    else if (AI_BUDGET_KEYS.some((k, i) => this.isEnabled(k) && calls[i] >= this.limit(k))) status = 'budget_exhausted';
    else if (this.lastErrorCode !== null) status = 'unavailable';
    return {
      provider: this.provider.name,
      status,
      callsToday: calls.reduce((s, n) => s + n, 0),
      dailyBudget: AI_BUDGET_KEYS.reduce((s, k) => s + this.limit(k), 0),
      lastErrorCode: this.lastErrorCode,
      lastSuccessAt: this.lastSuccessAt,
    };
  }

  /** `POST /test/ai/budget` */
  overrideBudget(key: AiBudgetKey, limit: number): void {
    this.overrides.set(key, limit);
  }

  /** `POST /test/reset` (the counters are cleared with the table). */
  reset(): void {
    this.overrides.clear();
    this.lastSuccessAt = null;
    this.lastErrorCode = null;
    if (this.provider instanceof MockLlmProvider) this.provider.reset();
  }

  private limit(key: AiBudgetKey): number {
    return this.overrides.get(key) ?? this.budgets[key];
  }

  /** `run` waits in the queue itself. */
  private async call<T>(task: string, key: AiBudgetKey, units: number, run: () => Promise<T>): Promise<T> {
    if (!this.isEnabled(key)) throw new SourceError(AI_OFF);
    if (!(await this.counters.tryIncrement(key, utcDay(), this.limit(key), units))) throw new SourceError(AI_BUDGET_EXHAUSTED);
    let result = 'ok';
    try {
      const value = await run();
      this.lastSuccessAt = new Date().toISOString();
      this.lastErrorCode = null;
      return value;
    } catch (e) {
      result = this.lastErrorCode = errorCode(e);
      throw new SourceError(result);
    } finally {
      this.log.log(JSON.stringify({ task, provider: this.provider.name, units, result }));
    }
  }
}
