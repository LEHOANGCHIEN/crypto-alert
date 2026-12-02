import { describe, expect, it } from 'vitest';
import { TOKEN_RE, parseFragmentToken, takeFragmentToken } from './fragment-token';

const token = 'Ab-_'.repeat(10) + 'xyz';

describe('fragment token', () => {
  it('parses #token= and ignores everything else', () => {
    expect(parseFragmentToken(`#token=${token}`)).toBe(token);
    expect(parseFragmentToken('')).toBeNull();
    expect(parseFragmentToken('#other=1')).toBeNull();
    expect(TOKEN_RE.test(token)).toBe(true);
    expect(TOKEN_RE.test(token + 'a')).toBe(false);
    expect(TOKEN_RE.test('+'.repeat(43))).toBe(false);
  });

  it('removes the fragment from the address bar at once and keeps the path and query', () => {
    const calls: unknown[][] = [];
    const win = {
      location: { hash: `#token=${token}`, pathname: '/reset-password', search: '?a=1' },
      history: { state: { idx: 3 }, replaceState: (...args: unknown[]) => calls.push(args) },
    } as unknown as Window;
    expect(takeFragmentToken(win)).toBe(token);
    expect(calls).toEqual([[{ idx: 3 }, '', '/reset-password?a=1']]);
  });

  it('does nothing when there is no fragment', () => {
    const calls: unknown[][] = [];
    const win = { location: { hash: '', pathname: '/x', search: '' }, history: { state: null, replaceState: (...a: unknown[]) => calls.push(a) } } as unknown as Window;
    expect(takeFragmentToken(win)).toBeNull();
    expect(calls).toEqual([]);
  });
});
