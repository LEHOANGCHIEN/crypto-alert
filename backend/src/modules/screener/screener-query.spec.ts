import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FILTER_VALUES, LOW_LIQUIDITY_USDT, matches, RATING_VALUES, screen, screenerPath, SORT_IDS, sortRows, type Dir, type Filters, type SortId } from './screener-query';
import type { ScreenerRow } from './screener.service';

type Screen = { filters: Filters; sort: SortId; dir: Dir; expected: string[] };
type Fixture = {
  filterValues: Record<string, string[]>;
  ratingValues: string[];
  sortIds: string[];
  lowLiquidityUsdt: number;
  rows: unknown[];
  filters: Record<string, string[]>;
  sorts: Record<string, string[]>;
  screens: Screen[];
  paths: (Omit<Screen, 'expected'> & { path: string })[];
};
/** The same fixture is checked by the frontend (features/screener/lib/vocabulary.test.ts): both sides equal the documented buckets. */
const fixture = JSON.parse(readFileSync(join(__dirname, 'fixtures/screener-vocabulary.json'), 'utf8')) as Fixture;
const rows = fixture.rows as unknown as ScreenerRow[];
const symbols = (rs: ScreenerRow[]) => rs.map((r) => r.symbol);

describe('screener vocabulary port (reviews/phase-7f-assistant.decision.md §3)', () => {
  it('has exactly the documented values, ratings, sort keys and low-liquidity limit', () => {
    expect(FILTER_VALUES).toEqual(fixture.filterValues);
    expect([...RATING_VALUES]).toEqual(fixture.ratingValues);
    expect([...SORT_IDS].sort()).toEqual(fixture.sortIds);
    expect(LOW_LIQUIDITY_USDT).toBe(fixture.lowLiquidityUsdt);
  });

  it.each(Object.entries(fixture.filters))('%s matches the documented rows', (key, expected) => {
    const [k, v] = key.split('=');
    const f = (k === 'rating' ? { rating: [v] } : { [k]: v }) as Filters;
    expect(symbols(rows.filter((r) => matches(r, f)))).toEqual(expected);
  });

  it.each(Object.entries(fixture.sorts))('sort %s: nulls last, ties keep the input order', (key, expected) => {
    const [sort, dir] = key.split(':') as [SortId, Dir];
    expect(symbols(sortRows(rows, sort, dir))).toEqual(expected);
  });

  it('screens hide low-liquidity pairs, then filter and sort', () => {
    for (const s of fixture.screens) expect(symbols(screen(rows, s.filters, s.sort, s.dir))).toEqual(s.expected);
  });

  it('paths are what the page writes for a custom screen', () => {
    for (const p of fixture.paths) expect(screenerPath(p.filters, p.sort, p.dir)).toBe(p.path);
  });
});
