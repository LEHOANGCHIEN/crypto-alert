import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MockSourceControl } from '../../../sources/mock-source-control';
import type { FearGreedEntry, SentimentProvider } from '../../sentiment.types';

const DAY_MS = 86_400_000;

/** 60 deterministic daily values (fixtures/fear-greed.json, oldest first); the last one is today (UTC). */
export class MockSentimentProvider implements SentimentProvider {
  readonly name = 'mock' as const;
  private readonly values: number[] = (JSON.parse(readFileSync(join(__dirname, 'fixtures', 'fear-greed.json'), 'utf8')) as { values: number[] }).values;

  constructor(private readonly control: MockSourceControl) {}

  async getFearGreed(limit: number): Promise<FearGreedEntry[]> {
    this.control.assertWorking('sentiment');
    const today = Math.floor(Date.now() / DAY_MS) * DAY_MS;
    return this.values.slice(-limit).map((value, i, arr) => ({ day: new Date(today - (arr.length - 1 - i) * DAY_MS).toISOString().slice(0, 10), value }));
  }
}
