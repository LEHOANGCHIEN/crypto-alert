import { useLocation } from 'react-router-dom';
import { useLastSymbol } from '../../../shared/nav/lastSymbol';

export type MenuSection = 'products' | 'markets' | 'community' | 'news';
/** Products: chart · screener · heatmap · alerts · watchlist · notifications. Markets: crypto · movers · derivatives · fear-greed. Community: publish · ideas · minds · rules. News: latest · bitcoin · ethereum. */
export type MenuItemId = 'chart' | 'screener' | 'heatmap' | 'alerts' | 'watchlist' | 'notifications' | 'crypto' | 'movers' | 'derivatives' | 'fear-greed' | 'publish' | 'ideas' | 'minds' | 'rules' | 'latest' | 'bitcoin' | 'ethereum' | 'assistant';
export type MenuItem = { id: MenuItemId; section: MenuSection; to: string; active: boolean; icon: string; labelKey: string };

/** `data-testid` of an item: Products keep `nav-<id>`, the others use `nav-<section>-<id>`. */
export const itemTestId = (i: Pick<MenuItem, 'id' | 'section'>): string => (i.section === 'products' ? `nav-${i.id}` : `nav-${i.section}-${i.id}`);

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
  publish: 'M12 5v14M5 12h14',
  ideas: 'M9 18h6M10 21h4M8.5 15a6 6 0 1 1 7 0c-.6.5-1 1.2-1 2h-5c0-.8-.4-1.5-1-2z',
  minds: 'M4 5h16v11H8l-4 4V5zM8 9h8M8 12h5',
  rules: 'M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6l8-3zM9 12l2 2 4-4',
  latest: 'M4 4h13v16H6a2 2 0 0 1-2-2V4zM17 9h3v9a2 2 0 0 1-2 2M8 8h5M8 12h5M8 16h5',
  bitcoin: 'M8 5h5.5a3.5 3.5 0 0 1 0 7H8zM8 12h6.5a3.5 3.5 0 0 1 0 7H8zM8 5v14M6 5h2M6 19h2M10 3v2M13 3v2M10 19v2M13 19v2',
  ethereum: 'M12 2l6 10-6 4-6-4 6-10zM6 14.5L12 22l6-7.5-6 4z',
  assistant: 'M12 2l1.9 6.1L20 10l-6.1 1.9L12 18l-1.9-6.1L4 10l6.1-1.9L12 2z',
};

/** The section anchors of `/markets/crypto` (ids on the page sections; the 7c2 ScrollManager scrolls `#hash` targets into view). */
const MARKET_HASH: Record<'crypto' | 'movers' | 'derivatives' | 'fear-greed', string> = {
  crypto: 'overview',
  movers: 'movers',
  derivatives: 'derivatives',
  'fear-greed': 'fear-greed',
};

const COMMUNITY_PATH = { publish: '/ideas/new', ideas: '/ideas', minds: '/minds', rules: '/community-rules' } as const;

/** `/news` with these filters; "latest" is also the item of every other `/news…` address. */
const NEWS_COIN = { latest: null, bitcoin: 'BTCUSDT', ethereum: 'ETHUSDT' } as const;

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
  publish: 'nav.publishIdea',
  ideas: 'nav.ideas',
  minds: 'nav.minds',
  rules: 'nav.rules',
  latest: 'nav.newsLatest',
  bitcoin: 'nav.newsBitcoin',
  ethereum: 'nav.newsEthereum',
  assistant: 'nav.assistant',
};

/** Description key of an item: `<label key>Desc`. */
export const descKey = (i: Pick<MenuItem, 'labelKey'>): string => `${i.labelKey}Desc`;

/** The four menus, plus "Trợ lý AI" (7f): a standalone item in no mega-menu panel, listed by the drawer (AC-UI-09). */
export type Menus = Record<MenuSection, MenuItem[]> & { assistant: MenuItem };

/**
 * Items of the "Products", "Markets", "Community" and "News" menus (AC-UI-09, AC-UI-11). No href appears in two menus.
 * Only pages that exist are listed.
 */
export function useMenuItems(): Menus {
  const symbol = useLastSymbol((s) => s.symbol);
  const { pathname, hash, search } = useLocation();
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
  const community = (id: keyof typeof COMMUNITY_PATH): MenuItem => {
    const to = COMMUNITY_PATH[id];
    // `/ideas/new` is "Publish idea", not "Ideas".
    const active = id === 'ideas' ? is(to) && !is(COMMUNITY_PATH.publish) : is(to);
    return { id, section: 'community', to, active, icon: ICON[id], labelKey: LABEL_KEY[id] };
  };
  const coin = is('/news') ? new URLSearchParams(search).get('coin')?.toUpperCase() : undefined;
  const currentNews = coin === NEWS_COIN.bitcoin ? 'bitcoin' : coin === NEWS_COIN.ethereum ? 'ethereum' : 'latest';
  const news = (id: keyof typeof NEWS_COIN): MenuItem => {
    const to = NEWS_COIN[id] === null ? '/news' : `/news?coin=${NEWS_COIN[id]}`;
    return { id, section: 'news', to, active: is('/news') && id === currentNews, icon: ICON[id], labelKey: LABEL_KEY[id] };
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
    community: [community('publish'), community('ideas'), community('minds'), community('rules')],
    news: [news('latest'), news('bitcoin'), news('ethereum')],
    assistant: { id: 'assistant', section: 'products', to: '/assistant', active: is('/assistant'), icon: ICON.assistant, labelKey: LABEL_KEY.assistant },
  };
}

/** Pure helper for tests: the hrefs of all menus. */
export const menuHrefs = (m: Menus): string[] => [...m.products, ...m.markets, ...m.community, ...m.news, m.assistant].map((i) => i.to);
