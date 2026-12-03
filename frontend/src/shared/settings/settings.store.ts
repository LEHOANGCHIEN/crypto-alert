import { create } from 'zustand';
import {
  parseStoredSettings,
  resolveReduceMotion,
  SETTINGS_STORAGE_KEY,
  type StoredSettings,
} from './settings';

type SettingsState = StoredSettings & {
  /** The OS asks for reduced motion (`prefers-reduced-motion: reduce`), live. */
  osReduceMotion: boolean;
  /** Applies values, stores them in the browser (guest storage) and updates `<html>`. */
  patch: (p: Partial<StoredSettings>) => void;
};

function readStorage(): StoredSettings {
  try {
    return parseStoredSettings(localStorage.getItem(SETTINGS_STORAGE_KEY));
  } catch {
    return parseStoredSettings(null);
  }
}

function writeStorage(s: StoredSettings): void {
  try {
    const { fontSize, reduceMotion, numberFormat, defaultInterval, timezone } = s;
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ fontSize, reduceMotion, numberFormat, defaultInterval, timezone }));
  } catch {
    /* storage unavailable: the setting still applies for this tab */
  }
}

/** `<html data-font-size>` and `<html data-reduce-motion>`: what the CSS tokens react to. */
function applyRoot(fontSize: StoredSettings['fontSize'], reduceMotion: boolean): void {
  const root = document.documentElement;
  root.dataset.fontSize = fontSize;
  root.dataset.reduceMotion = String(reduceMotion);
}

const osQuery = () => (typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null);

const initial = readStorage();
const initialOs = osQuery()?.matches ?? false;
applyRoot(initial.fontSize, resolveReduceMotion(initial.reduceMotion, initialOs)); // before the first render: no flash

export const useSettings = create<SettingsState>((set, get) => ({
  ...initial,
  osReduceMotion: initialOs,
  patch(p) {
    const next = { ...get(), ...p };
    set(p);
    writeStorage(next);
    applyRoot(next.fontSize, resolveReduceMotion(next.reduceMotion, next.osReduceMotion));
  },
}));

// The OS preference can change while the page is open (AC-SET-04).
osQuery()?.addEventListener('change', (e) => {
  const s = useSettings.getState();
  useSettings.setState({ osReduceMotion: e.matches });
  applyRoot(s.fontSize, resolveReduceMotion(s.reduceMotion, e.matches));
});

/** Effective reduced motion (switch or OS) for components. */
export const useReduceMotion = (): boolean => useSettings((s) => resolveReduceMotion(s.reduceMotion, s.osReduceMotion));
