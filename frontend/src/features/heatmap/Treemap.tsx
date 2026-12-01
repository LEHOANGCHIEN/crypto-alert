import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useFormat } from '../../shared/format/useFormat';
import { GROUP_LABEL_HEIGHT, heatBucket, layoutTreemap, showLabel, type HeatBucket, type HeatItem, type Tile } from './lib/heatmap';

/** Full class names so Tailwind generates them (heat tokens of ARCHITECTURE §11.2). */
const BUCKET_CLASS: Record<HeatBucket, string> = {
  'down-3': 'bg-heat-down-3',
  'down-2': 'bg-heat-down-2',
  'down-1': 'bg-heat-down-1',
  neutral: 'bg-heat-neutral',
  'up-1': 'bg-heat-up-1',
  'up-2': 'bg-heat-up-2',
  'up-3': 'bg-heat-up-3',
};

const TIP_W = 224;

/**
 * Squarified treemap of the coins: absolutely positioned, focusable tiles (not a canvas). Tiles with a Binance pair
 * are links to `/symbols/<SYMBOL>`, the others are not; hover or keyboard focus shows a tooltip (AC-HEAT-01, AC-HEAT-02).
 */
export function Treemap({ items, grouped, pricePrecision }: { items: HeatItem[]; grouped: boolean; pricePrecision: (item: HeatItem) => number | undefined }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [active, setActive] = useState<Tile | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setSize({ w: entry.contentRect.width, h: entry.contentRect.height }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const { tiles, groups } = useMemo(() => layoutTreemap(items, size.w, size.h, grouped), [items, size, grouped]);
  const live = active ? tiles.find((x) => x.item.id === active.item.id) : undefined;

  const tileProps = (tile: Tile) => ({
    'data-testid': `heat-tile-${tile.item.symbol.toUpperCase()}`,
    'data-bucket': heatBucket(tile.item.change),
    'data-change': tile.item.change ?? '',
    'data-size': tile.item.size,
    'data-label': String(showLabel(tile.w, tile.h)),
    'data-pair': tile.item.binanceSymbol ?? '',
    style: { left: tile.x, top: tile.y, width: tile.w, height: tile.h },
    className: `absolute flex flex-col items-center justify-center overflow-hidden text-text ring-1 ring-inset ring-bg focus-visible:z-10 ${BUCKET_CLASS[heatBucket(tile.item.change)]}`,
    onMouseEnter: () => setActive(tile),
    onMouseLeave: () => setActive(null),
    onFocus: () => setActive(tile),
    onBlur: () => setActive(null),
    'aria-label': `${tile.item.name} ${tile.item.change === null ? '' : fmt.percent(tile.item.change)}`,
  });

  const label = (tile: Tile) =>
    showLabel(tile.w, tile.h) ? (
      <>
        <span className={`${tile.w > 140 && tile.h > 70 ? 'text-page' : 'text-body'} font-semibold leading-tight`}>{tile.item.symbol.toUpperCase()}</span>
        <span className="font-mono text-meta leading-tight">{tile.item.change === null ? '—' : fmt.percent(tile.item.change)}</span>
      </>
    ) : null;

  const tipLeft = live ? Math.min(Math.max(live.x + live.w / 2 - TIP_W / 2, 0), Math.max(0, size.w - TIP_W)) : 0;
  const tipBelow = live ? live.y + live.h + 8 + 120 < size.h : true;
  const price = live?.item.price ?? null;

  return (
    <div ref={ref} data-testid="heatmap-area" data-tiles={tiles.length} data-width={Math.round(size.w)} data-height={Math.round(size.h)} className="relative h-heatmap w-full overflow-hidden bg-bg">
      {groups.map((g) => (
        <div key={g.key} data-testid={`heat-group-${g.key}`} style={{ left: g.x, top: g.y, width: g.w, height: Math.min(GROUP_LABEL_HEIGHT, g.h) }} className="pointer-events-none absolute z-0 flex items-center overflow-hidden px-2 text-meta font-semibold uppercase text-text-muted">
          {g.key === 'other' ? t('heatmap.other') : t(`catalog.category.${g.key}`, { defaultValue: g.key })}
        </div>
      ))}
      {tiles.map((tile) =>
        tile.item.binanceSymbol ? (
          <Link key={tile.item.id} to={`/symbols/${tile.item.binanceSymbol}`} {...tileProps(tile)}>
            {label(tile)}
          </Link>
        ) : (
          <div key={tile.item.id} tabIndex={0} {...tileProps(tile)}>
            {label(tile)}
          </div>
        ),
      )}
      {live && (
        <div
          role="tooltip"
          data-testid="heat-tooltip"
          data-symbol={live.item.symbol.toUpperCase()}
          style={{ left: tipLeft, width: TIP_W, ...(tipBelow ? { top: live.y + live.h + 8 } : { top: Math.max(0, live.y - 128) }) }}
          className="pointer-events-none absolute z-20 flex flex-col gap-1 rounded-card border border-border bg-surface p-3 text-body"
        >
          <span className="text-section font-semibold text-text">{live.item.name} <span className="text-text-muted">{live.item.symbol.toUpperCase()}</span></span>
          <Row label={t('heatmap.tip.price')} value={price === null ? '—' : fmt.price(price, pricePrecision(live.item) ?? (price >= 1 ? 2 : 6))} testId="heat-tip-price" />
          <Row label={t('heatmap.tip.change')} value={live.item.change === null ? '—' : fmt.percent(live.item.change)} testId="heat-tip-change" />
          <Row label={t('heatmap.tip.marketCap')} value={live.item.marketCapUsd === null ? '—' : fmt.usd(live.item.marketCapUsd)} testId="heat-tip-cap" />
          <Row label={t('heatmap.tip.volume')} value={live.item.volume24hUsd === null ? '—' : fmt.usd(live.item.volume24hUsd)} testId="heat-tip-volume" />
        </div>
      )}
    </div>
  );
}

function Row({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <span className="flex justify-between gap-4 text-text-muted">
      {label}
      <span data-testid={testId} className="font-mono text-text">{value}</span>
    </span>
  );
}
