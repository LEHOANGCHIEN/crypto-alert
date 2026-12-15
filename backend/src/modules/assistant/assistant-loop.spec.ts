import { AI_BUDGET_EXHAUSTED, AI_OFF } from '../ai/ai.service';
import type { ChatAnswer, ChatPart, ChatRequest } from '../ai/llm-provider.interface';
import { SourceError } from '../sources/source.types';
import { runTurn, TURN_LIMITS, TurnError, type TurnDeps } from './assistant-loop';
import type { ToolOutcome } from './tools/assistant-tools.service';

const answer = (...parts: ChatPart[]): ChatAnswer => ({ parts, finishReason: 'STOP', usage: { promptTokens: 10, outputTokens: 2 } });
const call = (name: string, args: Record<string, unknown> = {}, extra: Record<string, unknown> = {}): ChatPart => ({ functionCall: { name, args }, ...extra });
const ok = (name: string, args: Record<string, unknown>, extra: Partial<ToolOutcome> = {}): ToolOutcome => ({ name, args, ok: true, code: null, response: { ok: true, at: '2026-12-05T10:00:00.000Z' }, at: '2026-12-05T10:00:00.000Z', ...extra });

/** Scripted model + recorded tool runs + a clock the test moves. */
function harness(script: (ChatAnswer | Error)[], tool: (name: string, args: Record<string, unknown>) => ToolOutcome = (n, a) => ok(n, a)) {
  const requests: ChatRequest[] = [];
  const runs: string[] = [];
  let clock = 1_000_000;
  const deps: TurnDeps = {
    chat: async (req) => {
      requests.push(structuredClone(req));
      const next = script.shift();
      if (next === undefined) throw new Error('script ended');
      if (next instanceof Error) throw next;
      return next;
    },
    runTool: async (name, args) => {
      runs.push(name);
      return tool(name, args as Record<string, unknown>);
    },
    now: () => clock,
  };
  return { deps, requests, runs, advance: (ms: number) => (clock += ms) };
}
const input = { system: 'S', history: [], text: 'Giá BTC?', locale: 'vi' as const, userId: 1 };

