import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { KEEP_SCROLL } from '../../shared/nav/keepScroll';
import { useSymbols, useTickers } from '../../shared/market/queries';
import { useLiveTickers } from '../../shared/market/useLiveMarket';
import { useConnection } from '../../shared/socket/connection.store';
import { Dropdown } from '../../shared/ui/Dropdown';
import { SourceUnavailable } from '../../shared/ui/SourceUnavailable';
import { UpdatedAt } from '../../shared/ui/UpdatedAt';
import { useCatalogCoins } from '../catalog/queries';
import { HeatLegend } from './HeatLegend';
import { Treemap } from './Treemap';
import type { HeatItem } from './lib/heatmap';

export const HEATMAP_COINS = 50;
const SIZES = ['marketCap', 'volume'] as const;
const COLORS = ['24h', '7d'] as const;
const GROUPS = ['none', 'category'] as const;
type Size = (typeof SIZES)[number];
type Color = (typeof COLORS)[number];
type Group = (typeof GROUPS)[number];

const pick = <T extends string>(v: string | null, all: readonly T[], fallback: T): T => (all.includes(v as T) ? (v as T) : fallback);

/** `/heatmap` (docs/design/v2/11-heatmap.png): treemap of the first 50 coins; size, colour and group in the URL (AC-HEAT-01…02). */
export function HeatmapPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const size = pick<Size>(params.get('size'), SIZES, 'marketCap');
  const color = pick<Color>(params.get('color'), COLORS, '24h');
  const group = pick<Group>(params.get('group'), GROUPS, 'none');
  const coins = useCatalogCoins(HEATMAP_COINS);
  const tickers = useTickers();
  const symbols = useSymbols();
  useLiveTickers();
  const live = useConnection((s) => s.tickersLive);

  const items = useMemo<HeatItem[]>(
    () =>
      (coins.data ?? []).slice(0, HEATMAP_COINS).map((c) => {
        const tk = c.binanceSymbol ? tickers.data?.find((x) => x.symbol === c.binanceSymbol) : undefined;
        // 24h change: Binance live when the coin has a pair, else CoinGecko (docs/DATA-SOURCES.md §1.4)
        const change = color === '24h' ? (tk?.priceChangePercent ?? c.change24hPct) : c.change7dPct;
        return {
          id: c.id,
          symbol: c.symbol,
          name: c.name,
          binanceSymbol: c.binanceSymbol,
          price: tk?.lastPrice ?? c.priceUsd,
          marketCapUsd: c.marketCapUsd,
          volume24hUsd: c.volume24hUsd,
          change,
          size: (size === 'marketCap' ? c.marketCapUsd : c.volume24hUsd) ?? 0,
          category: c.categories[0] ?? null,
        };
      }),
    [coins.data, tickers.data, size, color],
  );

  const set = (key: string, value: string, fallback: string) => {
    const next = new URLSearchParams(params);
    if (value === fallback) next.delete(key);
    else next.set(key, value);
    setParams(next, { state: KEEP_SCROLL });
  };
  const precision = (item: HeatItem) => (item.binanceSymbol ? symbols.data?.find((s) => s.symbol === item.binanceSymbol)?.pricePrecision : undefined);
  const option = <T extends string>(key: string, all: readonly T[], current: T, fallback: T, labelOf: (v: T) => string) =>
    all.map((v) => ({ id: v, label: labelOf(v), selected: v === current, onSelect: () => set(key, v, fallback) }));

  return (
    <div data-testid="page-heatmap" data-live={String(live)} data-size={size} data-color={color} data-group={group} className="flex w-full flex-col gap-3 px-0 py-2 lg:px-8">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-pair font-bold text-text">
          <Dropdown
            testId="heatmap-title-menu"
            label={t('heatmap.titleMenu')}
            items={[
              { id: 'crypto', label: t('markets.menu.crypto'), to: '/markets/crypto' },
              { id: 'screener', label: t('markets.menu.screener'), to: '/screener' },
              { id: 'heatmap', label: t('markets.menu.heatmap'), to: '/heatmap', selected: true },
            ]}
          >
            <span data-testid="heatmap-title">{t('heatmap.title')}</span>
          </Dropdown>
        </h1>
        <div className="flex flex-wrap gap-2">
          <OptionMenu id="size" label={t('heatmap.size')} value={t(`heatmap.sizeOptions.${size}`)} items={option('size', SIZES, size, 'marketCap', (v) => t(`heatmap.sizeOptions.${v}`))} />
          <OptionMenu id="color" label={t('heatmap.color')} value={t(`heatmap.colorOptions.${color}`)} items={option('color', COLORS, color, '24h', (v) => t(`heatmap.colorOptions.${v}`))} />
          <OptionMenu id="group" label={t('heatmap.group')} value={t(`heatmap.groupOptions.${group}`)} items={option('group', GROUPS, group, 'none', (v) => t(`heatmap.groupOptions.${v}`))} />
        </div>
        <div className="ml-auto">
          <HeatLegend />
        </div>
      </div>
      {coins.isError ? (
        <SourceUnavailable className="h-heatmap" />
      ) : coins.isPending ? (
        <div className="h-heatmap w-full" />
      ) : (
        <Treemap items={items} grouped={group === 'category'} pricePrecision={precision} />
      )}
      <UpdatedAt source="catalog" />
    </div>
  );
}

function OptionMenu({ id, label, value, items }: { id: string; label: string; value: string; items: Parameters<typeof Dropdown>[0]['items'] }) {
  return (
    <span className="rounded-button border border-border bg-surface px-3 py-1.5 text-body text-text">
      <Dropdown testId={`heatmap-${id}`} label={label} items={items}>
        <span>
          {label}: <span data-testid={`heatmap-${id}-value`}>{value}</span>
        </span>
      </Dropdown>
    </span>
  );
}
