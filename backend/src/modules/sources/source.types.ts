/** The market-wide sources of Phase 7b and the news feeds of Phase 7d (docs/DATA-SOURCES.md). */
export const SOURCE_NAMES = ['catalog', 'derivatives', 'sentiment', 'news'] as const;
export type SourceName = (typeof SOURCE_NAMES)[number];

export type SourceStatusValue = 'ok' | 'starting' | 'stale' | 'unavailable' | 'unconfigured' | 'budget_exhausted';

/** API.md §2 SourceStatus. */
export type SourceStatus = {
  provider: string;
  status: SourceStatusValue;
  lastSuccessAt: string | null;
  lastErrorCode: string | null;
};

/** A failed call to an external source; `code` is what `/health` keeps (`HTTP_451`, `HTTP_429`, `TIMEOUT`, …). */
export class SourceError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'SourceError';
  }
}

/** Short error code of any thrown value, for `lastErrorCode`. */
export function errorCode(e: unknown): string {
  if (e instanceof SourceError) return e.code;
  if (e instanceof Error) {
    if (e.name === 'TimeoutError' || e.name === 'AbortError') return 'TIMEOUT';
    if (/^HTTP_\d{3}$/.test(e.message)) return e.message;
  }
  return 'NETWORK';
}
