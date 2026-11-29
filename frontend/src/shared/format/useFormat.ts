import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/auth.store';
import { adaptivePrecision, daysSinceYearStart, formatDate, formatDecimal, formatFundingRate, formatGmtOffset, formatCompact, formatDateTime, formatUsd, formatPercent, formatFileStamp, formatPrice, formatSignedPrice, formatTickMark, formatTime, type FormatLocale } from './index';

export const DEFAULT_TIMEZONE = 'Asia/Ho_Chi_Minh';

/** Formatters bound to the current UI language and the user's timezone (guest = Asia/Ho_Chi_Minh). */
export function useFormat() {
  const { i18n } = useTranslation();
  const locale: FormatLocale = i18n.language === 'en' ? 'en' : 'vi';
  const timeZone = useAuth((s) => s.user?.settings.timezone) ?? DEFAULT_TIMEZONE;
  return useMemo(
    () => ({
      locale,
      timeZone,
      price: (v: number, precision: number) => formatPrice(v, precision, locale),
      signedPrice: (v: number, precision: number) => formatSignedPrice(v, precision, locale),
      percent: (v: number) => formatPercent(v, locale),
      compact: (v: number) => formatCompact(v, locale),
      usd: (v: number) => formatUsd(v, locale),
      autoPrice: (v: number) => formatPrice(v, adaptivePrecision(v), locale),
      decimal: (v: number, decimals: number) => formatDecimal(v, decimals, locale),
      funding: (fraction: number) => formatFundingRate(fraction, locale),
      date: (epochMs: number) => formatDate(epochMs, locale, timeZone),
      dateTime: (epochMs: number) => formatDateTime(epochMs, locale, timeZone),
      fileStamp: (epochMs: number) => formatFileStamp(epochMs, timeZone),
      time: (epochMs: number) => formatTime(epochMs, timeZone),
      gmtOffset: (epochMs: number) => formatGmtOffset(epochMs, timeZone),
      daysSinceYearStart: (epochMs: number) => daysSinceYearStart(epochMs, timeZone),
      tickMark: (epochMs: number, tickType: number) => formatTickMark(epochMs, tickType, locale, timeZone),
    }),
    [locale, timeZone],
  );
}
