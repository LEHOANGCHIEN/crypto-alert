import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { coinName } from '../../shared/market/coin-names';
import { useSymbols } from '../../shared/market/queries';
import { FilterChip } from '../../shared/ui/FilterChip';

/** Searchable coin choice: filter of the feeds and coin of a new mind. */
export function CoinChip({ id, value, onChange }: { id: string; value: string | undefined; onChange: (symbol: string | undefined) => void }) {
  const { t } = useTranslation();
  const symbols = useSymbols();
  const coins = useMemo(() => {
    const all = (symbols.data ?? []).map((s) => ({ id: s.symbol, label: s.baseAsset, hint: coinName(s.baseAsset) }));
    return value && !all.some((o) => o.id === value) ? [{ id: value, label: value.replace(/USDT$/, '') }, ...all] : all; // still loading or unknown: the chip keeps its value
  }, [symbols.data, value]);
  return <FilterChip id={id} title={t('community.feed.coin')} search={{ placeholder: t('community.feed.coinSearch'), empty: t('community.feed.coinEmpty') }} options={coins} value={value} onChange={onChange} />;
}
