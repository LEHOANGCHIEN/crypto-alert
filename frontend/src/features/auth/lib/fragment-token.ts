import { useEffect, useRef, useState } from 'react';

/** API.md §3.1.2: 32 random bytes, base64url. */
export const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/** `#token=<raw>` → `<raw>` (null when absent). Pure. */
export function parseFragmentToken(hash: string): string | null {
  return new URLSearchParams(hash.replace(/^#/, '')).get('token');
}

/**
 * Reads the token from the URL fragment and removes the fragment from the address bar at once (the token never stays in the
 * URL, the history entry or a copied link). The token is only ever sent in a JSON body.
 */
export function takeFragmentToken(win: Pick<Window, 'location' | 'history'> = window): string | null {
  const token = parseFragmentToken(win.location.hash);
  if (win.location.hash !== '') win.history.replaceState(win.history.state, '', win.location.pathname + win.location.search);
  return token;
}

/**
 * `undefined` until the first effect has run, then the token or null. React StrictMode runs effects twice: the ref keeps the
 * first read, so the second run cannot lose the token (the fragment is already gone) or read it again. A later fragment
 * navigation to the same page (a second link pasted into the address bar) is a `hashchange` and is read the same way.
 */
export function useFragmentToken(): string | null | undefined {
  const initial = useRef(false);
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!initial.current) {
      initial.current = true;
      setToken(takeFragmentToken());
    }
    const onHashChange = () => {
      if (window.location.hash !== '') setToken(takeFragmentToken());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  return token;
}
