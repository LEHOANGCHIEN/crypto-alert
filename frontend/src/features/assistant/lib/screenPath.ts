import type { ScreenAction } from '../../../shared/api/types';
import type { Filters } from '../../screener/lib/filters';
import type { SortId } from '../../screener/lib/columns';
import { customize, parseState, toSearchParams } from '../../screener/lib/state';

/** "Mở trong Screener": the /screener address of a screen card, built exactly as the chips would build it. */
export function screenPath(action: Pick<ScreenAction, 'filters' | 'sort' | 'dir'>): string {
  const state = customize(parseState(new URLSearchParams()), { filters: action.filters as Filters, sort: action.sort as SortId, dir: action.dir });
  const query = toSearchParams(state).toString();
  return query === '' ? '/screener' : `/screener?${query}`;
}
