import { useTranslation } from 'react-i18next';
import type { Interval } from '../../shared/api/types';

export const INTERVALS: Interval[] = ['1m', '5m', '15m', '1h', '4h', '1d'];
export const DEFAULT_INTERVAL: Interval = '1h';

/** `?tf=` value if valid, else the fallback (the account's default timeframe, Settings → Chart). */
export function parseInterval(value: string | null, fallback: Interval = DEFAULT_INTERVAL): Interval {
  return INTERVALS.includes(value as Interval) ? (value as Interval) : fallback;
}

export function TimeframeBar({ active, onChange }: { active: Interval; onChange: (i: Interval) => void }) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={t('chart.timeframes')} className="flex gap-1">
      {INTERVALS.map((i) => (
        <button
          key={i}
          type="button"
          data-testid={`tf-${i}`}
          aria-pressed={active === i}
          onClick={() => onChange(i)}
          className={`h-7 rounded-chip px-2 font-mono text-row font-medium ${active === i ? 'bg-surface-3 text-text' : 'text-text-muted hover:bg-surface-2'}`}
        >
          {i}
        </button>
      ))}
    </div>
  );
}
