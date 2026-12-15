import { Logger } from '@nestjs/common';
import { GEMINI_CHAT_TIMEOUT_MS, GEMINI_EMBED_TIMEOUT_MS, GEMINI_GENERATE_TIMEOUT_MS, GeminiProvider, toGeminiSchema } from './gemini.provider';
import type { ChatContent, ChatRequest, GenerateRequest, ToolDeclaration } from './llm-provider.interface';

const REQ: GenerateRequest = {
  task: 'news-enrich',
  system: 'SYSTEM PROMPT',
  input: '[{"id":1}]',
  schema: { type: 'object', properties: { items: { type: 'array', items: { type: 'object', properties: { id: { type: 'integer' }, mood: { type: 'string', enum: ['A', 'B'] }, text: { type: 'string' } } } } } },
  maxOutputTokens: 1000,
};

type Call = { url: string; init: RequestInit };
const setup = (status: number, body: unknown) => {
  const calls: Call[] = [];
  const fake = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { calls, provider: new GeminiProvider('test-key', 'gen-model', 'embed-model', fake) };
};
const answer = (text: string, extra: object = {}) => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] }, ...extra }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 } });

describe('GeminiProvider', () => {
  let logged: string[];
  beforeEach(() => {
    logged = [];
    jest.spyOn(Logger.prototype, 'log').mockImplementation((m: unknown) => void logged.push(String(m)));
  });
  afterEach(() => jest.restoreAllMocks());

  it('generateJson posts the documented request: key in the header, JSON answer schema, temperature 0.2, timeouts', async () => {
    const { calls, provider } = setup(200, answer('{"items":[{"id":1}]}'));
    await expect(provider.generateJson(REQ)).resolves.toEqual({ items: [{ id: 1 }] });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gen-model:generateContent');
    expect(calls[0].url).not.toContain('test-key');
    expect(calls[0].init.method).toBe('POST');
    expect(calls[0].init.headers).toEqual({ 'x-goog-api-key': 'test-key', 'content-type': 'application/json' });
    expect(calls[0].init.signal).toBeInstanceOf(AbortSignal);
    expect([GEMINI_GENERATE_TIMEOUT_MS, GEMINI_EMBED_TIMEOUT_MS]).toEqual([60_000, 20_000]);
    expect(JSON.parse(calls[0].init.body as string)).toEqual({
      systemInstruction: { parts: [{ text: 'SYSTEM PROMPT' }] },
      contents: [{ role: 'user', parts: [{ text: '[{"id":1}]' }] }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 1000,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            items: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: { id: { type: 'INTEGER' }, mood: { type: 'STRING', format: 'enum', enum: ['A', 'B'] }, text: { type: 'STRING' } },
                required: ['id', 'mood', 'text'],
                propertyOrdering: ['id', 'mood', 'text'],
              },
            },
          },
          required: ['items'],
          propertyOrdering: ['items'],
        },
      },
    });
  });

  it('joins the text parts and skips thoughts', async () => {
    const { provider } = setup(200, { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'thinking…', thought: true }, { text: '{"a":' }, { text: '1}' }] } }] });
    await expect(provider.generateJson(REQ)).resolves.toEqual({ a: 1 });
  });

  it('logs token counts only: never the key, the prompt or the answer', async () => {
    const { provider } = setup(200, answer('{"secret":"ANSWER"}'));
    await provider.generateJson(REQ);
    expect(logged).toEqual(['{"task":"news-enrich","promptTokens":10,"outputTokens":5,"totalTokens":15}']);
  });

  it.each([
    ['cut off', { candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{"a":1}' }] } }] }, 'CUT_OFF'],
    ['not JSON', answer('Sorry, I cannot'), 'INVALID_JSON'],
    ['empty text', answer(''), 'INVALID_JSON'],
    ['half an answer', answer('{"items": [{"id": 1'), 'INVALID_JSON'],
  ])('%s → %s (news-ai-fixes §2)', async (_name, body, code) => {
    await expect(setup(200, body).provider.generateJson(REQ)).rejects.toMatchObject({ code });
  });

  it.each([
    ['blocked prompt (no candidate)', { promptFeedback: { blockReason: 'SAFETY' } }],
    ['blocked answer', { candidates: [{ finishReason: 'SAFETY', content: { parts: [{ text: '{"a":1}' }] } }] }],
    ['body is not JSON', '<html>'],
    ['body is null', 'null'],
  ])('%s → INVALID_RESPONSE', async (_name, body) => {
    await expect(setup(200, body).provider.generateJson(REQ)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it.each([400, 401, 403, 429, 500, 503])('HTTP %i → a short code without the body', async (status) => {
    const err = await setup(status, { error: { message: 'key test-key is bad' } }).provider.generateJson(REQ).catch((e: Error) => e);
    expect(err).toMatchObject({ code: `HTTP_${status}`, message: `HTTP_${status}` });
  });

  it('a timeout or network failure propagates (AiService records TIMEOUT / NETWORK)', async () => {
    const fake = (async () => {
      throw new DOMException('timeout', 'TimeoutError');
    }) as unknown as typeof fetch;
    await expect(new GeminiProvider('test-key', 'm', 'e', fake).generateJson(REQ)).rejects.toThrow('timeout');
  });

  it.each([
    ['document', 'RETRIEVAL_DOCUMENT'],
    ['query', 'RETRIEVAL_QUERY'],
  ] as const)('embed (%s) posts one batch with 768 dimensions and task type %s', async (kind, taskType) => {
    const { calls, provider } = setup(200, { embeddings: [{ values: [1, 2] }, { values: [3, 4] }] });
    await expect(provider.embed(['one', 'two'], kind)).resolves.toEqual([[1, 2], [3, 4]]);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://generativelanguage.googleapis.com/v1beta/models/embed-model:batchEmbedContents');
    expect(JSON.parse(calls[0].init.body as string)).toEqual({
      requests: ['one', 'two'].map((text) => ({ model: 'models/embed-model', content: { parts: [{ text }] }, taskType, outputDimensionality: 768 })),
    });
  });
  describe('chat (function calling, reviews/phase-7f-assistant.decision.md §3)', () => {
    const TOOLS: ToolDeclaration[] = [
      { name: 'get_market_snapshot', description: 'Prices', parameters: { type: 'OBJECT', properties: { symbols: { type: 'ARRAY', items: { type: 'STRING' }, minItems: 1, maxItems: 5 } }, required: ['symbols'] } },
      { name: 'get_market_overview', description: 'Overview' },
    ];
    const USER: ChatContent = { role: 'user', parts: [{ text: 'Giá BTC hiện tại thế nào?' }] };
    const chatReq = (contents: ChatContent[]): ChatRequest => ({ task: 'assistant', system: 'SYSTEM', contents, tools: TOOLS, maxOutputTokens: 2048, deadline: Date.now() + 120_000 });
    /** What Gemini 3 returns for a function call: the signature sits next to `functionCall`, plus a key we do not know. */
    const MODEL_PARTS = [{ functionCall: { name: 'get_market_snapshot', args: { symbols: ['BTC'] }, id: 'call-1' }, thoughtSignature: 'CiQBVKhc+/sig==', futureKey: { x: 1 } }];

    it('round 1 posts tools, AUTO mode, temperature 0.2 and 2048 output tokens; the model parts come back verbatim', async () => {
      const { calls, provider } = setup(200, { candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: MODEL_PARTS } }], usageMetadata: { promptTokenCount: 1830, candidatesTokenCount: 14, thoughtsTokenCount: 6 } });
      const answer = await provider.chat(chatReq([USER]));
      expect(answer).toEqual({ parts: MODEL_PARTS, finishReason: 'STOP', usage: { promptTokens: 1830, outputTokens: 20 } });
      expect(calls[0].url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gen-model:generateContent');
      expect(calls[0].init.headers).toEqual({ 'x-goog-api-key': 'test-key', 'content-type': 'application/json' });
      expect(JSON.parse(calls[0].init.body as string)).toEqual({
        systemInstruction: { parts: [{ text: 'SYSTEM' }] },
        contents: [USER],
        tools: [{ functionDeclarations: TOOLS }],
        toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
        generationConfig: { temperature: 0.2, maxOutputTokens: 2048 },
      });
      expect(JSON.parse(calls[0].init.body as string).tools[0].functionDeclarations[1]).not.toHaveProperty('parameters');
    });

    it('round 2 sends the model turn unchanged (thoughtSignature, id, unknown keys) and the function responses with the same id', async () => {
      const first = setup(200, { candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: MODEL_PARTS } }] });
      const { parts } = await first.provider.chat(chatReq([USER]));
      const round2: ChatContent[] = [
        USER,
        { role: 'model', parts },
        { role: 'user', parts: [{ functionResponse: { name: 'get_market_snapshot', id: 'call-1', response: { at: '2026-12-05T00:00:00.000Z', items: [] } } }] },
      ];
      const second = setup(200, answer('Giá BTC là **61.234,5** USDT.'));
      await expect(second.provider.chat(chatReq(round2))).resolves.toMatchObject({ parts: [{ text: 'Giá BTC là **61.234,5** USDT.' }] });
      const sent = JSON.parse(second.calls[0].init.body as string) as { contents: ChatContent[] };
      expect(sent.contents[1]).toEqual({ role: 'model', parts: MODEL_PARTS });
      expect(JSON.stringify(sent.contents[1])).toContain('"thoughtSignature":"CiQBVKhc+/sig=="');
      expect(sent.contents[2]).toEqual(round2[2]);
    });

    it.each([
      ['cut off', { candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: 'a' }] } }] }, 'CUT_OFF'],
      ['malformed call', { candidates: [{ finishReason: 'MALFORMED_FUNCTION_CALL', content: { parts: [] } }] }, 'INVALID_RESPONSE'],
      ['blocked', { promptFeedback: { blockReason: 'SAFETY' } }, 'INVALID_RESPONSE'],
      ['no parts', { candidates: [{ finishReason: 'STOP', content: { parts: [] } }] }, 'INVALID_RESPONSE'],
    ])('%s → %s', async (_name, body, code) => {
      await expect(setup(200, body).provider.chat(chatReq([USER]))).rejects.toMatchObject({ code });
    });

    it('never waits past the deadline: a passed deadline is TIMEOUT without a request; the timeout is at most 60 s', async () => {
      const { calls, provider } = setup(200, answer('x'));
      await expect(provider.chat({ ...chatReq([USER]), deadline: Date.now() - 1 })).rejects.toMatchObject({ code: 'TIMEOUT' });
      expect(calls).toHaveLength(0);
      expect(GEMINI_CHAT_TIMEOUT_MS).toBe(60_000);
    });

    it('logs token counts only', async () => {
      const { provider } = setup(200, answer('SECRET ANSWER'));
      await provider.chat(chatReq([USER]));
      expect(logged.join('\n')).not.toMatch(/SECRET|Giá BTC|SYSTEM|test-key/);
    });
  });

  it('an object schema with `required` keeps the other properties optional (screener-nl)', () => {
    expect(toGeminiSchema({ type: 'object', properties: { cap: { type: 'string', enum: ['gt10b'] }, rsi: { type: 'string' } }, required: [] })).toEqual({
      type: 'OBJECT',
      properties: { cap: { type: 'STRING', format: 'enum', enum: ['gt10b'] }, rsi: { type: 'STRING' } },
      required: [],
      propertyOrdering: ['cap', 'rsi'],
    });
  });
});
