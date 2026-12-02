import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Theme } from '../api/types';
import { resolveTheme } from '../settings/settings';

export type { Theme };
/** The theme as shown (`system` already resolved). */
export type ResolvedTheme = 'dark' | 'light';
const STORAGE_KEY = 'crypto-alert.theme';

function readStoredTheme(): Theme {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v === 'dark' || v === 'light' || v === 'system') return v;
  } catch {
    /* storage unavailable: fall back to default */
  }
  return 'dark'; // first visit is dark (AC-THEME-01)
}

const systemQuery = () => (typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null);
const systemIsDark = (): boolean => systemQuery()?.matches ?? true;

/** Writes the theme to <html> immediately, so code that reads CSS variables right after a change (the chart) sees the new values. */
function applyTheme(t: ResolvedTheme): void {
  document.documentElement.dataset.theme = t;
}

type ThemeContextValue = {
  /** Resolved theme: what is on screen (dark or light). */
  theme: ResolvedTheme;
  /** The user's choice, including `system`. */
  preference: Theme;
  setTheme: (t: Theme) => void;
  /** Explicitly switches to the opposite of what is shown (chart header toggle). */
  toggleTheme: () => void;
};
const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<Theme>(() => {
    const initial = readStoredTheme();
    applyTheme(resolveTheme(initial, systemIsDark()));
    return initial;
  });
  const [osDark, setOsDark] = useState<boolean>(systemIsDark);

  // `system` follows the OS live (AC-SET-03).
  useEffect(() => {
    const q = systemQuery();
    if (!q) return;
    const onChange = (e: MediaQueryListEvent) => setOsDark(e.matches);
    q.addEventListener('change', onChange);
    return () => q.removeEventListener('change', onChange);
  }, []);

  const theme = resolveTheme(preference, osDark);
  applyTheme(theme); // synchronously in render, so the chart effects of this commit already read the new variables

  const setTheme = useCallback((t: Theme) => {
    applyTheme(resolveTheme(t, systemIsDark()));
    setPreference(t);
    try {
      localStorage.setItem(STORAGE_KEY, t);
    } catch {
      /* ignore */
    }
  }, []);
  const toggleTheme = useCallback(() => setTheme(theme === 'dark' ? 'light' : 'dark'), [theme, setTheme]);

  const value = useMemo(() => ({ theme, preference, setTheme, toggleTheme }), [theme, preference, setTheme, toggleTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
