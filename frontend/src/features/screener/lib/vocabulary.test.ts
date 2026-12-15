import fixture from '../../../../../backend/src/modules/screener/fixtures/screener-vocabulary.json';
import type { ScreenerRow } from '../../../shared/api/types';
import { TAB_COLUMNS, type SortId } from './columns';
import { FILTER_VALUES, filterRows, isLowLiquidity, LOW_LIQUIDITY_USDT, RATING_VALUES, sortRows, type Filters } from './filters';
import { toSearchParams, type Dir } from './state';

/**
 * The assistant and the text filter screen coins on the server with a port of this vocabulary (backend screener-query.ts,
 * reviews/phase-7f-assistant.decision.md §3). Both sides are checked against the same fixture, so a change on one side fails a test.
 */
const rows = fixture.rows as unknown as ScreenerRow[];
const symbols = (rs: ScreenerRow[]) => rs.map((r) => r.symbol);
type Screen = { filters: Filters; sort: SortId; dir: Dir };

describe('screener vocabulary = backend port (fixtures/screener-vocabulary.json)', () => {
  it('has the same values, ratings, sort keys and low-liquidity limit', () => {
    expect(FILTER_VALUES).toEqual(fixture.filterValues);
    expect([...RATING_VALUES]).toEqual(fixture.ratingValues);
    expect([...new Set([...Object.values(TAB_COLUMNS).flat(), 'absChange24h', 'absFunding'])].sort()).toEqual(fixture.sortIds);
    expect(LOW_LIQUIDITY_USDT).toBe(fixture.lowLiquidityUsdt);
  });

  it.each(Object.entries(fixture.filters))('%s matches the same rows', (key, expected) => {
    const [k, v] = key.split('=');
    const f = (k === 'rating' ? { rating: [v] } : { [k]: v }) as Filters;
    expect(symbols(filterRows(rows, f))).toEqual(expected);
  });

  it.each(Object.entries(fixture.sorts))('sort %s gives the same order', (key, expected) => {
    const [sort, dir] = key.split(':') as [SortId, Dir];
    expect(symbols(sortRows(rows, sort, dir))).toEqual(expected);
  });

  it('screens (low liquidity hidden, filtered, sorted) give the same rows', () => {
    for (const s of fixture.screens as (Screen & { expected: string[] })[]) {
      expect(symbols(sortRows(filterRows(rows.filter((r) => !isLowLiquidity(r)), s.filters), s.sort, s.dir))).toEqual(s.expected);
    }
  });

  it('the page writes the same URL for a custom screen', () => {
    for (const p of fixture.paths as (Screen & { path: string })[]) {
      const params = toSearchParams({ tab: 'overview', preset: null, filters: p.filters, sort: p.sort, dir: p.dir, liquidity: false });
      expect(`/screener?${params.toString()}`).toBe(p.path);
    }
  });
});
