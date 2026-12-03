import { renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { menuHrefs, useMenuItems } from './menuItems';

const at = (path: string) => renderHook(() => useMenuItems(), { wrapper: ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter> }).result.current;

describe('menu items (AC-UI-09, AC-UI-11)', () => {
  it('lists six Products and four Markets items', () => {
    const m = at('/');
    expect(m.products.map((i) => i.id)).toEqual(['chart', 'screener', 'heatmap', 'alerts', 'watchlist', 'notifications']);
    expect(m.markets.map((i) => i.id)).toEqual(['crypto', 'movers', 'derivatives', 'fear-greed']);
  });

  it('no href appears in both menus (and none twice)', () => {
    const hrefs = menuHrefs(at('/'));
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(hrefs).toHaveLength(10);
  });

  it('Markets items point at sections of /markets/crypto', () => {
    expect(at('/').markets.map((i) => i.to)).toEqual(['/markets/crypto#overview', '/markets/crypto#movers', '/markets/crypto#derivatives', '/markets/crypto#fear-greed']);
  });

  it('marks the current item', () => {
    expect(at('/alerts').products.find((i) => i.active)?.id).toBe('alerts');
    expect(at('/watchlist').products.find((i) => i.active)?.id).toBe('watchlist');
    expect(at('/markets/crypto#derivatives').markets.filter((i) => i.active).map((i) => i.id)).toEqual(['derivatives']);
    // Without a known hash the overview item is current on the markets page.
    expect(at('/markets/crypto').markets.filter((i) => i.active).map((i) => i.id)).toEqual(['crypto']);
    expect(at('/alerts').markets.some((i) => i.active)).toBe(false);
  });
});
