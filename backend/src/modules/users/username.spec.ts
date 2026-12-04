import { pickUsername, RESERVED_USERNAMES, USERNAME_PATTERN, usernameBase } from './username';

/** The migration's SQL is checked with the same names in test/integration/username-backfill.int-spec.ts. */
import { USERNAME_CASES } from '../../../test/helpers/username-cases';

describe('usernames from display names', () => {
  it.each(USERNAME_CASES)('%j → %s', (name, expected) => {
    expect(usernameBase(name)).toBe(expected);
    expect(expected).toMatch(USERNAME_PATTERN);
  });

  it('a taken or reserved name gets the smallest free number and never more than 20 characters', () => {
    expect(pickUsername('an_nguyen', new Set())).toBe('an_nguyen');
    expect(pickUsername('an_nguyen', new Set(['an_nguyen', 'an_nguyen_1', 'an_nguyen_3']))).toBe('an_nguyen_2');
    for (const r of RESERVED_USERNAMES.filter((x) => x.length >= 3)) expect(pickUsername(r, new Set())).toBe(`${r}_1`);
    const long = 'a'.repeat(16);
    const taken = new Set([long, ...Array.from({ length: 999 }, (_, i) => `${long}_${i + 1}`)]);
    expect(pickUsername(long, taken)).toBe(`${'a'.repeat(15)}_1000`);
    expect(pickUsername('abcdefghijklmn_o', new Set(['abcdefghijklmn_o', ...Array.from({ length: 999 }, (_, i) => `abcdefghijklmn_o_${i + 1}`)]))).toBe('abcdefghijklmn_1000');
  });
});
