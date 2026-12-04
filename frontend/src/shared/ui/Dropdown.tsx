import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

export type DropdownItem = { id: string; label: string; to?: string; selected?: boolean; onSelect?: () => void };

/**
 * Button + menu (links or actions): Esc closes and returns focus, arrow keys move, outside click closes.
 * `children` is the button content (the current value); the chevron is added here.
 */
export function Dropdown({ testId, label, items, children, className = '', align = 'left', chevron = true }: { testId: string; label: string; items: DropdownItem[]; children: ReactNode; className?: string; align?: 'left' | 'right'; chevron?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && open) {
      setOpen(false);
      buttonRef.current?.focus();
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && open) {
      e.preventDefault();
      const links = Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
      const i = links.indexOf(document.activeElement as HTMLElement);
      links[(i + (e.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length]?.focus();
    }
  };

  const itemClass = (selected?: boolean) => `block w-full whitespace-nowrap rounded-input px-3 py-2 text-left text-body hover:bg-surface-2 ${selected ? 'font-semibold text-text' : 'text-text-muted'}`;
  return (
    <div ref={ref} onKeyDown={onKey} className={`relative inline-block ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        data-testid={testId}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-button text-left hover:text-accent"
      >
        {children}
        {chevron && (
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 9l6 6 6-6" />
          </svg>
        )}
      </button>
      {open && (
        <div role="menu" data-testid={`${testId}-menu`} className={`absolute top-full z-30 mt-2 min-w-48 popover p-1 ${align === 'right' ? 'right-0' : 'left-0'}`}>
          {items.map((it) =>
            it.to ? (
              <Link key={it.id} role="menuitem" to={it.to} data-testid={`${testId}-item-${it.id}`} aria-current={it.selected ? 'page' : undefined} onClick={() => setOpen(false)} className={itemClass(it.selected)}>
                {it.label}
              </Link>
            ) : (
              <button
                key={it.id}
                type="button"
                role="menuitem"
                data-testid={`${testId}-item-${it.id}`}
                aria-current={it.selected ? 'true' : undefined}
                onClick={() => {
                  it.onSelect?.();
                  setOpen(false);
                  buttonRef.current?.focus();
                }}
                className={itemClass(it.selected)}
              >
                {it.label}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
