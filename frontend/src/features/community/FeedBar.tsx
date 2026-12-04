import { useTranslation } from 'react-i18next';
import { Pill } from '../../shared/ui/Pill';
import { CoinChip } from './CoinChip';
import type { Sort } from './lib/feed';

type State = { sort: Sort; coin?: string };

/** Tabs and coin filter of `/ideas` and `/minds`. On a phone the tabs stay on one row (it scrolls by itself), the filter is below. */
export function FeedBar({ sorts, value, onChange }: { sorts: readonly Sort[]; value: State; onChange: (next: State) => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div role="tablist" aria-label={t('community.feed.label')} data-testid="feed-tabs" className="max-w-full min-w-0 overflow-x-auto">
        <div className="flex min-w-max gap-2">
          {sorts.map((sort) => (
            <Pill key={sort} active={value.sort === sort} testId={`feed-tab-${sort}`} onClick={() => onChange({ ...value, sort })}>
              {t(`community.feed.${sort}`)}
            </Pill>
          ))}
        </div>
      </div>
      <CoinChip id="coin" purpose="filter" value={value.coin} onChange={(coin) => onChange({ ...value, coin })} />
    </div>
  );
}
