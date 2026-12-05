import { Logger } from '@nestjs/common';
import { z } from 'zod';
import { validateEnv } from '../../config/env';
import type { PrismaCallCounterStore } from '../sources/call-counter.store';
import { SourceError } from '../sources/source.types';
import { TestResetRegistry } from '../sources/test-reset.registry';
import { createLlmProvider } from './ai.module';
import { aiFailure, AiService } from './ai.service';
import type { GenerateRequest, LlmProvider } from './llm-provider.interface';
import { MockLlmProvider } from './mock-llm.provider';

const config = (over: Record<string, string> = {}) => {
  const env = validateEnv({ DATABASE_URL: 'postgresql://x', JWT_ACCESS_SECRET: 'a'.repeat(32), AI_MIN_INTERVAL_MS: '0', AI_EMBED_MIN_INTERVAL_MS: '0', AI_BUDGET_COIN_TRANSLATE: '60', ...over });
  return { get: (k: keyof typeof env) => env[k] } as never;
};
const memoryCounters = () => {
  const rows = new Map<string, number>();
  return {
    rows,
    tryIncrement: async (key: string, _day: string, budget: number, amount = 1) => {
      const next = (rows.get(key) ?? 0) + amount;
      if (next > budget) return false;
      rows.set(key, next);
      return true;
    },
    get: async (key: string) => rows.get(key) ?? 0,
  };
};
const setup = (provider: LlmProvider, over: Record<string, string> = {}) => {
  const counters = memoryCounters();
  return { counters, ai: new AiService(provider, config(over), counters as unknown as PrismaCallCounterStore, new TestResetRegistry()) };
};
const REQ: GenerateRequest = { task: 'coin-translate', system: 's', input: '{"text":"Hello"}', schema: { type: 'object', properties: { text: { type: 'string' } } }, maxOutputTokens: 100 };
const SHAPE = z.object({ text: z.string() });

