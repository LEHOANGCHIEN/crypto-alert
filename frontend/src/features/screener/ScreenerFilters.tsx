import { useTranslation } from 'react-i18next';
import { FilterChip } from '../../shared/ui/FilterChip';
import { CATEGORY_KEYS } from '../catalog/categories';
import { FILTER_VALUES, RATING_VALUES, type Filters, type SingleFilterKey } from './lib/filters';

/** Options of the chips (AC-SCR-02); preset-only values (`lt1b`, `extreme`, `near`) are labelled but not listed. */
const SINGLE_CHIPS: { key: SingleFilterKey; options: readonly string[] }[] = [
  { key: 'cap', options: ['lt100m', '100m-1b', '1b-10b', 'gt10b'] },
  { key: 'ch24', options: FILTER_VALUES.ch24 },
  { key: 'ch7d', options: FILTER_VALUES.ch7d },
  { key: 'price', options: FILTER_VALUES.price },
  { key: 'vol', options: FILTER_VALUES.vol },
  { key: 'rsi', options: FILTER_VALUES.rsi },
  { key: 'funding', options: ['lt0', 'gt0'] },
];

/** The filter chip row: one chip per filter; active chips show their value and a × button. */
export function ScreenerFilters({ filters, onChange }: { filters: Filters; onChange: (next: Filters) => void }) {
  const { t } = useTranslation();
  const label = (key: string, value: string) => t(`screener.filterValue.${key}.${value}`);
  const setSingle = (key: SingleFilterKey, value: string | undefined) => {
    const next = { ...filters } as Record<string, unknown>;
    if (value === undefined) delete next[key];
    else next[key] = value;
    onChange(next as Filters);
  };
  const extra = (['near'] as const).filter((k) => filters[k] !== undefined);
  return (
    <div data-testid="screener-filters" className="flex flex-wrap gap-2">
      {SINGLE_CHIPS.map(({ key, options }) => {
        // a preset can set a value that is not in the menu (e.g. cap < 1B): keep it listed while active
        const current = filters[key] as string | undefined;
        const list = current && !options.includes(current) ? [...options, current] : options;
        return (
          <FilterChip key={key} id={key} title={t(`screener.filter.${key}`)} options={list.map((o) => ({ id: o, label: label(key, o) }))} value={current} onChange={(v) => setSingle(key, v)} />
        );
      })}
      <FilterChip
        id="rating"
        multi
        title={t('screener.filter.rating')}
        options={RATING_VALUES.map((r) => ({ id: r, label: t(`screener.rating.${r}`) }))}
        value={filters.rating ?? []}
        onChange={(v) => onChange({ ...filters, rating: v.length > 0 ? v : undefined })}
      />
      <FilterChip
        id="cat"
        multi
        title={t('screener.filter.cat')}
        options={CATEGORY_KEYS.map((c) => ({ id: c, label: t(`catalog.category.${c}`) }))}
        value={filters.cat ?? []}
        onChange={(v) => onChange({ ...filters, cat: v.length > 0 ? v : undefined })}
      />
      {extra.map((k) => (
        <FilterChip key={k} id={k} title={t(`screener.filter.${k}`)} options={FILTER_VALUES[k].map((o) => ({ id: o, label: label(k, o) }))} value={filters[k]} onChange={(v) => setSingle(k, v)} />
      ))}
    </div>
  );
}
