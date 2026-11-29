import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

export type ChipOption = { id: string; label: string };

type Common = { id: string; title: string; options: ChipOption[] };
type Single = Common & { multi?: false; value: string | undefined; onChange: (value: string | undefined) => void };
type Multi = Common & { multi: true; value: string[]; onChange: (value: string[]) => void };

/**
 * Filter chip with a menu (AC-SCR-02): inactive shows its title and a chevron; active shows "title: value" and an ×
 * button that removes the filter. Multi-select chips list every chosen option in the label.
 */
export function FilterChip(props: Single | Multi) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const selected: string[] = props.multi ? props.value : props.value ? [props.value] : [];
  const active = selected.length > 0;
  const valueLabel = selected.map((s) => props.options.find((o) => o.id === s)?.label ?? s).join(', ');

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = (id: string) => {
    if (props.multi) props.onChange(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);
    else {
      props.onChange(props.value === id ? undefined : id);
      setOpen(false);
    }
  };

  return (
    <div ref={ref} className="relative" data-testid={`chip-${props.id}`} data-active={String(active)}>
      <div className={`flex h-8 items-center rounded-full border text-body ${active ? 'border-accent bg-accent-soft text-text' : 'border-border text-text-muted hover:bg-surface-2'}`}>
        <button type="button" data-testid={`chip-${props.id}-button`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex h-full items-center gap-2 pl-3 pr-3">
          <span>{active ? `${props.title}: ${valueLabel}` : props.title}</span>
          {!active && (
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 9l6 6 6-6" />
            </svg>
          )}
        </button>
        {active && (
          <button
            type="button"
            data-testid={`chip-${props.id}-remove`}
            aria-label={t('screener.removeFilter', { name: props.title })}
            onClick={() => (props.multi ? props.onChange([]) : props.onChange(undefined))}
            className="flex h-full items-center rounded-r-full pl-0 pr-3 text-text-muted hover:text-text"
          >
            <span aria-hidden="true">×</span>
          </button>
        )}
      </div>
      {open && (
        <div role="menu" data-testid={`chip-${props.id}-menu`} className="absolute left-0 top-full z-30 mt-2 min-w-44 rounded-card border border-border bg-surface p-1">
          {props.options.map((o) => (
            <button
              key={o.id}
              type="button"
              role="menuitemcheckbox"
              aria-checked={selected.includes(o.id)}
              data-testid={`chip-${props.id}-option-${o.id}`}
              onClick={() => toggle(o.id)}
              className={`flex w-full items-center justify-between gap-3 whitespace-nowrap rounded-input px-3 py-2 text-left text-body hover:bg-surface-2 ${selected.includes(o.id) ? 'font-semibold text-text' : 'text-text-muted'}`}
            >
              {o.label}
              {selected.includes(o.id) && (
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12l5 5 9-10" />
                </svg>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
