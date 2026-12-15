import { nextMockSettlement } from './mock-derivatives.provider';

describe('nextMockSettlement', () => {
  const boundary = Date.parse('2026-12-15T16:00:00Z');
  const EIGHT_H = 8 * 3_600_000;

  it('skips a settlement that is less than 10 minutes away', () => {
    expect(nextMockSettlement(boundary - 3_000)).toBe(boundary + EIGHT_H);
    expect(nextMockSettlement(boundary - 9 * 60_000)).toBe(boundary + EIGHT_H);
  });

  it('keeps a settlement that is more than 10 minutes away', () => {
    expect(nextMockSettlement(boundary - 11 * 60_000)).toBe(boundary);
    expect(nextMockSettlement(boundary - 1)).toBe(boundary + EIGHT_H);
  });

  it('exactly on a boundary → the one after the next', () => {
    expect(nextMockSettlement(boundary)).toBe(boundary + EIGHT_H);
  });
});
