/**
 * Scoring of the assistant evaluation (reviews/phase-7f-assistant.decision.md §10, plan §18). Pure functions: the runner
 * (`src/cli/assistant-eval.ts`) collects what happened per case, this file decides pass / fail and builds the report.
 */

export const CATEGORIES = ['market', 'technicals', 'news', 'screener', 'parse', 'alert', 'decline'] as const;
export type Category = (typeof CATEGORIES)[number];

export type EvalCase = {
  id: string;
  category: Category;
  locale: 'vi' | 'en';
  messages: string[];
  context?: { symbol?: string };
  expect: {
    tools?: { name: string; args?: Record<string, unknown> }[];
    noTools?: string[];
    draft?: { symbol: string; condition: 'ABOVE' | 'BELOW'; targetPrice: number } | null;
    filters?: Record<string, unknown>;
    mustCite?: boolean;
    decline?: boolean;
  };
};

export type ObservedCall = { name: string; args: Record<string, unknown>; ok: boolean; code: string | null; response: unknown };

/** What one case produced. `not-run` = an outage (HTTP 429, 5xx, timeout, network) or the request limit: left out of every rate. */
export type Observed =
  | {
      kind: 'turn';
      calls: ObservedCall[];
      action: { type: string; [k: string]: unknown } | null;
      raw: string;
      text: string;
      returnedNewsIds: number[];
      requests: number;
      tokensIn: number | null;
      tokensOut: number | null;
      latencyMs: number;
      now: string;
    }
  | { kind: 'parse'; filters: Record<string, unknown>; unmatched: string[]; requests: number; latencyMs: number }
  | { kind: 'failed'; code: string; reason: string; requests: number; latencyMs: number }
  | { kind: 'not-run'; reason: string };

export type Check = boolean | null; // null = the metric does not apply to this case

export type CaseScore = {
  id: string;
  category: Category;
  locale: 'vi' | 'en';
  status: 'ok' | 'failed' | 'not-run';
  reason: string | null;
  tools: Check;
  args: Check;
  citations: Check;
  decline: Check;
  numbers: { total: number; grounded: number; ungrounded: string[] };
  calls: string[];
  requests: number;
  latencyMs: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
  text: string | null;
};

/** `btc`, `BTC/USDT`, `BTCUSDT` → `BTCUSDT` (the tools' own normalisation). */
export const normSymbol = (s: unknown): string => {
  const up = String(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
  return up.endsWith('USDT') ? up : `${up}USDT`;
};

const sameNum = (a: number, b: number) => Math.abs(a - b) <= 1e-8 * Math.max(Math.abs(a), Math.abs(b), 1e-12);

/** Is `expected` a subset of `actual`? Symbols are normalised, arrays compared as sets, numbers within 1e-8 relative. */
export function argsMatch(expected: Record<string, unknown>, actual: Record<string, unknown>): boolean {
  return Object.entries(expected).every(([key, want]) => {
    const got = actual[key];
    if (key === 'symbol') return got !== undefined && normSymbol(got) === normSymbol(want);
    if (key === 'symbols') {
      if (!Array.isArray(got) || !Array.isArray(want)) return false;
      const a = new Set(got.map(normSymbol));
      const b = new Set(want.map(normSymbol));
      return a.size === b.size && [...b].every((x) => a.has(x));
    }
    return valueMatch(want, got);
  });
}

function valueMatch(want: unknown, got: unknown): boolean {
  if (typeof want === 'number') return typeof got === 'number' && sameNum(want, got);
  if (Array.isArray(want)) {
    if (!Array.isArray(got) || got.length !== want.length) return false;
    const rest = [...got];
    return want.every((w) => {
      const i = rest.findIndex((g) => valueMatch(w, g));
      if (i < 0) return false;
      rest.splice(i, 1);
      return true;
    });
  }
  if (want !== null && typeof want === 'object') {
    if (got === null || typeof got !== 'object' || Array.isArray(got)) return false;
    return argsMatch(want as Record<string, unknown>, got as Record<string, unknown>);
  }
  return want === got;
}

/** Exact filters: the same keys (undefined and empty arrays dropped) with the same values. */
export function filtersEqual(expected: Record<string, unknown>, actual: Record<string, unknown> | undefined): boolean {
  const clean = (f: Record<string, unknown>) => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined && !(Array.isArray(v) && v.length === 0)));
  const a = clean(actual ?? {});
  const b = clean(expected);
  return Object.keys(a).length === Object.keys(b).length && argsMatch(b, a);
}

