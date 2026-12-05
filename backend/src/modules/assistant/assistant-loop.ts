import { AppError } from '../../common/app-error';
import type { ErrorCode } from '../../common/error-codes';
import { AI_BUDGET_EXHAUSTED, AI_OFF } from '../ai/ai.service';
import { isFunctionCall, isText, type ChatAnswer, type ChatContent, type ChatRequest, type FunctionResponsePart } from '../ai/llm-provider.interface';
import { errorCode, SourceError } from '../sources/source.types';
import { ASSISTANT_MAX_OUTPUT_TOKENS } from './assistant.prompt';
import type { AssistantAction, StoredCitation, StoredToolCall } from './assistant.types';
import { postProcess } from './postprocess';
import type { ToolContext, ToolOutcome } from './tools/assistant-tools.service';
import { TOOL_DECLARATIONS } from './tools/tool-declarations';

/** Decision §3: per user message at most 4 model requests, 8 tool executions and 120 s. */
export const TURN_LIMITS = { rounds: 4, executions: 8, deadlineMs: 120_000 } as const;
/** Tools whose success becomes the message's single `action` (plan §21d). */
const ACTION_TOOLS: ReadonlySet<string> = new Set(['draft_alert', 'screen_coins']);

/** A failed turn: the API code, and the reason behind it (a provider code such as `HTTP_429`, or `ROUNDS`, `DEADLINE`, `EMPTY`). */
export class TurnError extends AppError {
  constructor(
    code: Extract<ErrorCode, 'AI_UNAVAILABLE' | 'AI_BUDGET_EXHAUSTED' | 'ASSISTANT_OFF'>,
    readonly reason: string,
  ) {
    super(code);
  }
}

export type TurnDeps = {
  /** One model round (`AiService.chat`: reserves 1 unit of `llm:assistant`, waits in the queue's high lane). */
  chat(req: ChatRequest): Promise<ChatAnswer>;
  runTool(name: string, args: unknown, ctx: ToolContext): Promise<ToolOutcome>;
  now(): number;
};

export type TurnInput = {
  system: string;
  /** Earlier messages of the conversation as plain text, oldest first. */
  history: ChatContent[];
  text: string;
  locale: 'vi' | 'en';
  userId: number;
};

export type TurnResult = {
  text: string;
  /** The model's final text before post-processing (never stored or returned; the evaluation checks its citation markers). */
  raw: string;
  citations: StoredCitation[];
  toolCalls: StoredToolCall[];
  outcomes: ToolOutcome[];
  action: AssistantAction | null;
  dataAt: string | null;
  requests: number;
  tokensIn: number | null;
  tokensOut: number | null;
};

const sumOrNull = (a: number | null, b: number | null): number | null => (a === null && b === null ? null : (a ?? 0) + (b ?? 0));

/** Decision §7: AI off or budget 0 → ASSISTANT_OFF; budget used up → AI_BUDGET_EXHAUSTED; anything else → AI_UNAVAILABLE. */
function mapProviderError(e: unknown): TurnError {
  const code = errorCode(e);
  if (code === AI_OFF) return new TurnError('ASSISTANT_OFF', code);
  if (code === AI_BUDGET_EXHAUSTED) return new TurnError('AI_BUDGET_EXHAUSTED', code);
  return new TurnError('AI_UNAVAILABLE', code);
}

const refused = (name: string, args: unknown, code: string): ToolOutcome => ({
  name,
  args: args !== null && typeof args === 'object' && !Array.isArray(args) ? (args as Record<string, unknown>) : {},
  ok: false,
  code,
  response: { ok: false, code },
  at: null,
});

function actionOf(outcomes: ToolOutcome[]): AssistantAction | null {
  for (const o of outcomes) {
    if (!o.ok) continue;
    if (o.screen) return { type: 'screen', ...o.screen };
    if (o.draft) return { type: 'alert', symbol: o.draft.symbol, condition: o.draft.condition, targetPrice: o.draft.targetPrice, priceAtDraft: o.draft.currentPrice, status: 'pending', alertId: null };
  }
  return null;
}

