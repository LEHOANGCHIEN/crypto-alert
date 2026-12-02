import { hashEmailToken, newEmailToken } from './email-token.service';

describe('email token helpers', () => {
  it('raw tokens are 43 base64url chars and unique; the hash is SHA-256 hex', () => {
    const a = newEmailToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newEmailToken()).not.toBe(a);
    expect(hashEmailToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashEmailToken(a)).not.toBe(a);
    expect(hashEmailToken('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});
