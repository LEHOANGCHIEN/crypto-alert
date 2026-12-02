import { describe, expect, it } from 'vitest';
import {
  accountOverGuest,
  DEFAULT_STORED_SETTINGS,
  effectiveNumberFormat,
  FONT_SIZE_PX,
  guestSettingsPatch,
  parseStoredSettings,
  resolveReduceMotion,
  resolveTheme,
} from './settings';

describe('root size mapping', () => {
  it('maps the four sizes to 14 / 16 / 18 / 20 px', () => {
    expect(FONT_SIZE_PX).toEqual({ sm: 14, md: 16, lg: 18, xl: 20 });
  });
});

describe('parseStoredSettings', () => {
  it('returns the defaults for nothing, bad JSON and non-objects', () => {
    expect(parseStoredSettings(null)).toEqual(DEFAULT_STORED_SETTINGS);
    expect(parseStoredSettings('{oops')).toEqual(DEFAULT_STORED_SETTINGS);
    expect(parseStoredSettings('[1,2]')).toEqual(DEFAULT_STORED_SETTINGS);
    expect(parseStoredSettings('"x"')).toEqual(DEFAULT_STORED_SETTINGS);
  });
  it('keeps valid values and replaces each invalid one by its own default', () => {
    const raw = JSON.stringify({ fontSize: 'xl', reduceMotion: true, numberFormat: 'dot_decimal', defaultInterval: '4h', timezone: 'UTC' });
    expect(parseStoredSettings(raw)).toEqual({ fontSize: 'xl', reduceMotion: true, numberFormat: 'dot_decimal', defaultInterval: '4h', timezone: 'UTC' });
    const bad = JSON.stringify({ fontSize: 'huge', reduceMotion: 'yes', numberFormat: 'x', defaultInterval: '5m', timezone: 'Mars/Base' });
    expect(parseStoredSettings(bad)).toEqual(DEFAULT_STORED_SETTINGS);
    expect(parseStoredSettings(JSON.stringify({ fontSize: 'lg' }))).toEqual({ ...DEFAULT_STORED_SETTINGS, fontSize: 'lg' });
  });
});

describe('accountOverGuest', () => {
  const guest = { fontSize: 'xl', reduceMotion: true, numberFormat: 'dot_decimal', defaultInterval: '4h', timezone: 'UTC' } as const;
  it('the account value wins for every field, including null number format and false reduce motion', () => {
    const account = { fontSize: 'sm', reduceMotion: false, numberFormat: null, defaultInterval: '15m', timezone: 'Asia/Ho_Chi_Minh' } as const;
    expect(accountOverGuest(guest, account)).toEqual(account);
  });
  it('without an account the guest values stay; missing account fields keep the guest value', () => {
    expect(accountOverGuest(guest, undefined)).toEqual(guest);
    expect(accountOverGuest(guest, { fontSize: 'lg' })).toEqual({ ...guest, fontSize: 'lg' });
  });
});

describe('effective values', () => {
  it('system theme follows the OS, explicit themes ignore it', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
  it('reduced motion = switch OR OS', () => {
    expect(resolveReduceMotion(false, false)).toBe(false);
    expect(resolveReduceMotion(true, false)).toBe(true);
    expect(resolveReduceMotion(false, true)).toBe(true);
  });
  it('number format follows the language until chosen', () => {
    expect(effectiveNumberFormat(null, 'vi')).toBe('comma_decimal');
    expect(effectiveNumberFormat(null, 'en')).toBe('dot_decimal');
    expect(effectiveNumberFormat('dot_decimal', 'vi')).toBe('dot_decimal');
  });
});

describe('guestSettingsPatch (sent once after registering)', () => {
  it('nothing to send when the guest kept the defaults (the timezone goes in the register body)', () => {
    expect(guestSettingsPatch(DEFAULT_STORED_SETTINGS)).toBeNull();
    expect(guestSettingsPatch({ ...DEFAULT_STORED_SETTINGS, timezone: 'UTC' })).toBeNull();
  });
  it('only the display values that differ from the defaults', () => {
    expect(guestSettingsPatch({ ...DEFAULT_STORED_SETTINGS, fontSize: 'lg' })).toEqual({ fontSize: 'lg' });
    expect(
      guestSettingsPatch({ fontSize: 'lg', reduceMotion: true, numberFormat: 'dot_decimal', defaultInterval: '4h', timezone: 'UTC' }),
    ).toEqual({ fontSize: 'lg', reduceMotion: true, numberFormat: 'dot_decimal', defaultInterval: '4h' });
  });
});
