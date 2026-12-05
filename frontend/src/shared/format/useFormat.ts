import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../settings/settings.store';
import { adaptivePrecision, formatNumber, daysSinceYearStart, formatDate, formatDecimal, formatFundingRate, formatGmtOffset, formatCompact, formatDateTime, formatUsd, formatPercent, formatFileStamp, formatClock, formatPrice, formatRelativeTime, formatSignedPrice, formatTickMark, formatTime, type FormatLocale } from './index';

export { DEFAULT_TIMEZONE } from '../settings/settings';

/** Formatters bound to the current UI language and the user's timezone (guest = Asia/Ho_Chi_Minh). */
export function useFormat() {
  const { i18n } = useTranslation();
  const locale: FormatLocale = i18n.language === 'en' ? 'en' : 'vi';
  // Effective timezone and number format: the account's after login, the browser's for a guest (shared/settings).
  const timeZone = useSettings((s) => s.timezone);
  const nf = useSettings((s) => s.numberFormat);
  return useMemo(
    () => ({
      locale,
      timeZone,
      numberFormat: nf,
      price: (v: number, precision: number) => formatPrice(v, precision, locale, nf),
      signedPrice: (v: number, precision: number) => formatSignedPrice(v, precision, locale, nf),
      percent: (v: number) => formatPercent(v, locale, nf),
      compact: (v: number) => formatCompact(v, locale, nf),
      usd: (v: number) => formatUsd(v, locale, nf),
      autoPrice: (v: number) => formatPrice(v, adaptivePrecision(v), locale, nf),
      /** A number as written, up to 8 decimals without trailing zeros: 55000 → "55.000" (assistant cards). */
      amount: (v: number) => formatNumber(v, locale, { maximumFractionDigits: 8 }, nf),
      decimal: (v: number, decimals: number) => formatDecimal(v, decimals, locale, nf),
      funding: (fraction: number) => formatFundingRate(fraction, locale, nf),
      date: (epochMs: number) => formatDate(epochMs, locale, timeZone),
      dateTime: (epochMs: number) => formatDateTime(epochMs, locale, timeZone),
      relativeTime: (epochMs: number, nowMs: number) => formatRelativeTime(epochMs, nowMs, locale, timeZone),
      fileStamp: (epochMs: number) => formatFileStamp(epochMs, timeZone),
      time: (epochMs: number) => formatTime(epochMs, timeZone),
      clock: (epochMs: number) => formatClock(epochMs, timeZone),
      gmtOffset: (epochMs: number) => formatGmtOffset(epochMs, timeZone),
      daysSinceYearStart: (epochMs: number) => daysSinceYearStart(epochMs, timeZone),
      tickMark: (epochMs: number, tickType: number) => formatTickMark(epochMs, tickType, locale, timeZone),
    }),
    [locale, timeZone, nf],
  );
}
