/**
 * Navigation state for a query-only change made by a page's own controls (filter chips, sort, tabs, presets):
 * the site shell keeps the scroll position (ScrollManager). Links never set it, so a link click goes to the top.
 */
export const KEEP_SCROLL = { keepScroll: true } as const;
