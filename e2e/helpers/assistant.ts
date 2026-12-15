import { expect, type APIRequestContext, type APIResponse, type Page } from '@playwright/test';
import { aiCalls } from './ai';
import { withDb } from './community';

/** Assistant helpers (API.md §3.16, reviews/phase-7f-assistant.decision.md). */
export type ToolCall = { name: string; args: Record<string, unknown>; ok: boolean; code: string | null };
export type AssistantMessage = { id: number; role: 'user' | 'assistant'; text: string; toolCalls: ToolCall[]; citations: { n: number; news: { id: number } | null }[]; action: Record<string, unknown> | null };
export type SendResult = { conversation: { id: number; title: string }; userMessage: AssistantMessage; assistantMessage: AssistantMessage };

export const VI_ERRORS = {
  AI_UNAVAILABLE: 'Trợ lý tạm thời không trả lời được, vui lòng thử lại.',
  ALERT_LIMIT_REACHED: 'Bạn đã đạt tối đa 20 cảnh báo đang hoạt động.',
};

/** Opens the dock with the header button (site or chart shell) unless it is open already; waits for the chat. */
export async function openDock(page: Page): Promise<void> {
  const dock = page.getByTestId('assistant-dock');
  await expect(page.getByTestId('user-menu')).toBeAttached(); // auth known: a dock left open is rendered by now
  if (!(await dock.isVisible())) await page.getByTestId('assistant-button').click();
  await expect(dock).toBeVisible();
  // the status was read: the remaining count, or the off state (which shows no count)
  await expect(page.locator('[data-testid="assistant-off"], [data-testid="assistant-remaining"]:not(:empty)').first()).toBeVisible();
}

/** Types a message, sends it and waits for its answer (or for the error line). */
export async function ask(page: Page, text: string, expectAnswer = true): Promise<void> {
  const answers = page.getByTestId('assistant-message');
  const before = await answers.count();
  await page.getByTestId('assistant-input').fill(text);
  await page.getByTestId('assistant-send').click();
  if (expectAnswer) await expect(answers).toHaveCount(before + 1);
  else await expect(page.getByTestId('assistant-error')).toBeVisible();
  await expect(page.getByTestId('assistant-waiting')).toHaveCount(0);
}

/** The latest answer of the open chat. */
export const lastAnswer = (page: Page) => page.getByTestId('assistant-message').last();

/** Model rounds of the mock so far (`GET /test/ai/calls`). */
export const assistantRounds = async (request: APIRequestContext): Promise<number> => (await aiCalls(request)).counts.assistant;

/** Rows of the three assistant tables (decision §1: a failed message stores nothing). */
export const storedRows = (): Promise<{ conversations: number; messages: number }> =>
  withDb(async (db) => ({ conversations: await db.assistantConversation.count(), messages: await db.assistantMessage.count() }));

/** The error code of an answer that must have this status. */
export async function codeOf(res: APIResponse, status: number): Promise<string> {
  expect(res.status(), await res.text()).toBe(status);
  return ((await res.json()) as { error: { code: string } }).error.code;
}

/** `POST /test/assistant/seed`: `count` stored question/answer pairs created now (API.md §3.8). */
export async function seedMessages(request: APIRequestContext, email: string, count: number): Promise<void> {
  const res = await request.post('/api/v1/test/assistant/seed', { data: { email, count } });
  if (!res.ok()) throw new Error(`assistant/seed → HTTP ${res.status()} ${await res.text()}`);
}
