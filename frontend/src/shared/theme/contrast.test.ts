import { describe, expect, it } from 'vitest';
import css from './tokens.css?raw';

/**
 * WCAG contrast of every text/background pair the app uses, computed from the token values: ≥ 4.5:1 for body text,
 * ≥ 3:1 for large text, in both themes. Disabled controls are exempt.
 */
type Rgb = [number, number, number];
type Color = { rgb: Rgb; alpha: number };

function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {\n  --color-bg`);
  const block = css.slice(start, css.indexOf('\n}', start));
  return Object.fromEntries([...block.matchAll(/--color-([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]));
}

const dark = tokens('@theme');
const THEMES = { dark, light: { ...dark, ...tokens(":root[data-theme='light']") } };

function parse(value: string): Color {
  if (value.startsWith('#')) return { rgb: [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)) as Rgb, alpha: 1 };
  const [r, g, b, alpha] = [...value.matchAll(/[\d.]+/g)].map((m) => Number(m[0]));
  return { rgb: [r, g, b], alpha };
}
const over = (top: Color, bottom: Rgb): Rgb => bottom.map((b, i) => top.alpha * top.rgb[i] + (1 - top.alpha) * b) as Rgb;
const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const PAGE = ['bg', 'surface', 'surface-2'];
const HEAT = ['down-3', 'down-2', 'down-1', 'neutral', 'up-1', 'up-2', 'up-3'];
/** [text token, background token (a translucent one is laid over `base`), minimum ratio, base] */
const PAIRS: [fg: string, bg: string, min: number, base?: string][] = [
  ...['text', 'text-muted', 'text-faint', 'accent', 'danger', 'warning', 'up', 'down'].flatMap((fg) => PAGE.map((bg): [string, string, number] => [fg, bg, 4.5])),
  ['text', 'surface-3', 4.5],
  ['text-muted', 'surface-3', 4.5],
  ['bg', 'accent', 4.5], // primary buttons
  ['bg', 'warning', 4.5], // connection banner
  ['hero-text', 'accent', 3], // large hero button
  ...PAGE.flatMap((base): [string, string, number, string][] => [
    ['up', 'up-soft', 4.5, base],
    ['down', 'down-soft', 4.5, base],
    ['text', 'accent-soft', 4.5, base],
  ]),
  ...HEAT.map((h): [string, string, number] => ['text', `heat-${h}`, 4.5]),
];

describe.each(Object.entries(THEMES))('%s theme contrast', (_theme, t) => {
  it('reads the tokens', () => {
    expect(t.bg).toMatch(/^#[0-9a-f]{6}$/);
    expect(t['up-soft']).toMatch(/^rgba\(/);
  });

  it.each(PAIRS)('%s on %s ≥ %s', (fg, bg, min, base) => {
    const background = over(parse(t[bg]), parse(t[base ?? 'bg']).rgb);
    expect(ratio(parse(t[fg]).rgb, background)).toBeGreaterThanOrEqual(min);
  });
});
