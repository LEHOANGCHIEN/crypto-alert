import { useSearchParams } from 'react-router-dom';
import type { Interval } from '../../shared/api/types';
import { useSettings } from '../../shared/settings/settings.store';
import { parseInterval } from './TimeframeBar';

/** Timeframe of the chart: `?tf=` in the URL wins, otherwise the default timeframe of Settings (AC-SET-05). */
export function useChartInterval(): Interval {
  const [params] = useSearchParams();
  const fallback = useSettings((s) => s.defaultInterval);
  return parseInterval(params.get('tf'), fallback);
}