/**
 * One user message through Gemini function calling (decision §3, plan §7). The model's own turn is sent back verbatim; the calls of
 * one turn run in order and are answered together. Nothing is stored here; any failure throws a `TurnError` and nothing is kept.
 */
export async function runTurn(deps: TurnDeps, input: TurnInput): Promise<TurnResult> {
  const deadline = deps.now() + TURN_LIMITS.deadlineMs;
  const contents: ChatContent[] = [...input.history, { role: 'user', parts: [{ text: input.text }] }];
  const ctx: ToolContext = { locale: input.locale, userText: input.text, userId: input.userId };
  const outcomes: ToolOutcome[] = [];
  const calledActions = new Set<string>();
  let actionDone = false;
  let executions = 0;
  let tokensIn: number | null = null;
  let tokensOut: number | null = null;

  for (let round = 1; round <= TURN_LIMITS.rounds; round++) {
    if (deps.now() >= deadline) throw new TurnError('AI_UNAVAILABLE', 'DEADLINE');
    let answer: ChatAnswer;
    try {
      answer = await deps.chat({ task: 'assistant', system: input.system, contents, tools: [...TOOL_DECLARATIONS], maxOutputTokens: ASSISTANT_MAX_OUTPUT_TOKENS, deadline });
    } catch (e) {
      if (e instanceof SourceError) throw mapProviderError(e);
      throw e;
    }
    tokensIn = sumOrNull(tokensIn, answer.usage.promptTokens);
    tokensOut = sumOrNull(tokensOut, answer.usage.outputTokens);
    const calls = answer.parts.filter(isFunctionCall);

    if (calls.length === 0) {
      const raw = answer.parts.filter(isText).filter((p) => p.thought !== true).map((p) => p.text).join('');
      const newsIds = new Set(outcomes.flatMap((o) => (o.ok ? (o.newsIds ?? []) : [])));
      const { text, citations } = postProcess(raw, newsIds);
      if (text === '') throw new TurnError('AI_UNAVAILABLE', 'EMPTY');
      const times = outcomes.filter((o) => o.ok && o.at !== null).map((o) => o.at as string);
      return {
        text,
        raw,
        citations,
        toolCalls: outcomes.map((o) => ({ name: o.name, args: o.args, ok: o.ok, ...(o.code === null ? {} : { code: o.code }) })),
        outcomes,
        action: actionOf(outcomes),
        dataAt: times.length === 0 ? null : times.reduce((a, b) => (Date.parse(b) < Date.parse(a) ? b : a)),
        requests: round,
        tokensIn,
        tokensOut,
      };
    }
    if (round === TURN_LIMITS.rounds) throw new TurnError('AI_UNAVAILABLE', 'ROUNDS');

    contents.push({ role: 'model', parts: answer.parts }); // verbatim: thoughtSignature and every other key go back unchanged
    const responses: FunctionResponsePart[] = [];
    for (const { functionCall: call } of calls) {
      let outcome: ToolOutcome;
      if (ACTION_TOOLS.has(call.name) && (actionDone || calledActions.has(call.name))) outcome = refused(call.name, call.args, 'ONE_PER_MESSAGE');
      else if (executions >= TURN_LIMITS.executions) outcome = refused(call.name, call.args, 'TOOL_LIMIT');
      else {
        executions += 1;
        outcome = await deps.runTool(call.name, call.args ?? {}, ctx);
      }
      if (ACTION_TOOLS.has(call.name)) calledActions.add(call.name);
      if (ACTION_TOOLS.has(call.name) && outcome.ok) actionDone = true;
      outcomes.push(outcome);
      responses.push({ functionResponse: { name: call.name, response: outcome.response, ...(call.id === undefined ? {} : { id: call.id }) } });
    }
    contents.push({ role: 'user', parts: responses });
  }
  throw new TurnError('AI_UNAVAILABLE', 'ROUNDS'); // not reached: the last round either answers or fails above
}