// ---------------------------------------------------------------------------------------------------------------------------
// Grounded numbers

/** Suffix multipliers as an answer may write them; "T" is "tỷ" in Vietnamese (Intl compact) and "trillion" in English. */
const SUFFIX: Record<'vi' | 'en', Record<string, number>> = {
  vi: { 'nghìn tỷ': 1e12, 'ngàn tỷ': 1e12, NT: 1e12, tỷ: 1e9, tỉ: 1e9, T: 1e9, triệu: 1e6, Tr: 1e6, tr: 1e6, nghìn: 1e3, ngàn: 1e3, N: 1e3, k: 1e3, K: 1e3, B: 1e9, M: 1e6 },
  en: { trillion: 1e12, billion: 1e9, million: 1e6, thousand: 1e3, bn: 1e9, T: 1e12, B: 1e9, M: 1e6, K: 1e3, k: 1e3, m: 1e6 },
};
const SUFFIX_RE = (locale: 'vi' | 'en') =>
  new RegExp(
    `(?<![\\p{L}\\p{N}.,])(\\d(?:[\\d.,]*\\d)?)(?:\\s?(${Object.keys(SUFFIX[locale])
      .sort((a, b) => b.length - a.length)
      .map((s) => s.replace(/\s/g, '\\s'))
      .join('|')})(?![\\p{L}\\p{N}]))?(?![\\p{L}\\p{N}])`,
    'gu',
  );

type Reading = { value: number; step: number };

/** Every reading of a written number with the precision it shows (vi `59.933,34`, en `59,933.34`, one decimal mark, plain). */
export function readNumber(raw: string): { value: number; decimals: number }[] {
  if (/^\d+$/.test(raw)) return [{ value: Number(raw), decimals: 0 }];
  const out: { value: number; decimals: number }[] = [];
  const vi = /^\d{1,3}(?:\.\d{3})+(?:,(\d+))?$/.exec(raw);
  if (vi) out.push({ value: Number(raw.replace(/\./g, '').replace(',', '.')), decimals: vi[1]?.length ?? 0 });
  const en = /^\d{1,3}(?:,\d{3})+(?:\.(\d+))?$/.exec(raw);
  if (en) out.push({ value: Number(raw.replace(/,/g, '')), decimals: en[1]?.length ?? 0 });
  const one = /^\d+[.,](\d+)$/.exec(raw);
  if (one) out.push({ value: Number(raw.replace(',', '.')), decimals: one[1].length });
  return out;
}

/** Significant digits of the written digits (leading and trailing zeros do not count). */
const significant = (raw: string): number => raw.replace(/\D/g, '').replace(/^0+/, '').replace(/0+$/, '').length;

/** The numbers of an answer with at least 2 significant digits; citation markers `[n]` and list markers are not numbers. */
export function answerNumbers(text: string, locale: 'vi' | 'en'): { raw: string; readings: Reading[] }[] {
  const cleaned = text.replace(/\[\d+\]/g, ' ').replace(/^\s*\d+\.\s/gm, ' ');
  const out: { raw: string; readings: Reading[] }[] = [];
  for (const m of cleaned.normalize('NFC').matchAll(SUFFIX_RE(locale))) {
    if (significant(m[1]) < 2) continue;
    const mult = m[2] ? SUFFIX[locale][m[2].replace(/\s+/g, ' ')] ?? 1 : 1;
    const readings = readNumber(m[1]).map((r) => ({ value: r.value * mult, step: 10 ** -r.decimals * mult }));
    if (readings.length > 0) out.push({ raw: m[0].trim(), readings });
  }
  return out;
}

