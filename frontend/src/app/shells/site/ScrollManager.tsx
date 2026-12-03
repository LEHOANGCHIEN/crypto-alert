import { useEffect, useRef, type RefObject } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/** How long a `#hash` target is watched while the page above it is still loading, and how often. */
const HASH_RETRY_MS = 3000;
const HASH_RETRY_EVERY_MS = 100;

/**
 * The site pages scroll inside the shell container, not the window, so React Router cannot reset the scroll itself.
 * PUSH/REPLACE: go to the top, or bring the `#hash` element into view. A query-only change made by the page's own
 * controls (`state: KEEP_SCROLL`, e.g. a filter chip or a sort) keeps the position; every link click (header, footer,
 * menus) goes to the top. POP (Back/Forward): restore the position saved for that history entry (in memory, keyed by
 * `location.key`). Chart shell is not involved.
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
      const keep =
        navType !== 'POP' && last.pathname === location.pathname && (location.state as { keepScroll?: boolean } | null)?.keepScroll === true;
      if (!keep) el.scrollTop = 0;
      return;
    }
    // The sections above the target may still be loading (late data pushes it down): for up to 3 s, bring it back
    // whenever its top is outside the visible area. Stops at the user's first wheel / touch / key, or the next navigation.
    const shell = el;
    const apply = () => document.getElementById(id)?.scrollIntoView();
    const outOfView = () => {
      const target = document.getElementById(id);
      if (!target) return true;
      const top = target.getBoundingClientRect().top;
      const box = shell.getBoundingClientRect();
      return top < box.top - 1 || top >= box.bottom;
    };
    apply();
    let elapsed = 0;
    const timer = window.setInterval(() => {
      elapsed += HASH_RETRY_EVERY_MS;
      if (outOfView()) apply();
      if (elapsed >= HASH_RETRY_MS) stop();
    }, HASH_RETRY_EVERY_MS);
    function stop() {
      window.clearInterval(timer);
      shell.removeEventListener('wheel', stop);
      shell.removeEventListener('touchstart', stop);
      window.removeEventListener('keydown', stop);
    }
    shell.addEventListener('wheel', stop, { passive: true });
    shell.addEventListener('touchstart', stop, { passive: true });
    window.addEventListener('keydown', stop);
    return stop;
  }, [containerRef, location.key, location.hash, location.pathname, location.search, location.state, navType]);

  return null;
}
