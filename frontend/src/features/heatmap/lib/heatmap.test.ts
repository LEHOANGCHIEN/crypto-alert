import { describe, expect, it } from 'vitest';
import { heatBucket, layoutTreemap, showLabel, type HeatItem } from './heatmap';

const item = (symbol: string, size: number, category: string | null = null, change: number | null = 0): HeatItem => ({
  id: symbol.toLowerCase(), symbol, name: symbol, binanceSymbol: null, price: 1, marketCapUsd: size, volume24hUsd: size / 10, change, size, category,
});

describe('heat buckets (AC-HEAT-01)', () => {
  it.each([
    [-12, 'down-3'], [-5, 'down-3'], [-4.99, 'down-2'], [-2, 'down-2'], [-1.99, 'down-1'], [-0.1, 'down-1'], [-0.0999, 'neutral'], [0, 'neutral'], [0.0999, 'neutral'],
    [0.1, 'up-1'], [1.99, 'up-1'], [2, 'up-2'], [4.99, 'up-2'], [5, 'up-3'], [30, 'up-3'],
  ])('%f → %s', (pct, bucket) => expect(heatBucket(pct)).toBe(bucket));
  it('no data → neutral', () => expect(heatBucket(null)).toBe('neutral'));
});

describe('treemap layout', () => {
  const items = [item('BTC', 1200), item('ETH', 420), item('USDT', 174), item('BNB', 85), item('SOL', 70), item('XRP', 60), item('DOGE', 18), item('ADA', 16)];

  it('tile area is proportional to the size metric and the tiles fill the box', () => {
    const { tiles } = layoutTreemap(items, 1200, 800, false);
    const total = items.reduce((s, i) => s + i.size, 0);
    const area = (s: string) => {
      const t = tiles.find((x) => x.item.symbol === s)!;
      return t.w * t.h;
    };
    expect(area('BTC') / area('ETH')).toBeCloseTo(1200 / 420, 6);
    expect(tiles.reduce((s, t) => s + t.w * t.h, 0)).toBeCloseTo(1200 * 800, 3);
    for (const t of tiles) expect(t.w * t.h).toBeCloseTo((t.item.size / total) * 1200 * 800, 3);
    for (const t of tiles) {
      expect(t.x).toBeGreaterThanOrEqual(0);
      expect(t.y).toBeGreaterThanOrEqual(0);
      expect(t.x + t.w).toBeLessThanOrEqual(1200 + 1e-9);
      expect(t.y + t.h).toBeLessThanOrEqual(800 + 1e-9);
    }
  });

  it('items without a positive size are left out; empty input / zero box → nothing', () => {
    expect(layoutTreemap([item('A', 0), item('B', -1)], 100, 100, false).tiles).toEqual([]);
    expect(layoutTreemap(items, 0, 100, false).tiles).toEqual([]);
    expect(layoutTreemap([item('A', 5), item('B', 0)], 100, 50, false).tiles).toHaveLength(1);
  });

  it('grouped: category blocks with a label strip; coins without a category are in "other"', () => {
    const grouped = [item('BTC', 1000, null), item('ETH', 400, 'layer-1'), item('SOL', 70, 'layer-1'), item('DOGE', 120, 'meme')];
    const { tiles, groups } = layoutTreemap(grouped, 600, 400, true);
    expect(groups.map((g) => g.key).sort()).toEqual(['layer-1', 'meme', 'other']);
    expect(tiles).toHaveLength(4);
    for (const g of groups) {
      const inside = tiles.filter((t) => t.x >= g.x - 1e-9 && t.y >= g.y - 1e-9 && t.x + t.w <= g.x + g.w + 1e-9 && t.y + t.h <= g.y + g.h + 1e-9);
      expect(inside.length).toBeGreaterThan(0);
      for (const t of inside) expect(t.y).toBeGreaterThanOrEqual(g.y + 22 - 1e-9); // label strip stays free
    }
    const eth = tiles.find((t) => t.item.symbol === 'ETH')!;
    const sol = tiles.find((t) => t.item.symbol === 'SOL')!;
    expect((eth.w * eth.h) / (sol.w * sol.h)).toBeCloseTo(400 / 70, 6); // same block: still proportional
  });

  it('label hidden below 48×28 px', () => {
    expect(showLabel(48, 28)).toBe(true);
    expect(showLabel(47.9, 40)).toBe(false);
    expect(showLabel(80, 27.9)).toBe(false);
  });
});
