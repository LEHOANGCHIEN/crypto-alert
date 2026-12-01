import { useLocation } from 'react-router-dom';
import { useLastSymbol } from '../../../shared/nav/lastSymbol';

export type MenuSection = 'products' | 'markets';
export type MenuItemId = 'chart' | 'overview' | 'screener' | 'heatmap' | 'alerts' | 'notifications' | 'crypto';
export type MenuItem = { id: MenuItemId; section: MenuSection; to: string; active: boolean; icon: string };

/** `data-testid` of an item: Products keep `nav-<id>`, Markets use `nav-markets-<id>` (screener/heatmap are in both menus). */
export const itemTestId = (i: Pick<MenuItem, 'id' | 'section'>): string => (i.section === 'products' ? `nav-${i.id}` : `nav-markets-${i.id}`);

const ICON = {
  chart: 'M3 17l5-6 4 3 5-8 4 5',
  overview: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
  screener: 'M3 5h18l-7 8v6l-4-2v-4L3 5z',
  heatmap: 'M3 3h8v10H3zM13 3h8v6h-8zM13 11h8v10h-8zM3 15h8v6H3z',
  alerts: 'M12 3a6 6 0 0 0-6 6v4l-2 3h16l-2-3V9a6 6 0 0 0-6-6zM10 20a2 2 0 0 0 4 0',
  notifications: 'M4 5h16v11H8l-4 4V5z',
  crypto: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM2 12h20M12 2c3 3 4 6.5 4 10s-1 7-4 10c-3-3-4-6.5-4-10s1-7 4-10z',
};

/**
 * Items of the "Products" menu and of the "Markets" menu (SPEC AC-UI-09, AC-OVW-07). Only pages that exist in the
 * current phase are listed (Community / News menus appear when their first page exists).
 */
export function useMenuItems(): { products: MenuItem[]; markets: MenuItem[] } {
  const symbol = useLastSymbol((s) => s.symbol);
  const { pathname } = useLocation();
  const is = (prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);
  const screener = is('/screener');
  const heatmap = is('/heatmap');
  return {
    products: [
      { id: 'chart', section: 'products', to: `/chart/${symbol}`, active: is('/chart'), icon: ICON.chart },
      { id: 'overview', section: 'products', to: `/symbols/${symbol}`, active: is('/symbols'), icon: ICON.overview },
      { id: 'screener', section: 'products', to: '/screener', active: screener, icon: ICON.screener },
      { id: 'heatmap', section: 'products', to: '/heatmap', active: heatmap, icon: ICON.heatmap },
      { id: 'alerts', section: 'products', to: '/alerts', active: is('/alerts'), icon: ICON.alerts },
      { id: 'notifications', section: 'products', to: '/notifications', active: is('/notifications'), icon: ICON.notifications },
    ],
    markets: [
      { id: 'crypto', section: 'markets', to: '/markets/crypto', active: is('/markets'), icon: ICON.crypto },
      { id: 'screener', section: 'markets', to: '/screener', active: screener, icon: ICON.screener },
      { id: 'heatmap', section: 'markets', to: '/heatmap', active: heatmap, icon: ICON.heatmap },
    ],
  };
}

/** Back-compat for callers that only need the Products items. */
export const useProductItems = (): MenuItem[] => useMenuItems().products;
