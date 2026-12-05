/**
 * Numbers written in a text, in Vietnamese or English format (reviews/phase-7f-assistant.decision.md §5, plan §10).
 *
 * A token is not glued to a letter or digit on either side. An optional suffix (k, nghìn, ngàn ×1e3; tr, triệu, m, million ×1e6) only
 * counts when no letter or digit follows it — a Unicode lookahead, not `\b`, so "55 trước", "55 mét" and "55 trên" are plain 55.
 * Every valid reading of an ambiguous token is returned ("55.000" → 55000 and 55): the number is written in the text either way.
 */
const TOKEN = /(?<![\p{L}\p{N}])(\d(?:[\d.,]*\d)?)(?:\s?(nghìn|ngàn|triệu|million|tr|k|m)(?![\p{L}\p{N}]))?(?![\p{L}\p{N}])/giu;

const MULTIPLIER: Record<string, number> = { k: 1e3, nghìn: 1e3, ngàn: 1e3, tr: 1e6, triệu: 1e6, m: 1e6, million: 1e6 };

const VI_GROUPED = /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/; // 59.933,34
const EN_GROUPED = /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/; // 59,933.34
const ONE_DECIMAL_MARK = /^\d+[.,]\d+$/; // 3,5 · 1.2

export type NumberToken = { raw: string; values: number[] };

/** The readings of one number without its suffix, Vietnamese reading first for `vi`, English first for `en`. */
export function readings(raw: string, locale: 'vi' | 'en' = 'vi'): number[] {
  if (/^\d+$/.test(raw)) return [Number(raw)];
  const vi = VI_GROUPED.test(raw) ? [Number(raw.replace(/\./g, '').replace(',', '.'))] : [];
  const en = EN_GROUPED.test(raw) ? [Number(raw.replace(/,/g, ''))] : [];
  const plain = ONE_DECIMAL_MARK.test(raw) ? [Number(raw.replace(',', '.'))] : [];
  const ordered = locale === 'vi' ? [...vi, ...plain, ...en] : [...en, ...plain, ...vi];
  return [...new Set(ordered.filter((v) => Number.isFinite(v)))];
}

/** Every number token of `text` with its readings (tokens without a valid reading are left out). */
export function numberTokens(text: string, locale: 'vi' | 'en' = 'vi'): NumberToken[] {
  const out: NumberToken[] = [];
  for (const m of text.normalize('NFC').matchAll(TOKEN)) {
    const factor = m[2] ? MULTIPLIER[m[2].toLowerCase()] : 1;
    const values = readings(m[1], locale).map((v) => roundFloat(v * factor));
    if (values.length > 0) out.push({ raw: m[0], values });
  }
  return out;
}

/** All readings of all numbers of `text`. */
export const numbersIn = (text: string, locale: 'vi' | 'en' = 'vi'): number[] => [...new Set(numberTokens(text, locale).flatMap((t) => t.values))];

/** Equal within 1e-8 relative (decision §5). */
export const sameNumber = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-8 * Math.max(Math.abs(a), Math.abs(b));

/** Is `value` written in `text` (in any reading)? */
export const isNumberInText = (value: number, text: string): boolean => numbersIn(text).some((n) => sameNumber(n, value));

/** 1.5 × 1e6 = 1500000 exactly, not 1499999.9999999998. */
const roundFloat = (v: number): number => Number(v.toPrecision(15));
