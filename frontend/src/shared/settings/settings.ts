import type { DefaultInterval, FontSize, NumberFormat, Theme, UserSettings } from '../api/types';

/** Pure rules of the display settings (Phase 7c4): defaults, validation of stored values, effective values. No React, no DOM. */

export const FONT_SIZES: readonly FontSize[] = ['sm', 'md', 'lg', 'xl'];
/** `<html data-font-size>` → root font size in px (the rem scale hangs on it). */
export const FONT_SIZE_PX: Record<FontSize, number> = { sm: 14, md: 16, lg: 18, xl: 20 };
export const DEFAULT_INTERVALS: readonly DefaultInterval[] = ['1m', '15m', '1h', '4h', '1d'];
export const NUMBER_FORMATS: readonly NumberFormat[] = ['comma_decimal', 'dot_decimal'];
export const THEMES: readonly Theme[] = ['light', 'dark', 'system'];
export const DEFAULT_TIMEZONE = 'Asia/Ho_Chi_Minh';

/** Browser-stored values (key `crypto-alert.settings.v1`); locale and theme keep their own keys. */
export type StoredSettings = {
  fontSize: FontSize;
  reduceMotion: boolean;
  numberFormat: NumberFormat | null;
  defaultInterval: DefaultInterval;
  timezone: string;
};

export const SETTINGS_STORAGE_KEY = 'crypto-alert.settings.v1';

export const DEFAULT_STORED_SETTINGS: StoredSettings = {
  fontSize: 'md',
  reduceMotion: false,
  numberFormat: null,
  defaultInterval: '1h',
  timezone: DEFAULT_TIMEZONE,
};

export function isValidTimezone(v: unknown): v is string {
  if (typeof v !== 'string' || v.length < 1 || v.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: v });
    return true;
  } catch {
    return false;
  }
}

/** Reads the stored JSON; every bad value falls back to its default, bad JSON → all defaults. */
export function parseStoredSettings(raw: string | null): StoredSettings {
  let o: Record<string, unknown> = {};
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) o = parsed as Record<string, unknown>;
  } catch {
    /* corrupt value: defaults */
  }
  const d = DEFAULT_STORED_SETTINGS;
  return {
    fontSize: FONT_SIZES.includes(o.fontSize as FontSize) ? (o.fontSize as FontSize) : d.fontSize,
    reduceMotion: typeof o.reduceMotion === 'boolean' ? o.reduceMotion : d.reduceMotion,
    numberFormat: NUMBER_FORMATS.includes(o.numberFormat as NumberFormat) ? (o.numberFormat as NumberFormat) : d.numberFormat,
    defaultInterval: DEFAULT_INTERVALS.includes(o.defaultInterval as DefaultInterval) ? (o.defaultInterval as DefaultInterval) : d.defaultInterval,
    timezone: isValidTimezone(o.timezone) ? o.timezone : d.timezone,
  };
}

/** Account values win over whatever the guest had chosen (AC-SET-01, AC-I18N-05 rules). */
export function accountOverGuest(guest: StoredSettings, account: Partial<UserSettings> | undefined): StoredSettings {
  if (!account) return guest;
  return {
    fontSize: account.fontSize ?? guest.fontSize,
    reduceMotion: account.reduceMotion ?? guest.reduceMotion,
    numberFormat: account.numberFormat === undefined ? guest.numberFormat : account.numberFormat,
    defaultInterval: account.defaultInterval ?? guest.defaultInterval,
    timezone: account.timezone ?? guest.timezone,
  };
}

/** Display values sent once after registering (the timezone travels in the register body). */
export type GuestDisplayPatch = Partial<Pick<StoredSettings, 'fontSize' | 'reduceMotion' | 'numberFormat' | 'defaultInterval'>>;

/** The guest's display values that differ from the defaults (they become the new account's settings), or `null`. */
export function guestSettingsPatch(guest: StoredSettings): GuestDisplayPatch | null {
  const d = DEFAULT_STORED_SETTINGS;
  const patch: GuestDisplayPatch = {};
  if (guest.fontSize !== d.fontSize) patch.fontSize = guest.fontSize;
  if (guest.reduceMotion !== d.reduceMotion) patch.reduceMotion = guest.reduceMotion;
  if (guest.numberFormat !== d.numberFormat) patch.numberFormat = guest.numberFormat;
  if (guest.defaultInterval !== d.defaultInterval) patch.defaultInterval = guest.defaultInterval;
  return Object.keys(patch).length > 0 ? patch : null;
}

/** The theme actually shown: `system` follows the OS. */
export function resolveTheme(preference: Theme, systemIsDark: boolean): 'dark' | 'light' {
  if (preference === 'system') return systemIsDark ? 'dark' : 'light';
  return preference;
}

/** Reduced motion is on when the switch is on OR the OS asks for it. */
export function resolveReduceMotion(switchOn: boolean, osReduces: boolean): boolean {
  return switchOn || osReduces;
}

/** A number format that follows the language until the user picks one (`null`): what the settings page shows as selected. */
export function effectiveNumberFormat(stored: NumberFormat | null, locale: 'vi' | 'en'): NumberFormat {
  return stored ?? (locale === 'vi' ? 'comma_decimal' : 'dot_decimal');
}
