import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../shared/auth/auth.store';
import type { Theme } from '../../../shared/api/types';
import { useTheme } from '../../../shared/theme/ThemeProvider';
import { usePreferenceActions } from '../../usePreferenceActions';

/** Theme item of the avatar menu cycles Light → Dark → System (AC-UI-11, AC-THEME-02). */
const NEXT_THEME: Record<Theme, Theme> = { light: 'dark', dark: 'system', system: 'light' };

/** Avatar button + dropdown (profile, own ideas, account, settings, theme, logout). */
export function UserMenu({ variant = 'site' }: { variant?: 'site' | 'chart' }) {
  const { t } = useTranslation();
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const { preference } = useTheme();
  const { changeTheme } = usePreferenceActions();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!user) return null;
  const initial = user.displayName.trim().charAt(0).toUpperCase();
  const itemClass = 'rounded-input px-3 py-2 text-left text-body text-text hover:bg-surface-2';

  return (
    <div ref={ref} className="relative flex items-center gap-2">
      <span data-testid="user-display-name" className={`hidden whitespace-nowrap text-body text-text ${variant === 'chart' ? 'lg:inline' : '@[64rem]:inline'}`}>
        {user.displayName}
      </span>
      <button
        type="button"
        data-testid="user-menu"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('menu.user')}
        onClick={() => setOpen((o) => !o)}
        className={`flex shrink-0 items-center justify-center rounded-full bg-accent text-body font-semibold text-bg ${variant === 'chart' ? 'h-8 w-8' : 'h-avatar w-avatar'}`}
      >
        {initial}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-40 mt-1 flex w-56 flex-col popover p-1">
          <span className="truncate px-3 py-2 text-meta font-medium text-text-faint">{user.displayName}</span>
          <Link role="menuitem" to={`/u/${user.username}`} data-testid="menu-profile" onClick={() => setOpen(false)} className={itemClass}>
            {t('menu.profile')}
          </Link>
          <Link role="menuitem" to="/assistant" data-testid="menu-assistant" onClick={() => setOpen(false)} className={itemClass}>
            {t('menu.assistant')}
          </Link>
          <Link role="menuitem" to="/me/ideas" data-testid="menu-ideas" onClick={() => setOpen(false)} className={itemClass}>
            {t('menu.ideas')}
          </Link>
          {user.role === 'admin' && (
            <Link role="menuitem" to="/me/moderation" data-testid="menu-moderation" onClick={() => setOpen(false)} className={itemClass}>
              {t('menu.moderation')}
            </Link>
          )}
          <Link role="menuitem" to="/account" data-testid="menu-account" onClick={() => setOpen(false)} className={itemClass}>
            {t('menu.account')}
          </Link>
          <Link role="menuitem" to="/settings" data-testid="menu-settings" onClick={() => setOpen(false)} className={itemClass}>
            {t('menu.settings')}
          </Link>
          <button type="button" role="menuitem" data-testid="menu-theme" data-theme-pref={preference} onClick={() => changeTheme(NEXT_THEME[preference])} className={`${itemClass} flex justify-between gap-3`}>
            <span>{t('menu.theme')}</span>
            <span className="text-text-muted">{t(`theme.${preference}`)}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="menu-logout"
            onClick={() => {
              setOpen(false);
              void logout();
            }}
            className={itemClass}
          >
            {t('menu.logout')}
          </button>
        </div>
      )}
    </div>
  );
}
