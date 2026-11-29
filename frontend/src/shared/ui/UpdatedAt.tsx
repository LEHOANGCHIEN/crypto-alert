import { useTranslation } from 'react-i18next';
import { useHealth } from '../../features/catalog/queries';
import { useFormat } from '../format/useFormat';
import type { Health } from '../api/types';

type SourceName = keyof Health['sources'];

/**
 * "Updated HH:mm" note shown while a source is not `ok` but its cache is still served (`stale`, `budget_exhausted`):
 * the section keeps its values and tells how old they are (AC-SRC-01). Renders nothing for a healthy source.
 */
export function UpdatedAt({ source, className = '' }: { source: SourceName; className?: string }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const s = useHealth().data?.sources[source];
  if (!s || (s.status !== 'stale' && s.status !== 'budget_exhausted') || !s.lastSuccessAt) return null;
  return (
    <p data-testid={`updated-at-${source}`} data-status={s.status} className={`text-meta text-text-faint ${className}`}>
      {t('sources.updatedAt', { time: fmt.time(Date.parse(s.lastSuccessAt)).slice(0, 5) })}
    </p>
  );
}
