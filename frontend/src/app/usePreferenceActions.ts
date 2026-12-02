import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../shared/auth/auth.store';
import type { UserSettings } from '../shared/api/types';
import { setLocale } from '../shared/i18n';
import { errorText } from '../shared/i18n/errorText';
import { useSettings } from '../shared/settings/settings.store';
import { useTheme } from '../shared/theme/ThemeProvider';
import { toast } from '../shared/ui/toast';

/**
 * Every setting change (language, theme, font size, reduce motion, timezone, number format, default timeframe):
 * applied immediately and kept in browser storage (guest), and saved to the account when logged in (AC-I18N-05, AC-THEME-03, AC-SET-01).
 */
export function usePreferenceActions() {
  const { t } = useTranslation();
  const { setTheme } = useTheme();
  const loggedIn = useAuth((s) => s.status === 'authenticated');
  const updateSettings = useAuth((s) => s.updateSettings);
  const patchStored = useSettings((s) => s.patch);

  const change = useCallback(
    (patch: Partial<UserSettings>) => {
      const { locale, theme, ...stored } = patch;
      if (locale) setLocale(locale);
      if (theme) setTheme(theme);
      if (Object.keys(stored).length > 0) patchStored(stored);
      if (loggedIn) void updateSettings(patch).catch((err: unknown) => toast.error(errorText(t, err)));
    },
    [loggedIn, patchStored, setTheme, t, updateSettings],
  );

  const changeLocale = useCallback((locale: UserSettings['locale']) => change({ locale }), [change]);
  const changeTheme = useCallback((theme: UserSettings['theme']) => change({ theme }), [change]);

  /** Account page "Save" (removed when the preferences form moves to /settings): one request; throws on failure. */
  const savePreferences = useCallback(
    async (next: UserSettings) => {
      await updateSettings(next);
      change(next);
    },
    [change, updateSettings],
  );

  return { change, changeLocale, changeTheme, savePreferences };
}
