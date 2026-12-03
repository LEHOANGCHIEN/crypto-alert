import { describe, expect, it } from 'vitest';
import { matchOptions } from './FilterChip';

const options = [
  { id: 'A', label: 'WBTC', hint: 'Wrapped Bitcoin' },
  { id: 'B', label: 'BTC', hint: 'Bitcoin' },
  { id: 'C', label: 'BTCST' },
  { id: 'D', label: 'ETH', hint: 'Ethereum' },
];

describe('matchOptions', () => {
  it('best match first: equal, label prefix, hint prefix, contains', () => {
    expect(matchOptions(options, ' btc ').map((o) => o.label)).toEqual(['BTC', 'BTCST', 'WBTC']);
    expect(matchOptions(options, 'bitcoin').map((o) => o.label)).toEqual(['BTC', 'WBTC']);
    expect(matchOptions(options, 'zzz')).toEqual([]);
  });
  it('lists the first 50 without a query', () => {
    expect(matchOptions(options, '')).toEqual(options);
    expect(matchOptions(Array.from({ length: 80 }, (_, i) => ({ id: String(i), label: `C${i}` })), '')).toHaveLength(50);
  });
});