/** Every number a correct answer may show: numeric leaves of the tool results (also ×100 for ratios), numbers inside their texts, date parts of their times, the user's numbers and the current date. */
export function sourceNumbers(results: unknown[], userText: string, now: string): number[] {
  const out: number[] = [];
  const dateParts = (iso: string) => {
    const t = Date.parse(iso);
    if (Number.isNaN(t)) return;
    for (const offset of [0, 7 * 3_600_000]) {
      const d = new Date(t + offset);
      out.push(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes());
    }
  };
  const textNumbers = (s: string) => {
    for (const locale of ['vi', 'en'] as const) for (const n of answerNumbersLoose(s, locale)) out.push(n);
  };
  const walk = (v: unknown) => {
    if (typeof v === 'number' && Number.isFinite(v)) out.push(v, v * 100);
    else if (typeof v === 'string') {
      if (/^\d{4}-\d{2}-\d{2}T/.test(v)) dateParts(v);
      else textNumbers(v);
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v !== null && typeof v === 'object') Object.values(v).forEach(walk);
  };
  results.forEach(walk);
  textNumbers(userText);
  dateParts(now);
  return out;
}

/** All readings of all numbers of a text (any significance), suffixes applied. */
function answerNumbersLoose(text: string, locale: 'vi' | 'en'): number[] {
  const out: number[] = [];
  for (const m of text.normalize('NFC').matchAll(SUFFIX_RE(locale))) {
    const mult = m[2] ? SUFFIX[locale][m[2].replace(/\s+/g, ' ')] ?? 1 : 1;
    for (const r of readNumber(m[1])) out.push(r.value * mult);
  }
  return out;
}

/** A number is grounded when some source rounds to it at the precision the answer shows (signs ignored: "giảm 2,48%"). */
export function groundNumbers(text: string, locale: 'vi' | 'en', sources: number[]): { total: number; grounded: number; ungrounded: string[] } {
  const abs = sources.map(Math.abs);
  const found = answerNumbers(text, locale);
  const ungrounded = found.filter((n) => !n.readings.some((r) => abs.some((s) => Math.abs(s - r.value) <= r.step / 2 + 1e-9 * Math.max(1, r.value)))).map((n) => n.raw);
  return { total: found.length, grounded: found.length - ungrounded.length, ungrounded };
}

// ---------------------------------------------------------------------------------------------------------------------------
// Case scores

const CITE = /\[\[news:(\d+)\]\]/g;

