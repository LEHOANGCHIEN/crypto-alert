import { useTranslation } from 'react-i18next';
import type { TechnicalsInterval } from '../../shared/api/types';
import { Pill } from '../../shared/ui/Pill';
import { TECH_INTERVALS } from './lib/technicals';

/** 1h / 4h / 1D / 1W pills: each selection loads `GET /symbols/:symbol/technicals?interval=`. */
export function IntervalPills({ value, onChange, testId }: { value: TechnicalsInterval; onChange: (v: TechnicalsInterval) => void; testId: string }) {
  const { t } = useTranslation();
  return (
    <div role="tablist" aria-label={t('symbol.technicals.interval')} className="flex gap-2">
      {TECH_INTERVALS.map((i) => (
        <Pill key={i.id} testId={`${testId}-${i.id}`} active={value === i.id} onClick={() => onChange(i.id)}>
          {i.label}
        </Pill>
      ))}
    </div>
  );
}
