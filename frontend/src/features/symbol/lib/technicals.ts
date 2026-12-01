import type { TechnicalsInterval } from '../../../shared/api/types';

/** Interval pills of the technicals summary and tab (AC-SYM-02/03): 1h / 4h / 1D / 1W, default 1D. */
export const TECH_INTERVALS: { id: TechnicalsInterval; label: string }[] = [
  { id: '1h', label: '1h' },
  { id: '4h', label: '4h' },
  { id: '1d', label: '1D' },
  { id: '1w', label: '1W' },
];
export const DEFAULT_TECH_INTERVAL: TechnicalsInterval = '1d';
