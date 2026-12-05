import type { APIRequestContext } from '@playwright/test';

export type AiTask = 'news-enrich' | 'coin-translate' | 'moderate' | 'news-translate' | 'assistant' | 'screener-nl' | 'embed';
export type AiCalls = { counts: Record<AiTask, number>; payloads: { task: AiTask; input: string }[] };

async function post(request: APIRequestContext, path: string, data: object): Promise<void> {
  const res = await request.post(`/api/v1/test/${path}`, { data });
  if (!res.ok()) throw new Error(`${path} → HTTP ${res.status()}`);
}

/** What the mock LLM received since the last reset (API.md §3.8). */
export async function aiCalls(request: APIRequestContext): Promise<AiCalls> {
  const res = await request.get('/api/v1/test/ai/calls');
  if (!res.ok()) throw new Error(`ai/calls → HTTP ${res.status()}`);
  return ((await res.json()) as { data: AiCalls }).data;
}

export const setAiEnabled = (request: APIRequestContext, enabled: boolean) => post(request, 'ai/enabled', { enabled });
export const failNextAi = (request: APIRequestContext, task: AiTask, count: number, mode?: 'invalid-json' | 'error' | 'rate-limit' | 'unknown-coin' | 'too-long' | 'html' | 'link' | 'cut-off') =>
  post(request, 'ai/fail-next', { task, count, ...(mode ? { mode } : {}) });
export const setAiBudget = (request: APIRequestContext, key: 'llm:news-enrich' | 'llm:coin-translate' | 'llm:moderate' | 'llm:embed' | 'llm:search' | 'llm:news-translate' | 'llm:assistant' | 'llm:screener-nl', limit: number) => post(request, 'ai/budget', { key, limit });
export const setProfileDescription = (request: APIRequestContext, coingeckoId: string, description: string | null) => post(request, 'catalog/profile-description', { coingeckoId, description });
/** While held, the mock's assistant rounds wait (API.md §3.8, 7f): a message stays in progress without sleeps. */
export const holdAi = (request: APIRequestContext, hold: boolean) => post(request, 'ai/hold', { hold });
