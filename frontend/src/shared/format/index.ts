/** The ONLY place that formats numbers and dates (CLAUDE.md rule 5). Locale + timezone aware via Intl. */
export type FormatLocale = 'vi' | 'en';
/** User override of the decimal / grouping separators (Settings, Phase 7c4); `null` = follows the language. */
export type NumberFormatSetting = 'comma_decimal' | 'dot_decimal' | null;

const INTL_LOCALE: Record<FormatLocale, string> = { vi: 'vi-VN', en: 'en-US' };

/**
 * Formats a number in the language's pattern, then (only when the user chose a format) replaces just the decimal and
 * grouping separators: `comma_decimal` = 1.234,56, `dot_decimal` = 1,234.56. Compact suffixes and signs stay language-based.
 */
export function formatNumber(value: number, locale: FormatLocale, options: Intl.NumberFormatOptions, numberFormat: NumberFormatSetting = null): string {
  const f = new Intl.NumberFormat(INTL_LOCALE[locale], options);
  if (!numberFormat) return f.format(value);
  const group = numberFormat === 'comma_decimal' ? '.' : ',';
  const decimal = numberFormat === 'comma_decimal' ? ',' : '.';
  return f
    .formatToParts(value)
    .map((p) => (p.type === 'group' ? group : p.type === 'decimal' ? decimal : p.value))
    .join('');
}

export function formatPrice(value: number, precision: number, locale: FormatLocale, numberFormat: NumberFormatSetting = null): string {
  return formatNumber(value, locale, { minimumFractionDigits: precision, maximumFractionDigits: precision }, numberFormat);
}

/** 1543.02 → "+1.543,02" (vi) / "+1,543.02" (en) with the pair's decimals; sign always shown for non-zero. */
export function formatSignedPrice(value: number, precision: number, locale: FormatLocale, numberFormat: NumberFormatSetting = null): string {
  const abs = formatPrice(Math.abs(value), precision, locale, numberFormat);
  const rounded = Number(Math.abs(value).toFixed(precision));
  const sign = rounded === 0 ? '' : value > 0 ? '+' : '−';
  return `${sign}${abs}`;
}

/** 1.2345 → "+1,23%" (vi) / "+1.23%" (en); sign always shown for non-zero. */
export function formatPercent(value: number, locale: FormatLocale, numberFormat: NumberFormatSetting = null): string {
  const abs = formatNumber(Math.abs(value), locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }, numberFormat);
  const rounded = Number(Math.abs(value).toFixed(2));
  const sign = rounded === 0 ? '' : value > 0 ? '+' : '−';
  return `${sign}${abs}%`;
}

/** Decimals for a USD price without a pair precision (coins that only exist on CoinGecko, e.g. USDT): 1.00 / 0.0123 / 0.000012. */
export function adaptivePrecision(value: number): number {
  const v = Math.abs(value);
  return v >= 1 ? 2 : v >= 0.01 ? 4 : 6;
}

export function formatCompact(value: number, locale: FormatLocale, numberFormat: NumberFormatSetting = null): string {
  return formatNumber(value, locale, { notation: 'compact', maximumFractionDigits: 1 }, numberFormat);
}

/** 2.04e12 → "2 NT USD" (vi) / "2T USD" (en): the compact formatter of the 24h volume, then " USD" (SPEC §4). */
export function formatUsd(value: number, locale: FormatLocale, numberFormat: NumberFormatSetting = null): string {
  return `${formatCompact(value, locale, numberFormat)} USD`;
}

/** Fixed decimals in the locale ("1,84" / "1.84"): ratios, RSI, scores. */
export function formatDecimal(value: number, decimals: number, locale: FormatLocale, numberFormat: NumberFormatSetting = null): string {
  return formatNumber(value, locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }, numberFormat);
}

/** Funding rate (fraction per 8 h) as a signed percent with 4 decimals: 0.0001 → "+0,0100%", −0.00031 → "−0,0310%". */
export function formatFundingRate(fraction: number, locale: FormatLocale, numberFormat: NumberFormatSetting = null): string {
  const pct = fraction * 100;
  const abs = formatDecimal(Math.abs(pct), 4, locale, numberFormat);
  const rounded = Number(Math.abs(pct).toFixed(4));
  const sign = rounded === 0 ? '' : pct > 0 ? '+' : '−';
  return `${sign}${abs}%`;
}

