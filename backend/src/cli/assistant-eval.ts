/**
 * Assistant evaluation (reviews/phase-7f-assistant.decision.md §10, plan §18):
 *   npm run ai:eval -w backend -- --provider mock|gemini [--limit n] [--max-requests n] [--out dir]
 * Boots a Nest application context (no HTTP server, no jobs) and runs the 40 cases of `modules/assistant/eval/cases.json` through
 * the real assistant loop and tools (`AssistantService.turn`, no storage, no user: draft checks count the alerts of user id 0, which
 * does not exist) and the `/screener/parse` cases through the screener-nl prompt (no cache). Writes
 * `docs/eval/assistant-<YYYY-MM-DD>-<provider>.md` + `.json`. Prints counts only, never a text.
 *
 * - `--provider mock` only with the test settings (every provider mock, test endpoints on, a database whose name ends with `_test`):
 *   it resets that database like `POST /test/reset` and runs the news jobs first. Exit code 1 below 100 % (the CI gate).
 * - `--provider gemini` needs `--max-requests` (chat rounds + screener-nl requests + embedding requests; a hard stop). For this process
 *   only, AI_BUDGET_ASSISTANT, AI_BUDGET_SCREENER_NL and AI_BUDGET_SEARCH are raised to at least that number (owner, 2026-12-05).
 *   A case that fails by an outage (HTTP 429 / 5xx, timeout, network) or reaches the limit is reported as "not run".
 */
import 'reflect-metadata';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Logger, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

type Args = { provider: 'mock' | 'gemini'; limit: number | null; maxRequests: number | null; out: string };

export function parseArgs(argv: string[]): Args | string {
  const value = (flag: string): string | undefined => {
    const i = argv.indexOf(flag);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const int = (flag: string, min: number, max: number): number | null | 'bad' => {
    const raw = value(flag);
    if (raw === undefined) return null;
    if (!/^\d{1,4}$/.test(raw)) return 'bad';
    const n = Number(raw);
    return n >= min && n <= max ? n : 'bad';
  };
  const provider = value('--provider');
  if (provider !== 'mock' && provider !== 'gemini') return '--provider must be mock or gemini';
  const limit = int('--limit', 1, 1000);
  const maxRequests = int('--max-requests', 1, 1000);
  if (limit === 'bad') return '--limit must be a whole number ≥ 1';
  if (maxRequests === 'bad') return '--max-requests must be a whole number from 1 to 1000';
  if (provider === 'gemini' && maxRequests === null) return '--provider gemini needs --max-requests <n> (a hard stop)';
  return { provider, limit, maxRequests, out: value('--out') ?? resolve(__dirname, '../../../docs/eval') };
}

/** Thrown instead of a provider call once `--max-requests` is reached. */
class RequestLimitReached extends Error {}

const OUTAGE = /^(HTTP_(429|5\d\d)|TIMEOUT|NETWORK)$/;

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  if (typeof args === 'string') {
    console.error(`${args}\nUsage: npm run ai:eval -w backend -- --provider mock|gemini [--limit n] [--max-requests n] [--out dir]`);
    return 1;
  }

  // Environment of this process only, before any module reads it.
  process.env.LLM_PROVIDER = args.provider;
  process.env.JOBS_ENABLED = 'false';
  if (args.provider === 'gemini') {
    process.env.ENABLE_TEST_ENDPOINTS = 'false';
    const raise = (key: string, fallback: number) => (process.env[key] = String(Math.max(Number(process.env[key] ?? fallback) || 0, args.maxRequests!)));
    raise('AI_BUDGET_ASSISTANT', 120);
    raise('AI_BUDGET_SCREENER_NL', 40);
    raise('AI_BUDGET_SEARCH', 200);
  }
  const { testEndpointsEnabled } = await import('../config/env');
  if (args.provider === 'mock') {
    const dbName = (() => {
      try {
        return new URL(process.env.DATABASE_URL ?? '').pathname;
      } catch {
        return '';
      }
    })();
    if (process.env.NODE_ENV !== 'test' || !testEndpointsEnabled(process.env) || !dbName.endsWith('_test')) {
      console.error('--provider mock runs only with the test settings: NODE_ENV=test, every provider mock, ENABLE_TEST_ENDPOINTS=true and a database whose name ends with _test (it resets that database)');
      return 1;
    }
  }

  const { AppModule } = await import('../app.module');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['warn', 'error'] });
  try {
    return await run(app, args);
  } finally {
    await app.close();
  }
}

