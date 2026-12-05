import { Logger } from '@nestjs/common';
import { SourceError } from '../sources/source.types';
import { CUT_OFF, INVALID_RESPONSE, parseAnswerJson, parseLlmJson } from './llm-json';
import {
  EMBEDDING_DIMENSIONS,
  type ChatAnswer,
  type ChatPart,
  type ChatRequest,
  type EmbedKind,
  type GenerateRequest,
  type JsonSchema,
  type LlmProvider,
} from './llm-provider.interface';

export const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
/** Five long news cards are about 6,000 output tokens; a timeout would only send the same batch again. */
export const GEMINI_GENERATE_TIMEOUT_MS = 60_000;
export const GEMINI_EMBED_TIMEOUT_MS = 20_000;

type Fetch = typeof fetch;
type Part = { text?: unknown; thought?: boolean };
type GenerateAnswer = {
  candidates?: { finishReason?: string; content?: { parts?: Part[] } }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number; thoughtsTokenCount?: number };
};
/** One assistant round may wait for tools of earlier rounds; it never takes longer than this or the message's deadline. */
export const GEMINI_CHAT_TIMEOUT_MS = 60_000;
export const ASSISTANT_TEMPERATURE = 0.2;

/** Our lower-case schema → Gemini's `responseSchema` (upper-case types, every property required). */
export function toGeminiSchema(s: JsonSchema): Record<string, unknown> {
  switch (s.type) {
    case 'string':
      return s.enum ? { type: 'STRING', format: 'enum', enum: [...s.enum] } : { type: 'STRING' };
    case 'integer':
      return { type: 'INTEGER' };
    case 'array':
      return { type: 'ARRAY', items: toGeminiSchema(s.items) };
    case 'object': {
      const names = Object.keys(s.properties);
      return {
        type: 'OBJECT',
        properties: Object.fromEntries(names.map((n) => [n, toGeminiSchema(s.properties[n])])),
        required: s.required ? [...s.required] : names,
        propertyOrdering: names,
      };
    }
  }
}

/**
 * Google Gemini over REST (docs/AI.md §2, no SDK). Errors carry a short code only; the key travels in a header, never in a URL,
 * and neither prompts nor answers are logged (token counts are).
 */
export class GeminiProvider implements LlmProvider {
  readonly name = 'gemini' as const;
  private readonly log = new Logger('Gemini');

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly embedModel: string,
    private readonly fetchFn: Fetch = fetch,
  ) {}

  isEnabled(): boolean {
    return true;
  }

  async generateJson<T>(req: GenerateRequest): Promise<T> {
    const answer = await this.post<GenerateAnswer>(this.model, 'generateContent', GEMINI_GENERATE_TIMEOUT_MS, {
      systemInstruction: { parts: [{ text: req.system }] },
      contents: [{ role: 'user', parts: [{ text: req.input }] }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: req.maxOutputTokens,
        responseMimeType: 'application/json',
        responseSchema: toGeminiSchema(req.schema),
      },
    });
    const usage = answer.usageMetadata;
    if (usage) this.log.log(JSON.stringify({ task: req.task, promptTokens: usage.promptTokenCount ?? null, outputTokens: usage.candidatesTokenCount ?? null, totalTokens: usage.totalTokenCount ?? null }));
    // No candidate = the prompt was blocked; MAX_TOKENS = cut off; another finish reason = blocked: the text is not usable.
    const candidate = answer.candidates?.[0];
    if (candidate?.finishReason === 'MAX_TOKENS') throw new SourceError(CUT_OFF);
    if (candidate?.finishReason !== 'STOP') throw new SourceError(INVALID_RESPONSE);
    const text = (candidate.content?.parts ?? []).filter((p) => p.thought !== true && typeof p.text === 'string').map((p) => p.text as string).join('');
    return parseAnswerJson<T>(text);
  }

  /**
   * One round of function calling (reviews/phase-7f-assistant.decision.md §3). The model's parts are returned exactly as received
   * (every key kept, `thoughtSignature` included) so the caller can send them back unchanged in the next round.
   */
  async chat(req: ChatRequest): Promise<ChatAnswer> {
    const timeoutMs = Math.min(GEMINI_CHAT_TIMEOUT_MS, req.deadline - Date.now());
    if (timeoutMs <= 0) throw new SourceError('TIMEOUT');
    const answer = await this.post<GenerateAnswer>(this.model, 'generateContent', timeoutMs, {
      systemInstruction: { parts: [{ text: req.system }] },
      contents: req.contents,
      tools: [{ functionDeclarations: req.tools }],
      toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
      generationConfig: { temperature: ASSISTANT_TEMPERATURE, maxOutputTokens: req.maxOutputTokens },
    });
    const usage = answer.usageMetadata;
    if (usage) this.log.log(JSON.stringify({ task: req.task, promptTokens: usage.promptTokenCount ?? null, outputTokens: usage.candidatesTokenCount ?? null, thoughtsTokens: usage.thoughtsTokenCount ?? null }));
    const candidate = answer.candidates?.[0];
    if (candidate?.finishReason === 'MAX_TOKENS') throw new SourceError(CUT_OFF);
    if (candidate?.finishReason !== 'STOP') throw new SourceError(INVALID_RESPONSE); // blocked, MALFORMED_FUNCTION_CALL, no candidate
    const parts = candidate.content?.parts;
    if (!Array.isArray(parts) || parts.length === 0 || !parts.every((p) => typeof p === 'object' && p !== null)) throw new SourceError(INVALID_RESPONSE);
    return {
      parts: parts as unknown as ChatPart[],
      finishReason: candidate.finishReason,
      usage: { promptTokens: usage?.promptTokenCount ?? null, outputTokens: usage ? (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0) : null },
    };
  }

  async embed(texts: string[], kind: EmbedKind): Promise<number[][]> {
    const answer = await this.post<{ embeddings?: { values?: number[] }[] }>(this.embedModel, 'batchEmbedContents', GEMINI_EMBED_TIMEOUT_MS, {
      requests: texts.map((text) => ({
        model: `models/${this.embedModel}`,
        content: { parts: [{ text }] },
        taskType: kind === 'query' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT',
        outputDimensionality: EMBEDDING_DIMENSIONS,
      })),
    });
    return (answer.embeddings ?? []).map((e) => e.values ?? []);
  }

  private async post<T>(model: string, method: string, timeoutMs: number, body: unknown): Promise<T> {
    const res = await this.fetchFn(`${GEMINI_BASE_URL}/models/${encodeURIComponent(model)}:${method}`, {
      method: 'POST',
      headers: { 'x-goog-api-key': this.apiKey, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined); // the error body may repeat the prompt: never read it
      throw new SourceError(`HTTP_${res.status}`);
    }
    const parsed = parseLlmJson<T | null>(await res.text());
    if (typeof parsed !== 'object' || parsed === null) throw new SourceError(INVALID_RESPONSE);
    return parsed;
  }
}
