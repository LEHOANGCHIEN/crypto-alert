import { sanitizeReturnTo } from './return-to';

describe('sanitizeReturnTo', () => {
  it.each([
    ['/', '/'],
    ['/alerts', '/alerts'],
    ['/symbols/BTCUSDT?tab=1#x', '/symbols/BTCUSDT?tab=1#x'],
    ['/a/b/../c', '/a/b/../c'],
    ['/' + 'a'.repeat(511), '/' + 'a'.repeat(511)],
  ])('keeps the relative path %j', (input, out) => {
    expect(sanitizeReturnTo(input)).toBe(out);
  });

  it.each([
    ['https://evil.example'],
    ['//evil.example'],
    ['/\\evil.example'],
    ['\\\\evil.example'],
    ['evil.example'],
    ['alerts'],
    ['javascript:alert(1)'],
    ['/\t/evil.example'],
    ['/\n/evil.example'],
    ['/\r\nSet-Cookie: x=1'],
    ['/a\u0000b'],
    ['/a\u007fb'],
    ['/' + 'a'.repeat(512)],
    [''],
  ])('falls back to / for %j', (input) => {
    expect(sanitizeReturnTo(input)).toBe('/');
  });

  it('falls back to / for non-strings (missing, repeated or object query values)', () => {
    for (const v of [undefined, null, 5, ['/a', '/b'], { a: 1 }]) expect(sanitizeReturnTo(v)).toBe('/');
  });
});