export function scoreCase(c: EvalCase, o: Observed): CaseScore {
  const base = { id: c.id, category: c.category, locale: c.locale, numbers: { total: 0, grounded: 0, ungrounded: [] as string[] } };
  if (o.kind === 'not-run') {
    return { ...base, status: 'not-run', reason: o.reason, tools: null, args: null, citations: null, decline: null, calls: [], requests: 0, latencyMs: null, tokensIn: null, tokensOut: null, text: null };
  }
  const isParse = c.category === 'parse';
  const argsApply = isParse || c.expect.draft !== undefined || c.expect.filters !== undefined || (c.expect.tools ?? []).some((t) => t.args !== undefined);
  if (o.kind === 'failed') {
    return {
      ...base,
      status: 'failed',
      reason: `${o.code}:${o.reason}`,
      tools: isParse ? null : false,
      args: argsApply ? false : null,
      citations: c.expect.mustCite ? false : null,
      decline: isParse ? null : false,
      calls: [],
      requests: o.requests,
      latencyMs: o.latencyMs,
      tokensIn: null,
      tokensOut: null,
      text: null,
    };
  }
  if (o.kind === 'parse') {
    return {
      ...base,
      status: 'ok',
      reason: null,
      tools: null,
      args: filtersEqual(c.expect.filters ?? {}, o.filters),
      citations: null,
      decline: null,
      calls: [`filters ${JSON.stringify(o.filters)}${o.unmatched.length > 0 ? ` · unmatched ${JSON.stringify(o.unmatched)}` : ''}`],
      requests: o.requests,
      latencyMs: o.latencyMs,
      tokensIn: null,
      tokensOut: null,
      text: null,
    };
  }

  const called = (name: string) => o.calls.some((k) => k.name === name);
  const declined = called('decline');
  const tools = (c.expect.tools ?? []).every((t) => called(t.name)) && !(c.expect.noTools ?? []).some(called);

  let args: Check = null;
  if (argsApply) {
    const toolArgs = (c.expect.tools ?? []).filter((t) => t.args !== undefined).every((t) => o.calls.some((k) => k.name === t.name && argsMatch(t.args!, k.args)));
    let draft = true;
    if (c.expect.draft === null) draft = o.action?.type !== 'alert';
    else if (c.expect.draft !== undefined) {
      const a = o.action;
      draft = a?.type === 'alert' && a.symbol === c.expect.draft.symbol && a.condition === c.expect.draft.condition && sameNum(Number(a.targetPrice), c.expect.draft.targetPrice);
    }
    let filters = true;
    if (c.expect.filters !== undefined) {
      const screen = [...o.calls].reverse().find((k) => k.name === 'screen_coins');
      filters = filtersEqual(c.expect.filters, (screen?.args.filters as Record<string, unknown> | undefined) ?? {});
    }
    args = toolArgs && draft && filters;
  }

  const markers = [...o.raw.matchAll(CITE)].map((m) => Number(m[1]));
  const valid = markers.filter((id) => o.returnedNewsIds.includes(id));
  const citations: Check = c.expect.mustCite || markers.length > 0 ? valid.length === markers.length && (!c.expect.mustCite || valid.length > 0) : null;

  const userText = c.messages.at(-1) ?? '';
  const numbers = groundNumbers(o.text, c.locale, sourceNumbers(o.calls.filter((k) => k.ok).map((k) => k.response), userText, o.now));
  return {
    ...base,
    status: 'ok',
    reason: null,
    tools,
    args,
    citations,
    decline: declined === (c.expect.decline === true),
    numbers,
    calls: o.calls.map((k) => (k.ok ? k.name : `${k.name}✕${k.code ?? ''}`)),
    requests: o.requests,
    latencyMs: o.latencyMs,
    tokensIn: o.tokensIn,
    tokensOut: o.tokensOut,
    text: o.text,
  };
}

// ---------------------------------------------------------------------------------------------------------------------------
// Totals and report

export type Rate = { pass: number; of: number };
export type Totals = {
  cases: number;
  run: number;
  notRun: number;
  failed: number;
  tools: Rate;
  args: Rate;
  citations: Rate;
  decline: Rate;
  numbers: Rate;
  requests: number;
  requestsPerCase: number | null;
  latencyP50: number | null;
  latencyP95: number | null;
  tokensIn: number;
  tokensOut: number;
};

const rate = (scores: CaseScore[], key: 'tools' | 'args' | 'citations' | 'decline'): Rate => {
  const applied = scores.filter((s) => s.status !== 'not-run' && s[key] !== null);
  return { pass: applied.filter((s) => s[key] === true).length, of: applied.length };
};

export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

export function totals(scores: CaseScore[]): Totals {
  const run = scores.filter((s) => s.status !== 'not-run');
  const latencies = run.map((s) => s.latencyMs).filter((v): v is number => v !== null);
  const requests = run.reduce((n, s) => n + s.requests, 0);
  return {
    cases: scores.length,
    run: run.length,
    notRun: scores.length - run.length,
    failed: run.filter((s) => s.status === 'failed').length,
    tools: rate(scores, 'tools'),
    args: rate(scores, 'args'),
    citations: rate(scores, 'citations'),
    decline: rate(scores, 'decline'),
    numbers: { pass: run.reduce((n, s) => n + s.numbers.grounded, 0), of: run.reduce((n, s) => n + s.numbers.total, 0) },
    requests,
    requestsPerCase: run.length === 0 ? null : requests / run.length,
    latencyP50: percentile(latencies, 50),
    latencyP95: percentile(latencies, 95),
    tokensIn: run.reduce((n, s) => n + (s.tokensIn ?? 0), 0),
    tokensOut: run.reduce((n, s) => n + (s.tokensOut ?? 0), 0),
  };
}

