import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { KEEP_SCROLL } from '../../shared/nav/keepScroll';
import { useSymbols, useTickers } from '../../shared/market/queries';
import { useLiveTickers } from '../../shared/market/useLiveMarket';
import { useConnection } from '../../shared/socket/connection.store';
import { Breadcrumb } from '../../shared/ui/Breadcrumb';
import { Button } from '../../shared/ui/Button';
import { Dropdown } from '../../shared/ui/Dropdown';
import { SourceUnavailable } from '../../shared/ui/SourceUnavailable';
import { UpdatedAt } from '../../shared/ui/UpdatedAt';
import { useScreener } from '../catalog/queries';
import { ScreenerFilters } from './ScreenerFilters';
import { ScreenerNlField } from './ScreenerNlField';
import { ScreenerTable } from './ScreenerTable';
import { TABS, type SortId } from './lib/columns';
import { filterRows, hasFilters, isLowLiquidity, sortRows, type Filters } from './lib/filters';
import { overlayLive } from './lib/live';
import { customize, nextSort, parseState, PRESET_IDS, titleKey, toSearchParams, withPreset } from './lib/state';

/** `/screener` (docs/design/v2/10-screener.png): tabs, filter chips, presets, sortable table, live prices (AC-SCR-01…04). */
export function ScreenerPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const state = useMemo(() => parseState(params), [params]);
  const screener = useScreener();
  const tickers = useTickers();
  const symbols = useSymbols();
  useLiveTickers();
  const live = useConnection((s) => s.tickersLive);

  const rows = useMemo(() => overlayLive(screener.data?.rows ?? [], tickers.data), [screener.data, tickers.data]);
  // 7c: low-liquidity pairs (< 100,000 USDT 24h volume) are hidden by default; presets and filters work on the visible set.
  const lowLiquidity = useMemo(() => rows.filter(isLowLiquidity).length, [rows]);
  const visible = useMemo(
    () => sortRows(filterRows(state.liquidity ? rows : rows.filter((r) => !isLowLiquidity(r)), state.filters), state.sort, state.dir),
    [rows, state],
  );
  const hidden = state.liquidity ? 0 : lowLiquidity;
  const go = (next: typeof state) => setParams(toSearchParams(next), { state: KEEP_SCROLL });
  const filtered = hasFilters(state.filters);

  const presetItems = PRESET_IDS.map((id) => ({ id, label: t(`screener.preset.${id}`), selected: state.preset === id, onSelect: () => go(withPreset(state, id)) }));
  const clear = (
    <div data-testid="screener-empty" className="flex flex-col items-center gap-3 px-4 py-12 text-center">
      <p className="text-section text-text-muted">{t('screener.empty')}</p>
      <Button variant="secondary" data-testid="screener-clear" onClick={() => go(customize(state, { filters: {} }))}>
        {t('screener.clearFilters')}
      </Button>
    </div>
  );

  return (
    <div data-testid="page-screener" data-live={String(live)} data-preset={state.preset ?? 'custom'} className="mx-auto flex w-full max-w-screen-2xl flex-col gap-5 px-0 sm:px-4 lg:px-8">
      <div>
        <Breadcrumb items={[{ label: t('markets.breadcrumbMarkets') }, { label: t('markets.menu.screener') }]} />
        <p className="text-body text-text-muted">{t('screener.subtitle')}</p>
        <h1 className="text-page-title font-extrabold text-text">
          <Dropdown testId="screener-title-menu" label={t('screener.presets')} items={presetItems}>
            <span data-testid="screener-title">{t(titleKey(state))}</span>
          </Dropdown>
        </h1>
      </div>

      <ScreenerNlField onApply={(q) => go(customize(state, { filters: q.filters as Filters, sort: q.sort as SortId, dir: q.dir }))} />
      <ScreenerFilters filters={state.filters} onChange={(filters) => go(customize(state, { filters }))} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label={t('screener.tabs')} className="flex flex-wrap gap-1">
          {TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              data-testid={`screener-tab-${tab}`}
              aria-selected={state.tab === tab}
              onClick={() => go({ ...state, tab })}
              className={`h-9 rounded-button px-4 text-section font-medium ${state.tab === tab ? 'bg-surface-3 text-text' : 'text-text-muted hover:bg-surface-2'}`}
            >
              {t(`screener.tab.${tab}`)}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {!screener.isError && !screener.isPending && (
            <p data-testid="screener-count" data-count={visible.length} data-hidden={hidden} className="text-body text-text-muted">
              {hidden > 0 ? t('screener.resultsHidden', { count: visible.length, hidden }) : t('screener.results', { count: visible.length })}
            </p>
          )}
          <button
            type="button"
            data-testid="screener-liquidity-toggle"
            aria-pressed={state.liquidity}
            onClick={() => go({ ...state, liquidity: !state.liquidity })}
            className={`h-8 rounded-button border px-4 text-body font-medium ${state.liquidity ? 'border-text bg-text text-bg' : 'border-border text-text-muted hover:bg-surface-2'}`}
          >
            {t('screener.showLowLiquidity')}
          </button>
        </div>
      </div>

      {screener.isError ? (
        <SourceUnavailable />
      ) : screener.isPending ? null : (
        <ScreenerTable
          rows={visible}
          tab={state.tab}
          sort={state.sort}
          dir={state.dir}
          onSort={(id: SortId) => go(customize(state, nextSort(state, id)))}
          symbols={symbols.data}
          empty={filtered ? clear : <p className="px-4 py-12 text-center text-section text-text-muted">{t('screener.empty')}</p>}
        />
      )}
      <UpdatedAt source="derivatives" />
      <UpdatedAt source="catalog" />
    </div>
  );
}