/** epoch ms → "29/11/2026" (vi) / "11/29/2026" (en) in the given IANA timezone. */
export function formatDate(epochMs: number, locale: FormatLocale, timeZone: string): string {
  if (locale === 'en') return new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(epochMs);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(epochMs).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year}`;
}

/** "2026-12" → "12/2026" (both languages): a month without a day or timezone. */
export const formatMonth = (yearMonth: string): string => yearMonth.split('-').reverse().join('/');

/** epoch ms → "21/11/2026 14:05" (vi) / "11/21/2026, 2:05 PM" (en) in the given IANA timezone. */
export function formatDateTime(epochMs: number, locale: FormatLocale, timeZone: string): string {
  if (locale === 'en') {
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(epochMs);
  }
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(epochMs)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

const RELATIVE_STEPS: readonly [unit: 'day' | 'hour' | 'minute', ms: number][] = [['day', 86_400_000], ['hour', 3_600_000], ['minute', 60_000]];

/** "2 giờ trước" / "2 hours ago"; under a minute (or in the future) "bây giờ" / "now"; older than 30 days = the date. */
export function formatRelativeTime(epochMs: number, nowMs: number, locale: FormatLocale, timeZone: string): string {
  const age = Math.max(0, nowMs - epochMs);
  if (age > 30 * 86_400_000) return formatDate(epochMs, locale, timeZone);
  const step = RELATIVE_STEPS.find(([, ms]) => age >= ms);
  if (!step) return new Intl.RelativeTimeFormat(INTL_LOCALE[locale], { numeric: 'auto' }).format(0, 'second');
  return new Intl.RelativeTimeFormat(INTL_LOCALE[locale]).format(-Math.floor(age / step[1]), step[0]);
}

/** epoch ms → "14:05:09" (24 h, both languages) in the given IANA timezone. */
export function formatTime(epochMs: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(epochMs);
}

/** epoch ms → "14:05" (24 h, both languages) in the given IANA timezone. */
export function formatClock(epochMs: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(epochMs);
}

/** epoch ms → "20261126-1405" (yyyyMMdd-HHmm) in the given IANA timezone, for file names. */
export function formatFileStamp(epochMs: number, timeZone: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(epochMs)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}${parts.month}${parts.day}-${parts.hour}${parts.minute}`;
}

export type PriceDirection = 'up' | 'down' | 'flat';

/** Direction of a 24h change as displayed: a change that rounds to 0.00 % is flat (neutral color, no sign). */
export function priceDirection(percent: number): PriceDirection {
  const rounded = Number(Math.abs(percent).toFixed(2));
  if (rounded === 0) return 'flat';
  return percent > 0 ? 'up' : 'down';
}

/** Lightweight Charts tick mark kinds (TickMarkType enum values), kept numeric so this module stays chart-free. */
export const TICK_YEAR = 0;
export const TICK_MONTH = 1;
export const TICK_DAY = 2;

/** Time-axis label of a tick mark, in the given locale and timezone (epoch ms in, text out). */
export function formatTickMark(epochMs: number, tickType: number, locale: FormatLocale, timeZone: string): string {
  const intl = INTL_LOCALE[locale];
  if (tickType === TICK_YEAR) return new Intl.DateTimeFormat(intl, { timeZone, year: 'numeric' }).format(epochMs);
  if (tickType === TICK_MONTH) return new Intl.DateTimeFormat(intl, { timeZone, month: 'short' }).format(epochMs);
  if (tickType === TICK_DAY) return new Intl.DateTimeFormat(intl, { timeZone, day: 'numeric' }).format(epochMs);
  return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(epochMs);
}

/** epoch ms → "GMT+7" (offset of the given IANA timezone at that moment). */
export function formatGmtOffset(epochMs: number, timeZone: string): string {
  const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' }).formatToParts(epochMs).find((p) => p.type === 'timeZoneName');
  const value = part?.value ?? timeZone;
  return value === 'GMT' ? 'GMT+0' : value; // engines differ for UTC ("GMT" vs "GMT+0")
}

/** Whole calendar days from 1 January to today in the given IANA timezone (1 Jan itself = 0). */
export function daysSinceYearStart(epochMs: number, timeZone: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(epochMs)
      .map((x) => [x.type, x.value]),
  );
  const today = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day));
  const jan1 = Date.UTC(Number(p.year), 0, 1);
  return Math.round((today - jan1) / 86_400_000);
}
