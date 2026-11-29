import type { SeriesPoint } from '../../../shared/api/types';
import { sparklinePoints } from '../../../shared/ui/Sparkline';

const W = 240;
const H = 64;

/** Line of a daily series (open interest, long/short ratio): accent stroke, no direction colors (values are not prices). */
export function SeriesLine({ points, testId, label, height = 'h-16' }: { points: SeriesPoint[]; testId: string; label: string; height?: string }) {
  const values = points.map((p) => p.value);
  const line = sparklinePoints(values, W, H);
  return (
    <svg
      data-testid={testId}
      data-points={values.length}
      data-values={JSON.stringify(values)}
      role="img"
      aria-label={label}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className={`w-full ${height} text-accent`}
    >
      {line && <polyline points={line} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}
