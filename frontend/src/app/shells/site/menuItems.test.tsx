import { renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { menuHrefs, useMenuItems } from './menuItems';

const at = (path: string) => renderHook(() => useMenuItems(), { wrapper: ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter> }).result.current;

describe('menu items (AC-UI-09, AC-UI-11)', () => {
  it('lists six Products, four Markets and three News items', () => {
    const m = at('/');
    expect(m.products.map((i) => i.id)).toEqual(['chart', 'screener', 'heatmap', 'alerts', 'watchlist', 'notifications']);
    expect(m.markets.map((i) => i.id)).toEqual(['crypto', 'movers', 'derivatives', 'fear-greed']);
    expect(m.news.map((i) => i.id)).toEqual(['latest', 'bitcoin', 'ethereum']);
  });

  it('no href appears in two menus (and none twice)', () => {
    const hrefs = menuHrefs(at('/'));
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(hrefs).toHaveLength(13);
  });

  it('Markets items point at sections of /markets/crypto', () => {
    expect(at('/').markets.map((i) => i.to)).toEqual(['/markets/crypto#overview', '/markets/crypto#movers', '/markets/crypto#derivatives', '/markets/crypto#fear-greed']);
  });

  it('News items are the news page, plain and filtered by coin', () => {
    expect(at('/').news.map((i) => i.to)).toEqual(['/news', '/news?coin=BTCUSDT', '/news?coin=ETHUSDT']);
  });

  it('marks the current item', () => {
    expect(at('/alerts').products.find((i) => i.active)?.id).toBe('alerts');
    expect(at('/watchlist').products.find((i) => i.active)?.id).toBe('watchlist');
    expect(at('/markets/crypto#derivatives').markets.filter((i) => i.active).map((i) => i.id)).toEqual(['derivatives']);
    // Without a known hash the overview item is current on the markets page.
    expect(at('/markets/crypto').markets.filter((i) => i.active).map((i) => i.id)).toEqual(['crypto']);
    expect(at('/alerts').markets.some((i) => i.active)).toBe(false);
    for (const [path, id] of [['/news', 'latest'], ['/news/12', 'latest'], ['/news?coin=SOLUSDT', 'latest'], ['/news?coin=BTCUSDT', 'bitcoin'], ['/news?coin=ETHUSDT&sentiment=negative', 'ethereum']] as const)
      expect(at(path).news.filter((i) => i.active).map((i) => i.id), path).toEqual([id]);
    expect(at('/symbols/BTCUSDT/news').news.some((i) => i.active)).toBe(false);
  });
});
