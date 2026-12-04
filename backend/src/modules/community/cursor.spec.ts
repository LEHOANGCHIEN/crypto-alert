import { decodeKeyset, decodePopular, encodeKeyset, encodePopular, toPage } from './cursor';

describe('community cursors', () => {
  const at = new Date('2026-12-04T10:00:00.123Z');

  it('round trips', () => {
    expect(decodeKeyset(encodeKeyset({ at, id: 7 }))).toEqual({ at, id: 7 });
    const popular = { at, id: 7, likes: 3, asOf: new Date('2026-12-04T11:00:00Z') };
    expect(decodePopular(encodePopular(popular))).toEqual(popular);
  });

  it('refuses anything else, also a cursor of the other list', () => {
    const b64 = (s: string) => Buffer.from(s).toString('base64url');
    for (const bad of ['', 'abc', b64('1'), b64('1.2.3'), b64('-1.2'), b64('1.x'), b64('1.99999999999'), b64("1';--.2"), encodePopular({ at, id: 1, likes: 0, asOf: at })]) expect(() => decodeKeyset(bad)).toThrow('VALIDATION_ERROR');
    expect(() => decodePopular(encodeKeyset({ at, id: 1 }))).toThrow('VALIDATION_ERROR');
  });

  it('toPage shows `limit` rows and points behind the last one', () => {
    expect(toPage([1, 2, 3], 2, String, (n) => `c${n}`)).toEqual({ items: ['1', '2'], nextCursor: 'c2' });
    expect(toPage([1, 2], 2, String, (n) => `c${n}`)).toEqual({ items: ['1', '2'], nextCursor: null });
    expect(toPage<number, string>([], 2, String, String)).toEqual({ items: [], nextCursor: null });
  });
});
