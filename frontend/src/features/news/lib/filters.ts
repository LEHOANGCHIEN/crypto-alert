import type { NewsSentiment } from '../../../shared/api/types';

export const SENTIMENTS: readonly NewsSentiment[] = ['positive', 'neutral', 'negative'];
export const QUERY_MIN = 2;
export const QUERY_MAX = 200;

/** Filters of `/news`, kept in the URL (AC-NEWS-02). */
export type NewsFilters = { coin?: string; sentiment?: NewsSentiment; source?: string; q?: string };

/** Anything that is not well-formed is ignored; an unknown but well-formed coin or source is answered by the backend. */
export function parseFilters(params: URLSearchParams): NewsFilters {
  const coin = params.get('coin')?.toUpperCase() ?? '';
  const sentiment = SENTIMENTS.find((s) => s === params.get('sentiment'));
  const source = params.get('source') ?? '';
  const q = (params.get('q') ?? '').trim();
  return {
    ...(/^[A-Z0-9]{2,20}$/.test(coin) ? { coin } : {}),
    ...(sentiment ? { sentiment } : {}),
    ...(/^[a-z0-9-]{1,40}$/.test(source) ? { source } : {}),
    ...(q.length >= QUERY_MIN && q.length <= QUERY_MAX ? { q } : {}),
  };
}

export function toParams(f: NewsFilters): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of ['coin', 'sentiment', 'source', 'q'] as const) {
    const value = f[key];
    if (value) params.set(key, value);
  }
  return params;
}

export const hasFilters = (f: NewsFilters): boolean => toParams(f).size > 0;
