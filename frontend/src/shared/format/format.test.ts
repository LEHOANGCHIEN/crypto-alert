import { daysSinceYearStart, formatClock, formatDate, formatDecimal, formatFundingRate, formatGmtOffset, formatCompact, formatDateTime, formatPercent, formatPrice, formatRelativeTime, formatTickMark, formatUsd, priceDirection } from './index';

describe('format helpers', () => {
  it('prices follow locale (AC-I18N-04)', () => {
    expect(formatPrice(67234.5, 2, 'vi')).toBe('67.234,50');
    expect(formatPrice(67234.5, 2, 'en')).toBe('67,234.50');
  });
  it('percent always shows sign', () => {
    expect(formatPercent(1.234, 'en')).toBe('+1.23%');
    expect(formatPercent(-1.234, 'vi')).toBe('−1,23%');
    expect(formatPercent(0, 'en')).toBe('0.00%');
  });
  it('compact volume', () => {
    expect(formatCompact(1_200_000, 'en')).toBe('1.2M');
  });
  it('dates follow locale and timezone', () => {
    const ms = Date.UTC(2026, 10, 21, 7, 5); // 07:05 UTC
    expect(formatDateTime(ms, 'vi', 'Asia/Ho_Chi_Minh')).toBe('21/11/2026 14:05');
    expect(formatDateTime(ms, 'en', 'Asia/Ho_Chi_Minh')).toBe('11/21/2026, 2:05 PM');
    expect(formatDateTime(ms, 'vi', 'UTC')).toBe('21/11/2026 07:05');
  });
  it('compact volume in Vietnamese uses Tr / Tỷ', () => {
    expect(formatCompact(1_200_000, 'vi')).toMatch(/^1,2\s?Tr$/);
    expect(formatCompact(2_500_000_000, 'vi')).toMatch(/^2,5\s?T/);
  });
  it('price precision is applied even for tiny prices', () => {
    expect(formatPrice(0.12345, 5, 'vi')).toBe('0,12345');
    expect(formatPrice(3, 0, 'en')).toBe('3');
  });
  it('tick marks use the user timezone', () => {
    const ms = Date.UTC(2026, 10, 21, 23, 30); // 23:30 UTC = 06:30 next day in Ho Chi Minh
    expect(formatTickMark(ms, 3, 'vi', 'UTC')).toBe('23:30');
    expect(formatTickMark(ms, 3, 'vi', 'Asia/Ho_Chi_Minh')).toBe('06:30');
    expect(formatTickMark(ms, 2, 'en', 'UTC')).toBe('21');
    expect(formatTickMark(ms, 2, 'en', 'Asia/Ho_Chi_Minh')).toBe('22');
    expect(formatTickMark(ms, 0, 'en', 'UTC')).toBe('2026');
  });
  it('price direction treats a change that rounds to 0.00 as flat', () => {
    expect(priceDirection(1.234)).toBe('up');
    expect(priceDirection(-0.01)).toBe('down');
    expect(priceDirection(0.004)).toBe('flat');
    expect(priceDirection(0)).toBe('flat');
  });
});

describe('formatFileStamp', () => {
  it('formats yyyyMMdd-HHmm in the given timezone', async () => {
    const { formatFileStamp } = await import('./index');
    const t = Date.UTC(2026, 10, 26, 7, 5, 59); // 26/11/2026 07:05:59 UTC
    expect(formatFileStamp(t, 'UTC')).toBe('20261126-0705');
    expect(formatFileStamp(t, 'Asia/Ho_Chi_Minh')).toBe('20261126-1405');
  });
});

describe('formatGmtOffset / daysSinceYearStart', () => {
  it('names the offset of the timezone', () => {
    expect(formatGmtOffset(Date.UTC(2026, 10, 27, 12), 'Asia/Ho_Chi_Minh')).toBe('GMT+7');
    expect(formatGmtOffset(Date.UTC(2026, 10, 27, 12), 'UTC')).toBe('GMT+0');
  });
  it('counts days since 1 January in the given timezone', () => {
    expect(daysSinceYearStart(Date.UTC(2026, 0, 1, 5), 'UTC')).toBe(0);
    expect(daysSinceYearStart(Date.UTC(2026, 10, 27, 5), 'UTC')).toBe(330);
    // 2026-12-31 20:00 UTC is already 1 Jan 2027 in Ho Chi Minh City (UTC+7).
    expect(daysSinceYearStart(Date.UTC(2026, 11, 31, 20), 'Asia/Ho_Chi_Minh')).toBe(0);
    expect(daysSinceYearStart(Date.UTC(2026, 11, 31, 20), 'UTC')).toBe(364);
  });
});

