import type { FearGreedClass } from '../../shared/api/types';

/** Needle angle of the gauge: 0 → 0° (left), 50 → 90°, 100 → 180° (right) (AC-OVW-07). */
export const gaugeAngle = (value: number): number => (Math.min(100, Math.max(0, value)) / 100) * 180;

/** Zones of the gauge (SPEC §4): upper bounds, same classes as the backend. */
export const GAUGE_ZONES: { cls: FearGreedClass; from: number; to: number }[] = [
  { cls: 'EXTREME_FEAR', from: 0, to: 25 },
  { cls: 'FEAR', from: 25, to: 47 },
  { cls: 'NEUTRAL', from: 47, to: 55 },
  { cls: 'GREED', from: 55, to: 76 },
  { cls: 'EXTREME_GREED', from: 76, to: 100 },
];
