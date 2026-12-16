/** Letters that only Vietnamese writing has: a tone mark, a hat/horn/breve, or đ (lower case; callers lower-case the word). */
const VI_DIACRITIC = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/u;
const WORD = /\p{Script=Latin}{2,}/gu;

/** Fewer words than this are too short to judge. */
export const VI_MIN_WORDS = 5;
/** A Vietnamese text has at least this share of words with a diacritic letter (tickers and names have none). */
export const VI_MIN_ACCENTED_SHARE = 0.2;

/** Vietnamese fields are stored composed (NFC), so "ế" is one character and the same text always compares equal. */
export const toNfc = (text: string): string => text.normalize('NFC');

/** The mock LLM marks its "Vietnamese" (English text behind this marker) so tests can read it: with the mock LLM such a text is never judged. */
export const MOCK_VI_MARKER = '[vi] ';

/**
 * True when a text that must be Vietnamese is written without diacritics (or is not Vietnamese at all, e.g. English): fewer than
 * 20 % of its words (runs of ≥ 2 Latin letters) carry a Vietnamese diacritic. A text of fewer than 5 words is never judged.
 * `mockMarkerAllowed` is true only when the LLM in use is the mock (Phase 8 §4e): a real model cannot switch the check off.
 */
export function lacksVietnameseDiacritics(text: string, mockMarkerAllowed: boolean): boolean {
  if (mockMarkerAllowed && text.startsWith(MOCK_VI_MARKER)) return false;
  const words = toNfc(text).match(WORD) ?? [];
  if (words.length < VI_MIN_WORDS) return false;
  const accented = words.filter((w) => VI_DIACRITIC.test(w.toLowerCase())).length;
  return accented / words.length < VI_MIN_ACCENTED_SHARE;
}