describe('AiService', () => {
  beforeEach(() => void jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it('counts one request per generation and one unit per embedded text, each under its own key', async () => {
    const { ai, counters } = setup(new MockLlmProvider());
    await expect(ai.generate(REQ, SHAPE)).resolves.toEqual({ text: '[vi] Hello' });
    await expect(ai.embed(['one', 'two', 'three'], 'document')).resolves.toHaveLength(3);
    await ai.embed(['query'], 'query');
    expect(Object.fromEntries(counters.rows)).toEqual({ 'llm:coin-translate': 1, 'llm:embed': 3, 'llm:search': 1 });
    expect(await ai.status()).toMatchObject({ provider: 'mock', status: 'ok', callsToday: 5, dailyBudget: 1280, lastErrorCode: null });
    expect((await ai.status()).lastSuccessAt).not.toBeNull();
  });

  it('a used-up budget makes no call and is shown in the status; a batch that does not fit is not counted at all', async () => {
    const mock = new MockLlmProvider();
    const { ai, counters } = setup(mock, { AI_BUDGET_COIN_TRANSLATE: '1', AI_BUDGET_EMBED: '4' });
    await ai.embed(['a1a', 'b2b', 'c3c'], 'document');
    await expect(ai.embed(['d4d', 'e5e'], 'document')).rejects.toMatchObject({ code: 'BUDGET_EXHAUSTED' });
    expect(counters.rows.get('llm:embed')).toBe(3);
    expect(await ai.remaining('llm:embed')).toBe(1);
    expect((await ai.status()).status).toBe('ok');
    await ai.generate(REQ, SHAPE);
    await expect(ai.generate(REQ, SHAPE)).rejects.toMatchObject({ code: 'BUDGET_EXHAUSTED' });
    expect(mock.calls().counts).toEqual({ 'news-enrich': 0, 'coin-translate': 1, moderate: 0, 'news-translate': 0, assistant: 0, 'screener-nl': 0, embed: 3 });
    expect((await ai.status()).status).toBe('budget_exhausted');
  });

  it('generateAll reserves the budget of every request before the first one; the first failure ends the run', async () => {
    const mock = new MockLlmProvider();
    const { ai, counters } = setup(mock, { AI_BUDGET_NEWS_TRANSLATE: '3' });
    const part = (html: string) => ({
      req: { task: 'news-translate' as const, system: 's', input: JSON.stringify({ html }), schema: { type: 'string' as const }, maxOutputTokens: 10 },
      validate: z.object({ html: z.string() }),
    });
    await expect(ai.generateAll([part('<p>a</p>'), part('<p>b</p>')])).resolves.toEqual([{ html: '<p>[vi] a</p>' }, { html: '<p>[vi] b</p>' }]);
    expect(counters.rows.get('llm:news-translate')).toBe(2);
    // 1 left, 2 needed: nothing is sent and nothing counted.
    await expect(ai.generateAll([part('<p>c</p>'), part('<p>d</p>')])).rejects.toMatchObject({ code: 'BUDGET_EXHAUSTED' });
    expect(counters.rows.get('llm:news-translate')).toBe(2);
    expect(mock.calls().counts['news-translate']).toBe(2);
    // A failure stops the run: the second request is never sent, its unit stays reserved.
    ai.overrideBudget('llm:news-translate', 10);
    mock.failNext('news-translate', 1, 'error');
    await expect(ai.generateAll([part('<p>e</p>'), part('<p>f</p>')])).rejects.toMatchObject({ code: 'HTTP_400' });
    expect(mock.calls().counts['news-translate']).toBe(3);
    expect(counters.rows.get('llm:news-translate')).toBe(4);
    await expect(ai.generateAll([part('<p>g</p>'), { ...part('<p>h</p>'), validate: z.object({ html: z.string().max(1) }) }])).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('a budget of 0 switches only its own task off: nothing is called or counted and the status stays ok', async () => {
    const mock = new MockLlmProvider();
    const { ai, counters } = setup(mock, { AI_BUDGET_COIN_TRANSLATE: '0', AI_BUDGET_SEARCH: '0' });
    expect(ai.isEnabled()).toBe(true);
    expect(ai.isEnabled('llm:coin-translate')).toBe(false);
    expect(ai.isEnabled('llm:moderate')).toBe(true);
    await expect(ai.generate(REQ, SHAPE)).rejects.toMatchObject({ code: 'AI_OFF' });
    await expect(ai.embed(['x'], 'query')).rejects.toMatchObject({ code: 'AI_OFF' });
    expect(counters.rows.size).toBe(0);
    expect(mock.calls().payloads).toEqual([]);
    expect((await ai.status()).status).toBe('ok');
    ai.overrideBudget('llm:coin-translate', 1);
    expect(ai.isEnabled('llm:coin-translate')).toBe(true);
    await ai.generate(REQ, SHAPE);
    expect((await ai.status()).status).toBe('budget_exhausted');
    ai.reset();
    expect(ai.isEnabled('llm:coin-translate')).toBe(false);
  });

  it('off: nothing is counted or called', async () => {
    const { ai, counters } = setup(createLlmProvider(config()));
    await expect(ai.generate(REQ, SHAPE)).rejects.toMatchObject({ code: 'AI_OFF' });
    await expect(ai.embed(['x'], 'query')).rejects.toMatchObject({ code: 'AI_OFF' });
    expect(counters.rows.size).toBe(0);
    expect(await ai.status()).toMatchObject({ provider: 'off', status: 'unconfigured' });
  });

  it('an answer of the wrong shape is INVALID_RESPONSE; the status recovers with the next good call', async () => {
    const provider: LlmProvider = { name: 'mock', isEnabled: () => true, generateJson: jest.fn().mockResolvedValueOnce({ text: 5 }).mockResolvedValue({ text: 'ok' }), embed: jest.fn(), chat: jest.fn() };
    const { ai } = setup(provider);
    await expect(ai.generate(REQ, SHAPE)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
    expect(await ai.status()).toMatchObject({ status: 'unavailable', lastErrorCode: 'INVALID_RESPONSE' });
    await ai.generate(REQ, SHAPE);
    expect(await ai.status()).toMatchObject({ status: 'ok', lastErrorCode: null });
  });

  it.each([
    ['too few vectors', [new Array(768).fill(0.1)]],
    ['wrong dimension', [new Array(767).fill(0.1), new Array(768).fill(0.1)]],
    ['not a number', [new Array(768).fill(0.1), [...new Array(767).fill(0.1), Number.NaN]]],
    ['all zero', [new Array(768).fill(0.1), new Array(768).fill(0)]],
  ])('embeddings with %s are refused', async (_name, vectors) => {
    const provider: LlmProvider = { name: 'mock', isEnabled: () => true, generateJson: jest.fn(), embed: async () => vectors, chat: jest.fn() };
    await expect(setup(provider).ai.embed(['a', 'b'], 'document')).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('thrown timeouts and network errors become short codes', async () => {
    const embed = jest.fn().mockRejectedValueOnce(Object.assign(new Error('t'), { name: 'TimeoutError' })).mockRejectedValueOnce(new TypeError('fetch failed'));
    const { ai } = setup({ name: 'mock', isEnabled: () => true, generateJson: jest.fn(), embed, chat: jest.fn() });
    await expect(ai.embed(['a'], 'query')).rejects.toMatchObject({ code: 'TIMEOUT' });
    await expect(ai.embed(['a'], 'query')).rejects.toMatchObject({ code: 'NETWORK' });
  });

  it('outages stop the run, unusable answers belong to the item', () => {
    for (const code of ['HTTP_429', 'HTTP_401', 'HTTP_403', 'HTTP_404', 'HTTP_500', 'HTTP_503', 'TIMEOUT', 'NETWORK', 'AI_OFF', 'BUDGET_EXHAUSTED']) expect(aiFailure(new SourceError(code))).toEqual({ code, kind: 'stop' });
    for (const code of ['HTTP_400', 'INVALID_RESPONSE']) expect(aiFailure(new SourceError(code))).toEqual({ code, kind: 'answer' });
  });
});

describe('createLlmProvider', () => {
  afterEach(() => jest.restoreAllMocks());
  it('gemini with a key → gemini; with an empty key → off and exactly one warning; off and mock as configured', () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    expect(createLlmProvider(config({ LLM_PROVIDER: 'gemini', GEMINI_API_KEY: 'test-key' })).name).toBe('gemini');
    expect(createLlmProvider(config({ LLM_PROVIDER: 'mock' })).name).toBe('mock');
    expect(createLlmProvider(config()).name).toBe('off');
    expect(warn).not.toHaveBeenCalled();
    expect(createLlmProvider(config({ LLM_PROVIDER: 'gemini', GEMINI_API_KEY: ' ' })).name).toBe('off');
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
