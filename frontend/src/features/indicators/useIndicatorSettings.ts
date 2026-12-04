import { create } from 'zustand';
import { INDICATORS_STORAGE_KEY, parseSettings, type IndicatorSettings, type MaSetting } from './settings';

function load(): IndicatorSettings {
  try {
    return parseSettings(localStorage.getItem(INDICATORS_STORAGE_KEY));
  } catch {
    return parseSettings(null);
  }
}

function save(s: IndicatorSettings): void {
  try {
    localStorage.setItem(INDICATORS_STORAGE_KEY, JSON.stringify(s));
  } catch {
    // storage unavailable (private mode): settings still apply for this page
  }
}

type Store = {
  /** What the chart shows: the user's own settings, or those of an idea while its chart is open. */
  settings: IndicatorSettings;
  /** Shows other settings without saving anything (chart of an idea, AC-COMM-03). */
  show: (settings: IndicatorSettings) => void;
  /** Back to the user's own settings. */
  restore: () => void;
  setMaEnabled: (slot: number, enabled: boolean) => void;
  setMaPeriod: (slot: number, period: number) => void;
  setRsi: (enabled: boolean) => void;
  setMacd: (enabled: boolean) => void;
  setVolume: (enabled: boolean) => void;
};

/**
 * Indicator settings of this browser (localStorage `crypto-alert.indicators`). Only a change made by the user is saved, and only that
 * change: with the chart of an idea open, the idea's other settings never reach the storage.
 */
export const useIndicatorSettings = create<Store>((set, get) => {
  let own = load();
  const update = (change: (s: IndicatorSettings) => IndicatorSettings) => {
    own = change(own);
    save(own);
    set({ settings: change(get().settings) });
  };
  const changeMa = (slot: number, patch: Partial<MaSetting>) => update((s) => ({ ...s, ma: s.ma.map((m, i) => (i === slot ? { ...m, ...patch } : m)) }));
  return {
    settings: own,
    show: (settings) => set({ settings }),
    restore: () => set({ settings: own }),
    setMaEnabled: (slot, enabled) => changeMa(slot, { enabled }),
    setMaPeriod: (slot, period) => changeMa(slot, { period }),
    setRsi: (rsi) => update((s) => ({ ...s, rsi })),
    setMacd: (macd) => update((s) => ({ ...s, macd })),
    setVolume: (volume) => update((s) => ({ ...s, volume })),
  };
});
