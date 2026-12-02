import { useEffect, useRef, type RefObject } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/**
 * The site pages scroll inside the shell container, not the window, so React Router cannot reset the scroll itself.
 * PUSH/REPLACE: go to the top, or bring the `#hash` element into view; a change of only the query string on the same
 * page (a filter chip, a sort) keeps the position, otherwise every filter click would jump the page to the top. POP (Back/Forward): restore the position saved
 * for that history entry (in memory, keyed by `location.key`). Chart shell is not involved.
 */
export function ScrollManager({ containerRef }: { containerRef: RefObject<HTMLElement | null> }) {
  const location = useLocation();
  const navType = useNavigationType();
  const positions = useRef(new Map<string, number>());
  const currentKey = useRef(location.key);
  const lastPath = useRef({ pathname: location.pathname, search: location.search });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onScroll = () => positions.current.set(currentKey.current, el.scrollTop);
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [containerRef]);

  // useEffect (not layout): the container ref of the parent is attached only after children's layout effects ran (first mount).
  useEffect(() => {
    const el = containerRef.current;
    currentKey.current = location.key;
    const last = lastPath.current;
    lastPath.current = { pathname: location.pathname, search: location.search };
    if (!el) return;
    const saved = positions.current.get(location.key);
    if (navType === 'POP' && saved !== undefined) {
      el.scrollTop = saved;
      return;
    }
    const id = decodeURIComponent(location.hash.slice(1));
    if (!id) {
      const queryOnly = navType !== 'POP' && last.pathname === location.pathname && last.search !== location.search;
      if (!queryOnly) el.scrollTop = 0;
      return;
    }
    // Lazy pages may still be loading when the hash is applied: retry while the layout settles (cancelled on the next navigation).
    const apply = () => document.getElementById(id)?.scrollIntoView();
    apply();
    const timers = [100, 300, 700].map((ms) => window.setTimeout(apply, ms));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [containerRef, location.key, location.hash, location.pathname, location.search, navType]);

  return null;
}
