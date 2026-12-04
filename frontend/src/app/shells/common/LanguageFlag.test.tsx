import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LanguageFlag } from './LanguageFlag';

/** Vietnam flag (owner, 2026-12-05): the star's centre is where the diagonals cross, its circumscribed radius 1/5 of the length. */
describe('LanguageFlag vi star', () => {
  const { container } = render(<LanguageFlag locale="vi" />);
  const points = container
    .querySelector('polygon')!
    .getAttribute('points')!
    .trim()
    .split(/\s+/)
    .map((p) => p.split(',').map(Number) as [number, number]);
  const distance = ([x, y]: [number, number]) => Math.hypot(x - 15, y - 10);

  it('has 5 outer points 6 from (15,10) and 5 inner points 2.29 from it', () => {
    expect(points).toHaveLength(10);
    points.forEach((p, i) => expect(Math.abs(distance(p) - (i % 2 === 0 ? 6 : 2.29)), `point ${i}`).toBeLessThanOrEqual(0.05));
  });

  it('the outer points average to the centre (15,10)', () => {
    const outer = points.filter((_, i) => i % 2 === 0);
    const mean = [0, 1].map((k) => outer.reduce((sum, p) => sum + p[k], 0) / outer.length);
    expect(Math.abs(mean[0] - 15)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(mean[1] - 10)).toBeLessThanOrEqual(0.05);
  });
});
