import { SourceError } from '../../../sources/source.types';
import type { FearGreedEntry, SentimentProvider } from '../../sentiment.types';

const URL = 'https://api.alternative.me/fng/';
const TIMEOUT_MS = 10_000;

/** `{ data: [{ value: "18", timestamp: "1700000000", … }] }`, newest first → ascending entries (invalid items are dropped). */
export function parseFearGreed(body: unknown): FearGreedEntry[] {
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) throw new SourceError('INVALID_RESPONSE');
  const byDay = new Map<string, number>();
  for (const item of data as { value?: unknown; timestamp?: unknown }[]) {
    const value = Number(item?.value);
    const ts = Number(item?.timestamp);
    if (!Number.isInteger(value) || value < 0 || value > 100 || !Number.isFinite(ts)) continue;
    byDay.set(new Date(ts * 1000).toISOString().slice(0, 10), value);
  }
  return [...byDay.entries()].map(([day, value]) => ({ day, value })).sort((a, b) => a.day.localeCompare(b.day));
}

/** alternative.me Fear & Greed (free, no key). Attribution is shown in the footer. */
export class AlternativeMeProvider implements SentimentProvider {
  readonly name = 'alternative-me' as const;

  async getFearGreed(limit: number): Promise<FearGreedEntry[]> {
    let res: Response;
    try {
      res = await fetch(`${URL}?limit=${limit}&format=json`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (e) {
      throw e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError') ? new SourceError('TIMEOUT') : new SourceError('NETWORK');
    }
    if (!res.ok) throw new SourceError(`HTTP_${res.status}`);
    try {
      return parseFearGreed(await res.json());
    } catch (e) {
      throw e instanceof SourceError ? e : new SourceError('INVALID_RESPONSE');
    }
  }
}
