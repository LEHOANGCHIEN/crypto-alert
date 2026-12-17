import { describe, expect, it } from 'vitest';
import { heroSources, heroVariant, MOBILE_QUERY } from './heroMedia';

describe('hero media (AC-SITE-07)', () => {
  it('uses the 960 files below 1024 px and the 1920 files above', () => {
    expect(MOBILE_QUERY).toBe('(max-width: 1023px)');
    expect(heroVariant(true)).toBe('960');
    expect(heroVariant(false)).toBe('1920');
  });

  it('lists WebM first, then MP4, both under /media', () => {
    const s = heroSources('1920');
    expect(s.map((x) => x.src)).toEqual(['/media/hero-earth-1920.webm', '/media/hero-earth-1920.mp4']);
    expect(s[0].type).toContain('webm');
    expect(s[1].type).toBe('video/mp4');
  });
});
