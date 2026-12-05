import type { Filters } from '../screener/screener-query';
import type { NewsItem } from '../news/news.service';
import type { ScreenRow } from './tools/assistant-tools.service';

/** Decision §1: limits of the stored texts. */
export const USER_TEXT_MAX = 1000;
export const ANSWER_TEXT_MAX = 6000;
export const TITLE_MAX = 80;
/** Decision §1: at most 50 conversations per user; the 51st deletes the least recently updated one. */
export const CONVERSATIONS_PER_USER = 50;
/** Decision §4: the last 10 stored messages go to the model as context. */
export const HISTORY_MESSAGES = 10;

/** `assistant_messages.tool_calls` item (args as validated). */
export type StoredToolCall = { name: string; args: Record<string, unknown>; ok: boolean; code?: string };
/** `assistant_messages.citations` item. */
export type StoredCitation = { n: number; newsId: number };

/** API.md §2 `AlertDraftAction`. */
export type AlertDraftAction = {
  type: 'alert';
  symbol: string;
  condition: 'ABOVE' | 'BELOW';
  targetPrice: number;
  priceAtDraft: number;
  status: 'pending' | 'created' | 'dismissed';
  alertId: number | null;
};
/** API.md §2 `ScreenAction` (rows: a snapshot at answer time, ≤ 10). */
export type ScreenAction = { type: 'screen'; filters: Filters; sort: string; dir: 'asc' | 'desc'; total: number; rows: ScreenRow[] };
export type AssistantAction = AlertDraftAction | ScreenAction;

/** API.md §2 `ConversationCard`. */
export type ConversationCard = { id: number; title: string; updatedAt: string };
/** API.md §2 `AssistantMessage`. */
export type AssistantMessageView = {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  toolCalls: { name: string; args: Record<string, unknown>; ok: boolean; code: string | null }[];
  citations: { n: number; news: NewsItem | null }[];
  action: AssistantAction | null;
  dataAt: string | null;
  createdAt: string;
};
export type ConversationView = { id: number; title: string; messages: AssistantMessageView[] };
export type AssistantStatus = { enabled: boolean; remainingToday: number };
