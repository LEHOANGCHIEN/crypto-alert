import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { runJob } from './markets';

export type Fixture = { source: string; minutesAgo: number; title: string; link: string; summary: string };
export type FeedItem = { title: string; link: string; description?: string; /** HTML of `content:encoded`. */ content?: string; publishedAt?: string | null };
export const FEEDS = { coindesk: 'CoinDesk', decrypt: 'Decrypt', theblock: 'The Block' } as const;
export type FeedId = keyof typeof FEEDS;

/** The 48 items of the mock feeds, newest first. */
export const FIXTURES: Fixture[] = Object.entries(
  JSON.parse(readFileSync(join(__dirname, '../../backend/src/modules/news/providers/mock/fixtures/feeds.json'), 'utf8')) as Record<string, Omit<Fixture, 'source'>[]>,
)
  .flatMap(([source, items]) => items.map((i) => ({ ...i, source })))
  .sort((a, b) => a.minutesAgo - b.minutesAgo);

/** Order by similarity to this query (and to the first article), proven by the backend unit test `mock-news.provider.spec.ts`. */
export const SIMILAR_QUERY = 'solana firedancer validator client';
export const SIMILAR = [
  'Solana Firedancer validator client goes live on mainnet',
  'Second Solana validator client Firedancer passes its first week on mainnet',
  'Solana validators vote on faster blocks for the Firedancer client',
  'Firedancer client wins a share of Solana block production',
  'Solana funds prepare staking rewards for investors',
];

/** Ingests the mock feeds, looks for the full texts (the fixtures have none), enriches every article (20 per run) and embeds all of them. */
export async function prepareNews(request: APIRequestContext): Promise<void> {
  await runJob(request, 'news-ingest');
  for (let i = 0; i < 3; i++) await runJob(request, 'news-content');
  for (let i = 0; i < 3; i++) await runJob(request, 'ai-news-enrich');
  await runJob(request, 'ai-embed');
}

export async function setFeed(request: APIRequestContext, source: FeedId, items: FeedItem[], error?: string): Promise<void> {
  const res = await request.post('/api/v1/test/news/feed', { data: { source, items, ...(error ? { error } : {}) } });
  if (!res.ok()) throw new Error(`news/feed → HTTP ${res.status()}`);
}

export const minutesAgo = (n: number): string => new Date(Date.now() - n * 60_000).toISOString();

export const newsRows = (root: Page | Locator): Locator => root.locator('[data-testid^="news-item-"]');

/** Waits for exactly `count` rows and returns their article ids in page order. */
export async function rowIds(root: Page | Locator, count: number): Promise<number[]> {
  await expect(newsRows(root)).toHaveCount(count);
  return (await newsRows(root).evaluateAll((els) => els.map((e) => e.getAttribute('data-testid') ?? ''))).map((id) => Number(id.replace('news-item-', '')));
}
