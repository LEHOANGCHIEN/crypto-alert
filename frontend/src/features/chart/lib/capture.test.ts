import { describe, expect, it } from 'vitest';
import { fitSize } from './capture';

describe('fitSize', () => {
  it('keeps what fits, shrinks what does not, enlarges what is too small', () => {
    expect(fitSize(1200, 700)).toEqual({ width: 1200, height: 700 });
    expect(fitSize(3200, 1800)).toEqual({ width: 1600, height: 900 });
    expect(fitSize(1000, 2800)).toEqual({ width: 500, height: 1400 });
    expect(fitSize(160, 120)).toEqual({ width: 200, height: 150 });
  });
});
