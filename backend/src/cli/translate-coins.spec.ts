import { parseLimit } from './translate-coins';

describe('translate-coins --limit', () => {
  it('accepts 1–60 only', () => {
    expect(parseLimit(['--limit', '1'])).toBe(1);
    expect(parseLimit(['--limit', '60'])).toBe(60);
    for (const argv of [[], ['--limit'], ['--limit', '0'], ['--limit', '61'], ['--limit', '-1'], ['--limit', 'all'], ['--limit', '1.5']]) expect(parseLimit(argv)).toBeNull();
  });
});
