import { useTranslation } from 'react-i18next';
import { useIsDesktop } from '../../../shared/nav/useIsDesktop';
import { useSearch } from '../../../shared/search/search.store';
import { HeaderControls } from '../common/HeaderControls';
import { Logo } from '../common/Logo';
import { MegaMenu } from './MegaMenu';
import { MobileDrawer } from './MobileDrawer';

/**
 * Site header (72 px, all site pages): logo, search (Ctrl+K), top menus, language toggle, bell, avatar menu or
 * Settings + Login/Register (AC-UI-09, AC-UI-11). It is a container (`@container`): the compact layout of the right side
 * switches on by header width in rem, so it also holds at the larger font sizes of Settings (AC-SET-02).
 */
export function SiteHeader() {
  const { t } = useTranslation();
  const desktop = useIsDesktop();
  const show = useSearch((s) => s.show);
  return (
    <header data-testid="site-header" className="@container flex h-site-header shrink-0 items-center gap-1 border-b border-border bg-bg px-3 @[19.5rem]:gap-2 lg:gap-3 lg:px-6">
      <Logo />
      <button
        type="button"
        data-testid="search-trigger"
        aria-label={t('search.open')}
        onClick={(e) => show(e.currentTarget)}
        className="flex h-9 w-9 shrink-0 items-center justify-center gap-2 rounded-button border border-border bg-surface-2 text-body text-text-muted hover:bg-surface-3 lg:h-nav-button lg:w-search-width lg:min-w-0 lg:shrink lg:justify-start lg:px-1.5 @[60rem]:px-4"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0 lg:h-6 lg:w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-4-4" />
        </svg>
        <span className="hidden truncate lg:inline">{t('search.open')}</span>
      </button>
      {desktop ? <MegaMenu /> : <MobileDrawer />}
      <div className="flex-1" />
      <HeaderControls variant="site" />
    </header>
  );
}
