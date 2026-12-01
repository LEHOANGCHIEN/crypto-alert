import { useFormat } from '../../../shared/format/useFormat';
import type { LiquidationPoint, SeriesPoint } from '../../../shared/api/types';
import { barBox } from '../lib/series';

const W = 240;
const H = 80;

/** Bars of a daily series colored by sign (funding rate): positive = accent, negative = warning (green/red stay reserved for price direction). */
export function SignBars({ points, testId, label }: { points: SeriesPoint[]; testId: string; label: string }) {
  const fmt = useFormat();
  const values = points.map((p) => p.value);
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const slot = W / Math.max(values.length, 1);
  return (
    <svg data-testid={testId} data-points={values.length} data-values={JSON.stringify(values)} role="img" aria-label={label} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-24 w-full">
      {points.map((p, i) => {
        const { y, h } = barBox(p.value, min, max, H);
        return (
          <rect key={p.t} data-testid={`${testId}-bar-${i}`} data-sign={p.value > 0 ? 'positive' : p.value < 0 ? 'negative' : 'zero'} x={i * slot + slot * 0.15} y={y} width={slot * 0.7} height={Math.max(h, 0.5)} className={p.value < 0 ? 'fill-warning' : 'fill-accent'}>
            <title>{`${fmt.date(p.t)}: ${fmt.funding(p.value)}`}</title>
          </rect>
        );
      })}
    </svg>
  );
}

/** Long / short liquidation bars per bucket (hourly or daily): long = accent, short = warning. */
export function LiquidationBars({ points, testId, label, bucketLabel }: { points: LiquidationPoint[]; testId: string; label: string; bucketLabel: (t: number) => string }) {
  const fmt = useFormat();
  const max = Math.max(1, ...points.flatMap((p) => [p.longUsd, p.shortUsd]));
  const slot = W / Math.max(points.length, 1);
  return (
    <svg
      data-testid={testId}
      data-points={points.length}
      data-long={JSON.stringify(points.map((p) => p.longUsd))}
      data-short={JSON.stringify(points.map((p) => p.shortUsd))}
      role="img"
      aria-label={label}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className="h-24 w-full"
    >
      {points.map((p, i) => {
        const long = barBox(p.longUsd, 0, max, H);
        const short = barBox(p.shortUsd, 0, max, H);
        return (
          <g key={p.t}>
            <rect data-testid={`${testId}-long-${i}`} x={i * slot + slot * 0.1} y={long.y} width={slot * 0.38} height={Math.max(long.h, 0.5)} className="fill-accent">
              <title>{`${bucketLabel(p.t)}: ${fmt.usd(p.longUsd)}`}</title>
            </rect>
            <rect data-testid={`${testId}-short-${i}`} x={i * slot + slot * 0.52} y={short.y} width={slot * 0.38} height={Math.max(short.h, 0.5)} className="fill-warning">
              <title>{`${bucketLabel(p.t)}: ${fmt.usd(p.shortUsd)}`}</title>
            </rect>
          </g>
        );
      })}
    </svg>
  );
}