describe('Phase 7b formatters', () => {
  it('USD amounts = compact + " USD" (SPEC §4)', () => {
    expect(formatUsd(1_200_000, 'en')).toBe('1.2M USD');
    expect(formatUsd(2_040_000_000_000, 'en')).toBe('2T USD');
    expect(formatUsd(98_080_000_000, 'vi')).toMatch(/^98(,1)?\s?T USD$/);
  });
  it('funding rate: fraction per 8 h → signed percent, 4 decimals', () => {
    expect(formatFundingRate(0.0001, 'en')).toBe('+0.0100%');
    expect(formatFundingRate(-0.00031, 'vi')).toBe('−0,0310%');
    expect(formatFundingRate(0, 'en')).toBe('0.0000%');
    expect(formatFundingRate(0.0000004, 'en')).toBe('0.0000%');
  });
  it('fixed decimals and dates follow the locale', () => {
    expect(formatDecimal(1.84, 2, 'vi')).toBe('1,84');
    expect(formatDecimal(1.846, 2, 'en')).toBe('1.85');
    const ms = Date.UTC(2026, 10, 29, 20, 0); // 03:00 on the 30th in Asia/Ho_Chi_Minh
    expect(formatDate(ms, 'vi', 'Asia/Ho_Chi_Minh')).toBe('30/11/2026');
    expect(formatDate(ms, 'en', 'Asia/Ho_Chi_Minh')).toBe('11/30/2026');
    expect(formatDate(ms, 'en', 'UTC')).toBe('11/29/2026');
  });
});

describe('number format override (Settings)', () => {
  it('follows the language until a format is chosen', () => {
    expect(formatPrice(67234.5, 2, 'vi', null)).toBe('67.234,50');
    expect(formatPrice(67234.5, 2, 'en', null)).toBe('67,234.50');
  });
  it('dot_decimal gives 1,234.56 in Vietnamese and comma_decimal gives 1.234,56 in English', () => {
    expect(formatPrice(67234.5, 2, 'vi', 'dot_decimal')).toBe('67,234.50');
    expect(formatPrice(67234.5, 2, 'en', 'comma_decimal')).toBe('67.234,50');
    expect(formatPrice(1234567.891, 2, 'en', 'comma_decimal')).toBe('1.234.567,89');
  });
  it('percent, decimal, funding and compact use the same separators; signs and suffixes stay', () => {
    expect(formatPercent(1.2345, 'vi', 'dot_decimal')).toBe('+1.23%');
    expect(formatPercent(-1.2345, 'en', 'comma_decimal')).toBe('−1,23%');
    expect(formatDecimal(1234.5, 1, 'en', 'comma_decimal')).toBe('1.234,5');
    expect(formatFundingRate(0.0001, 'vi', 'dot_decimal')).toBe('+0.0100%');
    expect(formatCompact(1_500_000, 'en', 'comma_decimal')).toBe('1,5M');
    expect(formatUsd(2_040_000_000_000, 'en', null)).toBe('2T USD');
  });
});

describe('formatRelativeTime', () => {
  const now = Date.UTC(2026, 11, 3, 12);
  const at = (ms: number, locale: 'vi' | 'en') => formatRelativeTime(now - ms, now, locale, 'Asia/Ho_Chi_Minh');
  it('minutes, hours, days, rounded down', () => {
    expect(at(2 * 3_600_000 + 3_000_000, 'vi')).toBe('2 giờ trước');
    expect(at(2 * 3_600_000, 'en')).toBe('2 hours ago');
    expect(at(60_000, 'en')).toBe('1 minute ago');
    expect(at(26 * 3_600_000, 'vi')).toBe('1 ngày trước');
  });
  it('under a minute or in the future = now; older than 30 days = the date', () => {
    expect(at(59_000, 'en')).toBe('now');
    expect(at(-5_000, 'vi')).toBe('bây giờ');
    expect(at(31 * 86_400_000, 'vi')).toBe('02/11/2026');
  });

  it('clock time is HH:mm in the timezone (assistant meta line)', () => {
    expect(formatClock(Date.UTC(2026, 11, 5, 17, 5, 59), 'Asia/Ho_Chi_Minh')).toBe('00:05');
    expect(formatClock(Date.UTC(2026, 11, 5, 9, 30), 'UTC')).toBe('09:30');
  });
});