async function run(app: INestApplicationContext, args: Args): Promise<number> {
  const { LLM_PROVIDER } = await import('../modules/ai/llm-provider.interface');
  const { AiService } = await import('../modules/ai/ai.service');
  const { AssistantService } = await import('../modules/assistant/assistant.service');
  const { TurnError } = await import('../modules/assistant/assistant-loop');
  const { assistantSystem } = await import('../modules/assistant/assistant.prompt');
  const { SymbolRegistry } = await import('../modules/market/symbol-registry');
  const { screenerNlAnswer, screenerNlRequest } = await import('../modules/screener/screener-nl.prompt');
  const { toScreenerQuery } = await import('../modules/screener/screener-parse.service');
  const { errorCode } = await import('../modules/sources/source.types');
  const m = await import('../modules/assistant/eval/eval-metrics');
  type LlmProvider = import('../modules/ai/llm-provider.interface').LlmProvider;

  const ai = app.get(AiService);
  if (!ai.isEnabled('llm:assistant')) {
    console.error('The assistant is off (LLM_PROVIDER, GEMINI_API_KEY or AI_BUDGET_ASSISTANT): nothing to evaluate');
    return 1;
  }
  const assistant = app.get(AssistantService);
  const registry = app.get(SymbolRegistry);

  if (args.provider === 'mock') {
    const { TestSupportController } = await import('../modules/test-support/test-support.controller');
    const support = app.get(TestSupportController, { strict: false });
    await support.reset();
    for (const job of ['news-ingest', 'news-content', 'news-content', 'news-content', 'ai-news-enrich', 'ai-news-enrich', 'ai-news-enrich', 'ai-embed']) await support.runJob({ job });
  }

  // Every provider request goes through here: counted, and refused once --max-requests is reached.
  const provider = app.get<LlmProvider>(LLM_PROVIDER);
  let used = 0;
  let stopped = false;
  for (const method of ['chat', 'generateJson', 'embed'] as const) {
    const original = (provider[method] as (...a: unknown[]) => Promise<unknown>).bind(provider);
    (provider as unknown as Record<string, unknown>)[method] = async (...a: unknown[]) => {
      if (args.maxRequests !== null && used >= args.maxRequests) {
        stopped = true;
        throw new RequestLimitReached();
      }
      used += 1;
      return original(...a);
    };
  }

  const all = JSON.parse(readFileSync(resolve(__dirname, '../../src/modules/assistant/eval/cases.json'), 'utf8')) as import('../modules/assistant/eval/eval-metrics').EvalCase[];
  const cases = args.limit === null ? all : all.slice(0, args.limit);
  const scores: import('../modules/assistant/eval/eval-metrics').CaseScore[] = [];
  let stoppedAt: string | null = null;

  for (const c of cases) {
    if (stopped) {
      scores.push(m.scoreCase(c, { kind: 'not-run', reason: 'request limit' }));
      continue;
    }
    const before = used;
    const started = Date.now();
    let observed: import('../modules/assistant/eval/eval-metrics').Observed;
    try {
      if (c.category === 'parse') {
        const q = toScreenerQuery(await ai.generate(screenerNlRequest(c.messages[0]), screenerNlAnswer));
        observed = { kind: 'parse', filters: q.filters as Record<string, unknown>, unmatched: q.unmatched, requests: used - before, latencyMs: Date.now() - started };
      } else {
        const now = new Date();
        const viewed = c.context?.symbol;
        const symbol = viewed !== undefined && (await registry.get(viewed)) !== undefined ? viewed : null;
        // Earlier messages of a case are sent as the conversation's history, each answered by the model first.
        const history: import('../modules/ai/llm-provider.interface').ChatContent[] = [];
        let result!: import('../modules/assistant/assistant-loop').TurnResult;
        for (const text of c.messages) {
          result = await assistant.turn({ system: assistantSystem(c.locale, now, symbol), history: [...history], text, locale: c.locale, userId: 0 });
          history.push({ role: 'user', parts: [{ text }] }, { role: 'model', parts: [{ text: result.text }] });
        }
        observed = {
          kind: 'turn',
          calls: result.outcomes.map((o) => ({ name: o.name, args: o.args, ok: o.ok, code: o.code, response: o.response })),
          action: result.action as { type: string } | null,
          raw: result.raw,
          text: result.text,
          returnedNewsIds: result.outcomes.flatMap((o) => (o.ok ? (o.newsIds ?? []) : [])),
          requests: used - before,
          tokensIn: result.tokensIn,
          tokensOut: result.tokensOut,
          latencyMs: Date.now() - started,
          now: now.toISOString(),
        };
      }
    } catch (e) {
      const reason = e instanceof TurnError ? e.reason : e instanceof RequestLimitReached ? 'REQUEST_LIMIT' : errorCode(e);
      if (stopped || e instanceof RequestLimitReached) {
        stoppedAt = stoppedAt ?? c.id;
        observed = { kind: 'not-run', reason: 'request limit' };
      } else if (OUTAGE.test(reason)) observed = { kind: 'not-run', reason: `outage ${reason}` };
      else observed = { kind: 'failed', code: e instanceof TurnError ? e.code : 'AI_UNAVAILABLE', reason, requests: used - before, latencyMs: Date.now() - started };
    }
    if (stopped && observed.kind !== 'not-run') {
      stoppedAt = stoppedAt ?? c.id;
      observed = { kind: 'not-run', reason: 'request limit' }; // a case cut by the limit is not judged
    }
    const score = m.scoreCase(c, observed);
    scores.push(score);
    console.log(`${c.id.padEnd(11)} ${score.status.padEnd(7)} tools ${mark(score.tools)} args ${mark(score.args)} cite ${mark(score.citations)} decline ${mark(score.decline)} numbers ${score.numbers.grounded}/${score.numbers.total} requests ${score.requests}${score.reason ? ` (${score.reason})` : ''}`);
  }

  const t = m.totals(scores);
  const date = new Date().toISOString().slice(0, 10);
  const info = {
    date,
    provider: args.provider,
    model: args.provider === 'mock' ? 'mock (docs/AI.md §5d rules)' : ai.model,
    maxRequests: args.maxRequests,
    requestsUsed: used,
    stoppedAt,
    note:
      args.provider === 'mock'
        ? 'Mock provider: a pipeline check of the runner, the tools and the scoring on the test database after the `/test/reset` data and the news jobs. It says nothing about the quality of a real model.'
        : 'Real Gemini run against the local development database (real market data and stored news at run time). For this process only, the runner raised AI_BUDGET_ASSISTANT, AI_BUDGET_SCREENER_NL and AI_BUDGET_SEARCH to at least `--max-requests` (owner change 2026-12-05), so the only limit was `--max-requests` (chat rounds + screener-nl requests + embedding requests); every call is still counted in `source_call_counters`. The parse cases call the screener-nl prompt directly (no cache). Latency includes the wait of the generation queue (`AI_MIN_INTERVAL_MS`).',
  };
  mkdirSync(args.out, { recursive: true });
  const base = join(args.out, `assistant-${date}-${args.provider}`);
  writeFileSync(`${base}.md`, m.reportMarkdown(info, scores));
  const byCategory = Object.fromEntries(m.CATEGORIES.map((c) => [c, m.totals(scores.filter((s) => s.category === c))]));
  writeFileSync(`${base}.json`, `${JSON.stringify({ info, totals: { all: t, ...byCategory }, cases: scores }, null, 2)}\n`);
  const r = (x: { pass: number; of: number }) => `${x.pass}/${x.of}`;
  console.log(
    `run ${t.run} · not run ${t.notRun} · failed ${t.failed} · tools ${r(t.tools)} · args ${r(t.args)} · citations ${r(t.citations)} · decline ${r(t.decline)} · grounded numbers ${r(t.numbers)} · provider requests ${used}`,
  );
  console.log(`report: ${base}.md`);
  if (args.provider === 'mock' && !m.allPerfect(t)) {
    console.error('The mock evaluation is below 100 %: the runner, the tools, the mock rules or the cases changed.');
    return 1;
  }
  return 0;
}

const mark = (c: boolean | null): string => (c === null ? '·' : c ? '✓' : '✗');

if (require.main === module) {
  Logger.overrideLogger(['warn', 'error']);
  main().then(
    (code) => process.exit(code),
    (e: Error) => {
      console.error(e.message);
      process.exit(1);
    },
  );
}
