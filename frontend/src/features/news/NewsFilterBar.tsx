import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { NewsSentiment } from '../../shared/api/types';
import { coinName } from '../../shared/market/coin-names';
import { useSymbols } from '../../shared/market/queries';
import { FilterChip } from '../../shared/ui/FilterChip';
import { SENTIMENTS, type NewsFilters } from './lib/filters';
import { useNewsSources } from './queries';

/** Coin, sentiment and source chips of `/news`. */
export function NewsFilterBar({ filters, onChange }: { filters: NewsFilters; onChange: (next: NewsFilters) => void }) {
  const { t } = useTranslation();
  const symbols = useSymbols();
  const sources = useNewsSources();
  const coins = useMemo(() => {
    const all = (symbols.data ?? []).map((s) => ({ id: s.symbol, label: s.baseAsset, hint: coinName(s.baseAsset) }));
    const { coin } = filters;
    return coin && !all.some((o) => o.id === coin) ? [{ id: coin, label: coin.replace(/USDT$/, '') }, ...all] : all; // still loading or unknown: the chip keeps its value
  }, [symbols.data, filters]);
  return (
    <div role="group" aria-label={t('news.filter.label')} data-testid="news-filters" className="flex flex-wrap gap-2">
      <FilterChip
        id="coin"
        title={t('news.filter.coin')}
        search={{ placeholder: t('news.filter.coinSearch'), empty: t('news.filter.coinEmpty') }}
        options={coins}
        value={filters.coin}
        onChange={(coin) => onChange({ ...filters, coin })}
      />
      <FilterChip
        id="sentiment"
        title={t('news.filter.sentiment')}
        options={SENTIMENTS.map((s) => ({ id: s, label: t(`news.sentiment.${s}`) }))}
        value={filters.sentiment}
        onChange={(s) => onChange({ ...filters, sentiment: s as NewsSentiment | undefined })}
      />
      <FilterChip id="source" title={t('news.filter.source')} options={(sources.data ?? []).map((s) => ({ id: s.id, label: s.name }))} value={filters.source} onChange={(source) => onChange({ ...filters, source })} />
    </div>
  );
}
