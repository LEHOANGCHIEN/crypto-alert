import { useEffect } from 'react';
import { useAuth } from '../shared/auth/auth.store';
import { setLocale } from '../shared/i18n';
import { useSettings } from '../shared/settings/settings.store';
import { useTheme } from '../shared/theme/ThemeProvider';

/** After login / session restore the account's settings (language, theme, timezone, display) win over the guest choice. */
export function PreferencesSync() {
  const user = useAuth((s) => s.user);
  const { setTheme } = useTheme();
  const patch = useSettings((s) => s.patch);
  const userId = user?.id;
  useEffect(() => {
    const s = useAuth.getState().user?.settings;
    if (!s) return;
    setLocale(s.locale);
    setTheme(s.theme);
    patch({ fontSize: s.fontSize, reduceMotion: s.reduceMotion, numberFormat: s.numberFormat, defaultInterval: s.defaultInterval, timezone: s.timezone });
    // Only when the logged-in identity changes — later edits are applied by the actions themselves.
  }, [userId, setTheme, patch]);
  return null;
}
