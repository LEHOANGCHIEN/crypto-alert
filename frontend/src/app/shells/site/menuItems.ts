import { useLocation } from 'react-router-dom';
import { useLastSymbol } from '../../../shared/nav/lastSymbol';

export type MenuSection = 'products' | 'markets';
/** Products: chart · screener · heatmap · alerts · watchlist · notifications. Markets: crypto · movers · derivatives · fear-greed. */
export type MenuItemId = 'chart' | 'screener' | 'heatmap' | 'alerts' | 'watchlist' | 'notifications' | 'crypto' | 'movers' | 'derivatives' | 'fear-greed';
export type MenuItem = { id: MenuItemId; section: MenuSection; to: string; active: boolean; icon: string; labelKey: string };

/** `data-testid` of an item: Products keep `nav-<id>`, Markets use `nav-markets-<id>`. */
export const itemTestId = (i: Pick<MenuItem, 'id' | 'section'>): string => (i.section === 'products' ? `nav-${i.id}` : `nav-markets-${i.id}`);

const ICON = {
  chart: 'M3 17l5-6 4 3 5-8 4 5',
  screener: 'M3 5h18l-7 8v6l-4-2v-4L3 5z',
  heatmap: 'M3 3h8v10H3zM13 3h8v6h-8zM13 11h8v10h-8zM3 15h8v6H3z',
  alerts: 'M12 3a6 6 0 0 0-6 6v4l-2 3h16l-2-3V9a6 6 0 0 0-6-6zM10 20a2 2 0 0 0 4 0',
  watchlist: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.2 6.4 20.2l1.1-6.2L3 9.6l6.2-.9L12 3z',
  notifications: 'M4 5h16v11H8l-4 4V5z',
  crypto: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM2 12h20M12 2c3 3 4 6.5 4 10s-1 7-4 10c-3-3-4-6.5-4-10s1-7 4-10z',
  movers: 'M7 17L17 7M9 7h8v8',
  derivatives: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
  'fear-greed': 'M4 18a8 8 0 0 1 16 0M12 18l4-6',
};

/** The section anchors of `/markets/crypto` (ids on the page sections; the 7c2 ScrollManager scrolls `#hash` targets into view). */
const MARKET_HASH: Record<'crypto' | 'movers' | 'derivatives' | 'fear-greed', string> = {
  crypto: 'overview',
  movers: 'movers',
  derivatives: 'derivatives',
  'fear-greed': 'fear-greed',
};

const LABEL_KEY: Record<MenuItemId, string> = {
  chart: 'nav.chart',
  screener: 'nav.screener',
  heatmap: 'nav.heatmap',
  alerts: 'nav.alerts',
  watchlist: 'nav.watchlist',
  notifications: 'nav.notifications',
  crypto: 'nav.crypto',
  movers: 'nav.movers',
  derivatives: 'nav.derivatives',
  'fear-greed': 'nav.fearGreed',
};

/** Description key of an item: `<label key>Desc`. */
export const descKey = (i: Pick<MenuItem, 'labelKey'>): string => `${i.labelKey}Desc`;

/**
 * Items of the "Products" and "Markets" menus (AC-UI-09, AC-UI-11). No href appears in both menus. Only pages that exist
 * in the current phase are listed (Community / News menus appear when their first page exists).
 */
export function useMenuItems(): { products: MenuItem[]; markets: MenuItem[] } {
  const symbol = useLastSymbol((s) => s.symbol);
  const { pathname, hash } = useLocation();
  const is = (prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);
  const onMarkets = is('/markets');
  const current = hash.slice(1);
  const product = (id: MenuItemId, to: string, active: boolean): MenuItem => ({ id, section: 'products', to, active, icon: ICON[id as keyof typeof ICON], labelKey: LABEL_KEY[id] });
  const market = (id: keyof typeof MARKET_HASH): MenuItem => {
    const h = MARKET_HASH[id];
    // "Crypto overview" is also the fallback when the page is open without a (known) hash.
    const known = Object.values(MARKET_HASH).includes(current);
    const active = onMarkets && (id === 'crypto' ? !known || current === h : current === h);
    return { id, section: 'markets', to: `/markets/crypto#${h}`, active, icon: ICON[id], labelKey: LABEL_KEY[id] };
  };
  return {
    products: [
      product('chart', `/chart/${symbol}`, is('/chart')),
      product('screener', '/screener', is('/screener')),
      product('heatmap', '/heatmap', is('/heatmap')),
      product('alerts', '/alerts', is('/alerts')),
      product('watchlist', '/watchlist', is('/watchlist')),
      product('notifications', '/notifications', is('/notifications')),
    ],
    markets: [market('crypto'), market('movers'), market('derivatives'), market('fear-greed')],
  };
}

/** Pure helper for tests: the hrefs of both menus. */
export const menuHrefs = (m: { products: MenuItem[]; markets: MenuItem[] }): string[] => [...m.products, ...m.markets].map((i) => i.to);
