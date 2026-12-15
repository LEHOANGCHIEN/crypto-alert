import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { itemTestId, useMenuItems } from './menuItems';
import { MenuLink } from './MegaMenu';

/** Below 1024 px the menus move into a menu button that opens a drawer (AC-UI-09): same items + "Trợ lý AI" + a Settings link. */
export function MobileDrawer() {
  const { t } = useTranslation();
  const { products, markets, community, news, assistant } = useMenuItems();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        data-testid="nav-menu-button"
        aria-label={t('nav.menu')}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-button bg-surface-2 text-text"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>
      {open && (
        <div className="fixed inset-0 top-site-header z-30 flex">
          <nav aria-label={t('nav.main')} data-testid="nav-main" className="flex h-full w-80 max-w-full flex-col gap-1 overflow-auto border-r border-border bg-surface p-3">
            <span className="px-3 pb-1 text-meta font-semibold uppercase tracking-wide text-text-faint">{t('nav.products')}</span>
            {products.map((i) => (
              <MenuLink key={itemTestId(i)} item={i} onNavigate={() => setOpen(false)} />
            ))}
            <span className="px-3 pb-1 pt-3 text-meta font-semibold uppercase tracking-wide text-text-faint">{t('nav.markets')}</span>
            {markets.map((i) => (
              <MenuLink key={itemTestId(i)} item={i} onNavigate={() => setOpen(false)} />
            ))}
            <span className="px-3 pb-1 pt-3 text-meta font-semibold uppercase tracking-wide text-text-faint">{t('nav.community')}</span>
            {community.map((i) => (
              <MenuLink key={itemTestId(i)} item={i} onNavigate={() => setOpen(false)} />
            ))}
            <span className="px-3 pb-1 pt-3 text-meta font-semibold uppercase tracking-wide text-text-faint">{t('nav.news')}</span>
            {news.map((i) => (
              <MenuLink key={itemTestId(i)} item={i} onNavigate={() => setOpen(false)} />
            ))}
            <span className="mt-3 border-t border-border" />
            <MenuLink item={assistant} onNavigate={() => setOpen(false)} />
            <Link
              to="/settings"
              data-testid="nav-settings-drawer"
              onClick={() => setOpen(false)}
              className="mt-3 flex items-center gap-3 rounded-input border-t border-border px-3 py-3 text-menu-label text-text hover:bg-surface-2"
            >
              {t('nav.settings')}
            </Link>
          </nav>
          <button type="button" aria-label={t('nav.close')} className="flex-1 bg-bg/60" onClick={() => setOpen(false)} />
        </div>
      )}
    </>
  );
}
