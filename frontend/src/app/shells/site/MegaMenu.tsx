import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { descKey, itemTestId, useMenuItems, type MenuItem, type MenuSection } from './menuItems';

function ItemIcon({ d }: { d: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="mt-0.5 h-6 w-6 shrink-0 text-accent" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

export function MenuLink({ item, onNavigate }: { item: MenuItem; onNavigate: () => void }) {
  const { t } = useTranslation();
  return (
    <Link
      to={item.to}
      data-testid={itemTestId(item)}
      aria-current={item.active ? 'page' : undefined}
      onClick={onNavigate}
      className={`flex items-start gap-3 rounded-input px-3 py-2.5 hover:bg-surface-2 ${item.active ? 'bg-surface-2' : ''}`}
    >
      <ItemIcon d={item.icon} />
      <span className="flex flex-col">
        <span data-testid={`${itemTestId(item)}-label`} className="text-menu-label font-medium text-text">
          {t(item.labelKey)}
        </span>
        <span className="text-menu-desc text-text-muted">{t(descKey(item))}</span>
      </span>
    </Link>
  );
}

/**
 * One top menu ("Products", "Markets", "Community" or "News") with a mega-menu panel (AC-UI-09): opens on hover or click, Esc closes,
 * reachable with the keyboard (button + links). The trigger carries `aria-current="page"` inside its section.
 * Products = 2 columns, the others 1 column (AC-UI-11). The trigger is narrower when the header is (large font sizes
 * at about 1024 px, AC-SET-02).
 */
function TopMenu({ section, items, columns }: { section: MenuSection; items: MenuItem[]; columns: 1 | 2 }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inSection = items.some((i) => i.active);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        ref={buttonRef}
        type="button"
        data-testid={`nav-${section}`}
        aria-haspopup="true"
        aria-expanded={open}
        aria-current={inSection ? 'page' : undefined}
        onClick={() => setOpen(true)}
        className={`h-nav-button rounded-button px-2 text-menu-label @[60rem]:whitespace-nowrap @[72rem]:px-4 hover:bg-surface-2 ${inSection ? 'font-semibold text-text' : 'text-text-muted'}`}
      >
        {t(`nav.${section}`)}
      </button>
      {open && (
        <div
          data-testid={`nav-${section}-panel`}
          data-columns={columns}
          className={`absolute left-0 top-full z-30 popover p-2 ${columns === 2 ? 'grid w-menu-panel-wide grid-cols-2 gap-x-1' : 'flex w-menu-panel flex-col'}`}
        >
          {items.map((i) => (
            <MenuLink key={itemTestId(i)} item={i} onNavigate={() => setOpen(false)} />
          ))}
        </div>
      )}
    </div>
  );
}

/** Desktop top menus: Products (2 columns), Markets, Community and News (1 column). */
export function MegaMenu() {
  const { t } = useTranslation();
  const { products, markets, community, news } = useMenuItems();
  return (
    <nav aria-label={t('nav.main')} data-testid="nav-main" className="flex items-center gap-1">
      <TopMenu section="products" items={products} columns={2} />
      <TopMenu section="markets" items={markets} columns={1} />
      <TopMenu section="community" items={community} columns={1} />
      <TopMenu section="news" items={news} columns={1} />
    </nav>
  );
}
