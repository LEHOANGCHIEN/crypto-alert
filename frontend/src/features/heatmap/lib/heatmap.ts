import { hierarchy, treemap, treemapSquarify, type HierarchyRectangularNode } from 'd3-hierarchy';

/** The 7 colour buckets of AC-HEAT-01, lowest first. */
export const HEAT_BUCKETS = ['down-3', 'down-2', 'down-1', 'neutral', 'up-1', 'up-2', 'up-3'] as const;
export type HeatBucket = (typeof HEAT_BUCKETS)[number];

/** ≤ −5, (−5, −2], (−2, −0.1], (−0.1, 0.1), [0.1, 2), [2, 5), ≥ 5 % → bucket. `null` (no data) → neutral. */
export function heatBucket(pct: number | null): HeatBucket {
  if (pct === null) return 'neutral';
  if (pct <= -5) return 'down-3';
  if (pct <= -2) return 'down-2';
  if (pct <= -0.1) return 'down-1';
  if (pct < 0.1) return 'neutral';
  if (pct < 2) return 'up-1';
  if (pct < 5) return 'up-2';
  return 'up-3';
}

/** Bucket thresholds shown in the legend (percent). */
export const HEAT_THRESHOLDS = [-5, -2, -0.1, 0.1, 2, 5] as const;

export type HeatItem = {
  id: string;
  symbol: string;
  name: string;
  /** Binance pair (tiles with a pair are links), or null. */
  binanceSymbol: string | null;
  price: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  /** Colour metric (24h or 7d %); null = no data. */
  change: number | null;
  size: number;
  /** Primary category key, or null → "Other". */
  category: string | null;
};

export type Tile = { item: HeatItem; x: number; y: number; w: number; h: number };
export type GroupBox = { key: string; x: number; y: number; w: number; h: number };
export type Layout = { tiles: Tile[]; groups: GroupBox[] };

export const GROUP_LABEL_HEIGHT = 22;
/** Tile label (symbol + %) is hidden below this size; the tooltip still works (AC-HEAT-01). */
export const MIN_LABEL_W = 48;
export const MIN_LABEL_H = 28;
export const showLabel = (w: number, h: number): boolean => w >= MIN_LABEL_W && h >= MIN_LABEL_H;

type Node = { item?: HeatItem; key?: string; children?: Node[] };

/**
 * Squarified treemap (d3-hierarchy) of the items inside `width × height`: tile area is proportional to `size`
 * (no padding between tiles, so BTC/ETH area ratio = size ratio). With `grouped`, tiles sit in labelled category blocks
 * (coins without a category in "other"); the block label takes `GROUP_LABEL_HEIGHT` px at the top.
 */
export function layoutTreemap(items: HeatItem[], width: number, height: number, grouped: boolean): Layout {
  const sized = items.filter((i) => i.size > 0);
  if (width <= 0 || height <= 0 || sized.length === 0) return { tiles: [], groups: [] };
  let data: Node;
  if (grouped) {
    const by = new Map<string, HeatItem[]>();
    for (const i of sized) by.set(i.category ?? 'other', [...(by.get(i.category ?? 'other') ?? []), i]);
    data = { children: [...by.entries()].map(([key, list]) => ({ key, children: list.map((item) => ({ item })) })) };
  } else {
    data = { children: sized.map((item) => ({ item })) };
  }
  const root = hierarchy<Node>(data)
    .sum((d) => d.item?.size ?? 0)
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
  const laid = treemap<Node>().tile(treemapSquarify).size([width, height]).paddingInner(0).paddingTop((n) => (grouped && n.depth === 1 ? GROUP_LABEL_HEIGHT : 0))(root) as HierarchyRectangularNode<Node>;
  const tiles = laid.leaves().map((n) => ({ item: n.data.item!, x: n.x0, y: n.y0, w: n.x1 - n.x0, h: n.y1 - n.y0 }));
  const groups = grouped ? (laid.children ?? []).map((n) => ({ key: n.data.key!, x: n.x0, y: n.y0, w: n.x1 - n.x0, h: n.y1 - n.y0 })) : [];
  return { tiles, groups };
}