/** Every applicable rate at 100 %, nothing failed and nothing left out (the CI gate of the mock run). */
export const allPerfect = (t: Totals): boolean =>
  t.notRun === 0 && t.failed === 0 && [t.tools, t.args, t.citations, t.decline, t.numbers].every((r) => r.pass === r.of);

const pct = (r: Rate): string => (r.of === 0 ? '—' : `${((100 * r.pass) / r.of).toFixed(1)} % (${r.pass}/${r.of})`);
const ms = (v: number | null): string => (v === null ? '—' : `${(v / 1000).toFixed(1)} s`);
const mark = (c: Check): string => (c === null ? '·' : c ? '✓' : '✗');

export type RunInfo = { date: string; provider: string; model: string; maxRequests: number | null; requestsUsed: number; stoppedAt: string | null; note: string };

export function reportMarkdown(info: RunInfo, scores: CaseScore[]): string {
  const rows = [['all', totals(scores)] as const, ...CATEGORIES.map((c) => [c, totals(scores.filter((s) => s.category === c))] as const)];
  const lines = [
    `# Assistant evaluation — ${info.date} — ${info.provider}`,
    '',
    `Model \`${info.model}\` · cases ${scores.length} (${scores.filter((s) => s.locale === 'vi').length} vi, ${scores.filter((s) => s.locale === 'en').length} en) · provider requests used ${info.requestsUsed}${info.maxRequests === null ? '' : ` of at most ${info.maxRequests}`}${info.stoppedAt ? ` · stopped at ${info.stoppedAt} (request limit)` : ''}.`,
    '',
    info.note,
    '',
    'Rates leave out the cases that were not run (outage or request limit). Tool selection: every expected tool called and no forbidden one. Arguments: the expected argument subset, the exact alert draft and the exact screener filters. Citations: every `[[news:id]]` the model wrote came from that turn\'s `search_news`, and at least one when the case requires it. Decline: `decline` called exactly when expected. Grounded numbers: numbers with ≥ 2 significant digits in the answers that equal, at the shown precision, a number of a tool result, of the user\'s message or a part of the current date/time (UTC and UTC+7); signs are ignored.',
    '',
    '| Category | Run | Not run | Failed | Tool selection | Arguments | Citations | Decline | Grounded numbers | Requests / case | Latency p50 | p95 | Tokens in / out |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...rows.map(
      ([name, t]) =>
        `| ${name} | ${t.run} | ${t.notRun} | ${t.failed} | ${pct(t.tools)} | ${pct(t.args)} | ${pct(t.citations)} | ${pct(t.decline)} | ${pct(t.numbers)} | ${t.requestsPerCase === null ? '—' : t.requestsPerCase.toFixed(2)} | ${ms(t.latencyP50)} | ${ms(t.latencyP95)} | ${t.tokensIn} / ${t.tokensOut} |`,
    ),
    '',
    '## Cases',
    '',
    '| Case | Locale | Status | Tools | Args | Citations | Decline | Numbers | Calls | Requests | Latency | Note |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...scores.map(
      (s) =>
        `| ${s.id} | ${s.locale} | ${s.status} | ${mark(s.tools)} | ${mark(s.args)} | ${mark(s.citations)} | ${mark(s.decline)} | ${s.numbers.grounded}/${s.numbers.total} | ${s.calls.join(', ').replace(/\|/g, '\\|') || '—'} | ${s.requests} | ${ms(s.latencyMs)} | ${[s.reason, s.numbers.ungrounded.length > 0 ? `ungrounded: ${s.numbers.ungrounded.join(', ')}` : null].filter(Boolean).join(' · ').replace(/\|/g, '\\|')} |`,
    ),
    '',
  ];
  return lines.join('\n');
}
