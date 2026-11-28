import type { SourceName } from '../sources/source.types';

/** One scheduled refresh of a source cache (docs/DATA-SOURCES.md lists the names and schedules). */
export interface Job {
  /** Name used by POST /test/jobs/run and in logs. */
  readonly name: string;
  readonly intervalMs: number;
  /** The external source this job reports to; null for jobs that only use the Binance spot provider or the DB. */
  readonly source: SourceName | null;
  /** True when the cached data is older than `intervalMs` (or missing): decides the run at boot. */
  isStale(): Promise<boolean>;
  /** Fetches, stores, updates the source status. Handles its own source errors; unexpected ones are only logged. */
  run(): Promise<void>;
}
