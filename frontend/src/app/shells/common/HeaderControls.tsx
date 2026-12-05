import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../shared/auth/auth.store';
import type { Locale } from '../../../shared/i18n';
import { useTheme } from '../../../shared/theme/ThemeProvider';
import { usePreferenceActions } from '../../usePreferenceActions';
import { LanguageFlag } from './LanguageFlag';
import { UserMenu } from './UserMenu';
import { Bell } from '../../../features/notifications';
import { AssistantButton } from '../../../features/assistant';

/**
 * Right side of both headers: "Trợ lý AI" (7f), ONE language toggle (shows the flag of the current language, switches to the other one), bell + user
 * menu (logged in) or Settings icon + Login/Register (guest). The theme toggle exists only in the chart header
 * (`variant="chart"`); the site header changes the theme in Settings / the avatar menu (AC-UI-11).
 */
export function HeaderControls({ variant }: { variant: 'site' | 'chart' }) {
  const { t, i18n } = useTranslation();
  const { theme } = useTheme();
  const { changeLocale, changeTheme } = usePreferenceActions();
  const status = useAuth((s) => s.status);
  const current: Locale = i18n.language === 'en' ? 'en' : 'vi';
  const next: Locale = current === 'en' ? 'vi' : 'en';
  const chart = variant === 'chart';
  const wide = chart ? 'lg:px-4' : '@[56rem]:px-4';
  const sizeClass = chart ? 'h-8' : 'h-9 lg:h-nav-button';

  return (
    <>
      {/* A guest's narrow site header has no room next to Login/Register: the drawer lists "Trợ lý AI" there. */}
      <AssistantButton display={!chart && status === 'guest' ? 'hidden @[24rem]:flex' : 'flex'} />
      <button
        type="button"
        data-testid="lang-toggle"
        data-lang={current}
        aria-label={t('language.toggle')}
        title={t('language.toggle')}
        onClick={() => changeLocale(next)}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-button bg-surface-2 text-text hover:bg-surface-3"
      >
        <LanguageFlag locale={current} />
      </button>
      {chart && (
        <button
          type="button"
          data-testid="theme-toggle"
          aria-label={t('theme.toggle')}
          title={t('theme.toggle')}
          onClick={() => changeTheme(theme === 'dark' ? 'light' : 'dark')}
          className="h-8 rounded-button bg-surface-2 px-2 text-meta font-medium text-text sm:px-3"
        >
          {theme === 'dark' ? t('theme.dark') : t('theme.light')}
        </button>
      )}
      {status === 'authenticated' && <Bell />}
      {status === 'authenticated' && <UserMenu variant={variant} />}
      {status === 'guest' && (
        <>
          {!chart && (
            <Link
              to="/settings"
              data-testid="nav-settings"
              aria-label={t('nav.settings')}
              title={t('nav.settings')}
              className="hidden h-nav-button w-nav-button shrink-0 items-center justify-center rounded-button text-text-muted hover:bg-surface-2 lg:flex"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
              </svg>
            </Link>
          )}
          <nav className="flex gap-1 lg:gap-2">
            <Link to="/login" className={`${sizeClass} flex items-center whitespace-nowrap rounded-button px-2 text-body text-text hover:bg-surface-2 ${wide} lg:text-menu-label`}>
              {t('nav.login')}
            </Link>
            <Link to="/register" className={`${sizeClass} hidden items-center whitespace-nowrap rounded-button bg-accent px-2 text-body font-medium text-bg @[19.5rem]:flex lg:flex ${wide} lg:text-menu-label`}>
              {t('nav.register')}
            </Link>
          </nav>
        </>
      )}
    </>
  );
}
