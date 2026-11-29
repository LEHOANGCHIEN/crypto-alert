import { MULTI_KEYS, SINGLE_KEYS, FILTER_VALUES, RATING_VALUES, hasFilters, type Filters, type MultiFilterKey, type SingleFilterKey } from './filters';
import { TABS, TAB_COLUMNS, type SortId, type TabId } from './columns';

export type Dir = 'asc' | 'desc';
import { PRESET_IDS as PRESET_ID_LIST, type PresetId } from '../presetIds';

type Preset = { filters: Filters; sort: SortId; dir: Dir };

/** AC-SCR-03: what each preset sets. */
export const PRESETS: Record<PresetId, Preset> = {
  all: { filters: {}, sort: 'marketCap', dir: 'desc' },
  'large-cap': { filters: { cap: 'gt10b' }, sort: 'marketCap', dir: 'desc' },
  'small-cap': { filters: { cap: 'lt1b' }, sort: 'marketCap', dir: 'asc' },
  'most-traded': { filters: {}, sort: 'volume24h', dir: 'desc' },
  'top-movers': { filters: {}, sort: 'absChange24h', dir: 'desc' },
  'near-52w-high': { filters: { near: 'high' }, sort: 'fromHigh52w', dir: 'desc' },
  'near-52w-low': { filters: { near: 'low' }, sort: 'fromHigh52w', dir: 'asc' },
  oversold: { filters: { rsi: 'lt30' }, sort: 'rsi', dir: 'asc' },
  overbought: { filters: { rsi: 'gt70' }, sort: 'rsi', dir: 'desc' },
  'high-oi': { filters: {}, sort: 'openInterest', dir: 'desc' },
  'extreme-funding': { filters: { funding: 'extreme' }, sort: 'absFunding', dir: 'desc' },
  'big-liquidations': { filters: {}, sort: 'liquidations', dir: 'desc' },
  'low-supply': { filters: {}, sort: 'circulating', dir: 'asc' },
  'most-expensive': { filters: {}, sort: 'price', dir: 'desc' },
};
export const PRESET_IDS: readonly PresetId[] = PRESET_ID_LIST;

/** `liquidity`: true = `?liquidity=all` (low-liquidity pairs shown); it is a view option, not a filter, so it never leaves a preset. */
export type ScreenerState = { tab: TabId; preset: PresetId | null; filters: Filters; sort: SortId; dir: Dir; liquidity: boolean };

const isPreset = (v: string | null): v is PresetId => v !== null && v in PRESETS;
const SORT_IDS = new Set<string>([...Object.values(TAB_COLUMNS).flat(), 'absChange24h', 'absFunding']);

const sortFor = (preset: PresetId): { sort: SortId; dir: Dir } => ({ sort: PRESETS[preset].sort, dir: PRESETS[preset].dir });

/**
 * URL → state. `?preset=<id>` alone expands to that preset's filters and sort; any explicit `sort` / filter parameter makes
 * the screen custom (no preset). No parameters at all = the `all` preset (sorted by market cap, descending).
 */
export function parseState(params: URLSearchParams): ScreenerState {
  const tabParam = params.get('tab');
  const tab: TabId = (TABS as string[]).includes(tabParam ?? '') ? (tabParam as TabId) : 'overview';
  const liquidity = params.get('liquidity') === 'all';
  const presetParam = params.get('preset');
  const preset: PresetId | null = isPreset(presetParam) ? presetParam : null;
  const filters: Filters = {};
  for (const k of SINGLE_KEYS) {
    const v = params.get(k);
    if (v !== null && (FILTER_VALUES[k] as readonly string[]).includes(v)) (filters as Record<string, string>)[k] = v;
  }
  const rating = (params.get('rating') ?? '').split(',').filter((v) => (RATING_VALUES as readonly string[]).includes(v));
  if (rating.length > 0) filters.rating = rating;
  const cat = (params.get('cat') ?? '').split(',').filter(Boolean);
  if (cat.length > 0) filters.cat = cat;
  const sortParam = params.get('sort');
  const dirParam = params.get('dir');
  const explicitSort = sortParam !== null && SORT_IDS.has(sortParam);
  const hasExplicit = explicitSort || hasFilters(filters);
  if (preset && !hasExplicit) return { tab, preset, filters: { ...PRESETS[preset].filters }, ...sortFor(preset), liquidity };
  if (!preset && !hasExplicit && dirParam === null) return { tab, preset: 'all', filters: {}, ...sortFor('all'), liquidity };
  return { tab, preset: null, filters, sort: explicitSort ? (sortParam as SortId) : 'marketCap', dir: dirParam === 'asc' || dirParam === 'desc' ? dirParam : 'desc', liquidity };
}

/** State → URL (defaults are not written; `preset` only while nothing was changed after choosing it). */
export function toSearchParams(state: ScreenerState): URLSearchParams {
  const p = new URLSearchParams();
  if (state.tab !== 'overview') p.set('tab', state.tab);
  if (state.liquidity) p.set('liquidity', 'all');
  if (state.preset && state.preset !== 'all') {
    p.set('preset', state.preset);
    return p;
  }
  if (state.preset === 'all') return p;
  for (const k of SINGLE_KEYS) if (state.filters[k] !== undefined) p.set(k, state.filters[k] as string);
  for (const k of MULTI_KEYS as MultiFilterKey[]) if ((state.filters[k]?.length ?? 0) > 0) p.set(k, (state.filters[k] as string[]).join(','));
  p.set('sort', state.sort);
  p.set('dir', state.dir);
  return p;
}

/** Any change of a filter or the sort leaves the preset: its filters/sort become explicit and `preset` is gone ("Custom screen"). */
export function customize(state: ScreenerState, change: Partial<Pick<ScreenerState, 'filters' | 'sort' | 'dir'>>): ScreenerState {
  return { ...state, ...change, preset: null };
}

export function withPreset(state: ScreenerState, preset: PresetId): ScreenerState {
  return { tab: state.tab, preset, filters: { ...PRESETS[preset].filters }, ...sortFor(preset), liquidity: state.liquidity };
}

/** Header click: first click sorts descending, a second click on the same column ascending, a third descending again. */
export function nextSort(state: ScreenerState, column: SortId): { sort: SortId; dir: Dir } {
  return state.sort === column ? { sort: column, dir: state.dir === 'desc' ? 'asc' : 'desc' } : { sort: column, dir: 'desc' };
}

/** Title key: the preset's name, "Custom screen" after a change, "all" with no parameters. */
export const titleKey = (state: ScreenerState): string => (state.preset ? `screener.preset.${state.preset}` : 'screener.custom');

export type { SingleFilterKey };