describe('runTurn', () => {
  it('runs the tool, sends the model turn back verbatim (thoughtSignature, id) and answers with its result', async () => {
    const h = harness([answer(call('get_market_snapshot', { symbols: ['BTC'] }, { thoughtSignature: 'sig-1', id: 'c1' }), { functionCall: { name: 'x' }, id: 'c1' } as ChatPart), answer({ text: 'Giá **61.234,5**' })]);
    // the second call carries `id` next to functionCall, not inside it: its response has no id
    const r = await runTurn(h.deps, input);
    expect(r.text).toBe('Giá **61.234,5**');
    expect(r.requests).toBe(2);
    expect(r.tokensIn).toBe(20);
    expect(r.tokensOut).toBe(4);
    const second = h.requests[1].contents;
    expect(second[1]).toEqual({ role: 'model', parts: [{ functionCall: { name: 'get_market_snapshot', args: { symbols: ['BTC'] } }, thoughtSignature: 'sig-1', id: 'c1' }, { functionCall: { name: 'x' }, id: 'c1' }] });
    expect(second[2].role).toBe('user');
    expect(second[2].parts).toEqual([
      { functionResponse: { name: 'get_market_snapshot', response: { ok: true, at: '2026-12-05T10:00:00.000Z' } } },
      { functionResponse: { name: 'x', response: { ok: true, at: '2026-12-05T10:00:00.000Z' } } },
    ]);
    expect(r.toolCalls).toEqual([
      { name: 'get_market_snapshot', args: { symbols: ['BTC'] }, ok: true },
      { name: 'x', args: {}, ok: true },
    ]);
    expect(r.dataAt).toBe('2026-12-05T10:00:00.000Z');
  });

  it('matches a function response to the call id when the model sends one', async () => {
    const h = harness([answer({ functionCall: { name: 'decline', args: { reason: 'off_topic' }, id: 'abc' } }), answer({ text: 'Không.' })]);
    await runTurn(h.deps, input);
    expect(h.requests[1].contents[2].parts[0]).toEqual({ functionResponse: { name: 'decline', response: { ok: true, at: '2026-12-05T10:00:00.000Z' }, id: 'abc' } });
  });

  it('sends the history, then the new message, the declarations and 2048 output tokens', async () => {
    const h = harness([answer({ text: 'Chào bạn!' })]);
    const history = [{ role: 'user' as const, parts: [{ text: 'trước' }] }, { role: 'model' as const, parts: [{ text: 'đáp' }] }];
    await runTurn(h.deps, { ...input, history });
    expect(h.requests[0].contents).toEqual([...history, { role: 'user', parts: [{ text: 'Giá BTC?' }] }]);
    expect(h.requests[0].tools.map((t) => t.name)).toContain('draft_alert');
    expect(h.requests[0].maxOutputTokens).toBe(2048);
    expect(h.requests[0].deadline).toBe(1_000_000 + TURN_LIMITS.deadlineMs);
  });

  it('ignores thought parts in the final text', async () => {
    const h = harness([answer({ text: 'nghĩ…', thought: true }, { text: 'Kết quả.' })]);
    expect((await runTurn(h.deps, input)).text).toBe('Kết quả.');
  });

  it('a 4th request that still asks for a tool fails with AI_UNAVAILABLE after exactly 4 requests', async () => {
    const loop = () => answer(call('get_market_snapshot', { symbols: ['BTC'] }));
    const h = harness([loop(), loop(), loop(), loop()]);
    await expect(runTurn(h.deps, input)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE', reason: 'ROUNDS' });
    expect(h.requests).toHaveLength(4);
    expect(h.runs).toHaveLength(3);
  });

  it('runs at most 8 tools; later calls answer TOOL_LIMIT without running', async () => {
    const many = answer(...Array.from({ length: 5 }, () => call('get_market_overview')));
    const h = harness([many, answer(...Array.from({ length: 5 }, () => call('get_market_overview'))), answer({ text: 'xong' })]);
    const r = await runTurn(h.deps, input);
    expect(h.runs).toHaveLength(8);
    expect(r.toolCalls.filter((t) => t.code === 'TOOL_LIMIT')).toHaveLength(2);
  });

  it('one draft_alert and one screen_coins per message, and one action: the second answers ONE_PER_MESSAGE', async () => {
    const screen = { filters: { cap: 'gt10b' as const }, sort: 'marketCap', dir: 'desc' as const, total: 3, rows: [] };
    const h = harness([answer(call('screen_coins', {}), call('screen_coins', {}), call('draft_alert', { symbol: 'BTC' })), answer({ text: 'Có 3 coin.' })], (n, a) =>
      ok(n, a, n === 'screen_coins' ? { screen } : {}),
    );
    const r = await runTurn(h.deps, input);
    expect(h.runs).toEqual(['screen_coins']);
    expect(r.toolCalls.map((t) => t.code ?? 'ok')).toEqual(['ok', 'ONE_PER_MESSAGE', 'ONE_PER_MESSAGE']);
    expect(r.action).toEqual({ type: 'screen', ...screen });
  });

  it('a failed draft still blocks a second draft_alert, but not a screen', async () => {
    const h = harness([answer(call('draft_alert', { symbol: 'BTC' }), call('draft_alert', { symbol: 'ETH' }), call('screen_coins', {})), answer({ text: 'ok' })], (n, a) =>
      n === 'draft_alert' ? { ...ok(n, a), ok: false, code: 'PRICE_NOT_IN_MESSAGE', response: { ok: false, code: 'PRICE_NOT_IN_MESSAGE' } } : ok(n, a),
    );
    const r = await runTurn(h.deps, input);
    expect(h.runs).toEqual(['draft_alert', 'screen_coins']);
    expect(r.toolCalls.map((t) => t.code ?? 'ok')).toEqual(['PRICE_NOT_IN_MESSAGE', 'ONE_PER_MESSAGE', 'ok']);
  });

  it('a successful draft becomes the pending alert action', async () => {
    const draft = { symbol: 'BTCUSDT', condition: 'BELOW' as const, targetPrice: 55000, currentPrice: 60000 };
    const h = harness([answer(call('draft_alert', {})), answer({ text: 'Bấm Tạo.' })], (n, a) => ok(n, a, { draft }));
    expect((await runTurn(h.deps, input)).action).toEqual({ type: 'alert', symbol: 'BTCUSDT', condition: 'BELOW', targetPrice: 55000, priceAtDraft: 60000, status: 'pending', alertId: null });
  });

  it('cites only ids that a successful search_news returned in this turn', async () => {
    const h = harness([answer(call('search_news', { query: 'eth' })), answer({ text: 'Tin [[news:7]] và [[news:8]].' })], (n, a) => ok(n, a, { newsIds: [7] }));
    const r = await runTurn(h.deps, input);
    expect(r.text).toBe('Tin [1] và.');
    expect(r.citations).toEqual([{ n: 1, newsId: 7 }]);
  });

  it('the deadline: a round is not sent once 120 s have passed', async () => {
    const h = harness([answer(call('get_market_overview')), answer({ text: 'late' })]);
    const tool = h.deps.runTool;
    h.deps.runTool = async (n, a, c) => {
      h.advance(TURN_LIMITS.deadlineMs);
      return tool(n, a, c);
    };
    await expect(runTurn(h.deps, input)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE', reason: 'DEADLINE' });
    expect(h.requests).toHaveLength(1);
  });

  it('maps provider errors: off → ASSISTANT_OFF, budget → AI_BUDGET_EXHAUSTED (e.g. on round 2), outages → AI_UNAVAILABLE', async () => {
    await expect(runTurn(harness([new SourceError(AI_OFF)]).deps, input)).rejects.toMatchObject({ code: 'ASSISTANT_OFF' });
    const budget = harness([answer(call('get_market_overview')), new SourceError(AI_BUDGET_EXHAUSTED)]);
    await expect(runTurn(budget.deps, input)).rejects.toMatchObject({ code: 'AI_BUDGET_EXHAUSTED' });
    expect(budget.requests).toHaveLength(2);
    const outage = runTurn(harness([new SourceError('HTTP_429')]).deps, input);
    await expect(outage).rejects.toBeInstanceOf(TurnError);
    await expect(outage).rejects.toMatchObject({ code: 'AI_UNAVAILABLE', reason: 'HTTP_429', status: 503 });
  });

  it('an empty final text is AI_UNAVAILABLE', async () => {
    await expect(runTurn(harness([answer({ text: '  [[news:1]] ' })]).deps, input)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE', reason: 'EMPTY' });
  });

  it('data time is the oldest time of the successful results', async () => {
    const times = ['2026-12-05T10:00:05.000Z', '2026-12-05T09:59:00.000Z'];
    const h = harness([answer(call('a'), call('b'), call('c')), answer({ text: 'ok' })], (n, a) =>
      n === 'c' ? { ...ok(n, a), ok: false, code: 'X', at: '2026-01-01T00:00:00.000Z' } : ok(n, a, { at: times.shift() ?? null }),
    );
    expect((await runTurn(h.deps, input)).dataAt).toBe('2026-12-05T09:59:00.000Z');
  });
});
