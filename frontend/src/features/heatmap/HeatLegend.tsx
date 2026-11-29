import { useTranslation } from 'react-i18next';
import { useFormat } from '../../shared/format/useFormat';
import { HEAT_BUCKETS, HEAT_THRESHOLDS, type HeatBucket } from './lib/heatmap';

const SWATCH: Record<HeatBucket, string> = {
  'down-3': 'bg-heat-down-3',
  'down-2': 'bg-heat-down-2',
  'down-1': 'bg-heat-down-1',
  neutral: 'bg-heat-neutral',
  'up-1': 'bg-heat-up-1',
  'up-2': 'bg-heat-up-2',
  'up-3': 'bg-heat-up-3',
};

/** Legend: one swatch per colour bucket with its range (AC-HEAT-01). */
export function HeatLegend() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const n = (v: number) => `${fmt.decimal(Math.abs(v), Number.isInteger(v) ? 0 : 1)}%`;
  const [a, b, c, d, e, f] = HEAT_THRESHOLDS;
  const labels: Record<HeatBucket, string> = {
    'down-3': `≤ −${n(a)}`,
    'down-2': `−${n(a)} … −${n(b)}`,
    'down-1': `−${n(b)} … −${n(c)}`,
    neutral: `±${n(d)}`,
    'up-1': `${n(d)} … ${n(e)}`,
    'up-2': `${n(e)} … ${n(f)}`,
    'up-3': `≥ ${n(f)}`,
  };
  return (
    <ul data-testid="heat-legend" aria-label={t('heatmap.legend')} className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {HEAT_BUCKETS.map((bucket) => (
        <li key={bucket} data-testid={`heat-legend-${bucket}`} className="flex items-center gap-1.5 text-meta text-text-muted">
          <span className={`h-3 w-5 rounded-chip ${SWATCH[bucket]}`} />
          {labels[bucket]}
        </li>
      ))}
    </ul>
  );
}
