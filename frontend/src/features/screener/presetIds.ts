/** Preset ids of AC-SCR-03 (also the "Collections" pills of the overview page, AC-OVW-05). */
export const PRESET_IDS = [
  'all', 'large-cap', 'small-cap', 'most-traded', 'top-movers', 'near-52w-high', 'near-52w-low', 'oversold', 'overbought',
  'high-oi', 'extreme-funding', 'big-liquidations', 'low-supply', 'most-expensive',
] as const;
export type PresetId = (typeof PRESET_IDS)[number];
