import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { normalize } from '../search/lib/search';

/** `hint` = secondary text after the label in the menu (and searched too), e.g. the coin name. */
export type ChipOption = { id: string; label: string; hint?: string };

/**
 * `search`: the menu starts with a search box and lists the best matches only (long option lists).
 * `valueOnly`: the active chip shows the value without the title; `name` is what the value stands for (screen readers).
 */
type Common = { id: string; title: string; options: ChipOption[]; search?: { placeholder: string; empty: string }; valueOnly?: { name: string; removeLabel: string } };
type Single = Common & { multi?: false; value: string | undefined; onChange: (value: string | undefined) => void };
type Multi = Common & { multi: true; value: string[]; onChange: (value: string[]) => void };

const SEARCH_LIMIT = 50;
/** Space kept between the menu and the right edge of the window (page padding + scrollbar). */
const EDGE_PX = 24;

/** Options whose label or hint contains the query; labels that equal it or start with it come first. */
export function matchOptions(options: ChipOption[], query: string): ChipOption[] {
  const q = normalize(query);
  if (!q) return options.slice(0, SEARCH_LIMIT);
  const rank = (o: ChipOption): number => {
    const label = normalize(o.label);
    if (label === q) return 0;
    if (label.startsWith(q)) return 1;
    const hint = normalize(o.hint ?? '');
    return hint.startsWith(q) ? 2 : label.includes(q) || hint.includes(q) ? 3 : 4;
  };
  return options
    .map((o) => ({ o, rank: rank(o) }))
    .filter((x) => x.rank < 4)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, SEARCH_LIMIT)
    .map((x) => x.o);
}

/**
 * Filter chip with a menu (AC-SCR-02): inactive shows its title and a chevron; active shows "title: value" and an ×
 * button that removes the filter. Multi-select chips list every chosen option in the label.
 */
export function FilterChip(props: Single | Multi) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [alignEnd, setAlignEnd] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const selected: string[] = props.multi ? props.value : props.value ? [props.value] : [];
  const active = selected.length > 0;
  const options = props.search ? matchOptions(props.options, query) : props.options;
  const valueLabel = selected.map((s) => props.options.find((o) => o.id === s)?.label ?? s).join(', ');

  // A chip near the right edge (phones) opens its menu to the left, when it fits there.
  useLayoutEffect(() => {
    if (!open || !ref.current || !menuRef.current) return;
    const chip = ref.current.getBoundingClientRect();
    const width = menuRef.current.offsetWidth;
    setAlignEnd(chip.left + width > window.innerWidth - EDGE_PX && chip.right - width >= 0);
  }, [open, props.options.length]);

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
      <div className={`flex h-8 items-center rounded-chip border text-body ${active ? 'border-accent bg-accent-soft text-text' : 'border-border text-text-muted hover:bg-surface-2'}`}>
        <button
          type="button"
          data-testid={`chip-${props.id}-button`}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={active && props.valueOnly ? `${props.valueOnly.name}: ${valueLabel}` : undefined}
          onClick={() => {
            setQuery('');
            setOpen((o) => !o);
          }}
          className="flex h-full items-center gap-2 pl-3 pr-3"
        >
          <span>{!active ? props.title : props.valueOnly ? valueLabel : `${props.title}: ${valueLabel}`}</span>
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
            aria-label={props.valueOnly?.removeLabel ?? t('screener.removeFilter', { name: props.title })}
            onClick={() => (props.multi ? props.onChange([]) : props.onChange(undefined))}
            className="flex h-full items-center pl-0 pr-3 text-text-muted hover:text-text"
          >
            <span aria-hidden="true">×</span>
          </button>
        )}
      </div>
      {open && (
        <div ref={menuRef} role="menu" data-testid={`chip-${props.id}-menu`} className={`absolute top-full z-30 mt-2 min-w-44 popover p-1 ${alignEnd ? 'right-0' : 'left-0'}`}>
          {props.search && (
            <input
              type="search"
              autoFocus
              data-testid={`chip-${props.id}-search`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={props.search.placeholder}
              aria-label={props.search.placeholder}
              className="mb-1 h-9 w-60 rounded-input border border-border bg-surface-2 px-3 text-body text-text placeholder:text-text-faint"
            />
          )}
          {props.search && options.length === 0 && <p className="px-3 py-2 text-body text-text-muted">{props.search.empty}</p>}
          <div className={props.search ? 'max-h-72 overflow-y-auto' : ''}>
            {options.map((o) => (
              <button
                key={o.id}
                type="button"
                role="menuitemcheckbox"
                aria-checked={selected.includes(o.id)}
                data-testid={`chip-${props.id}-option-${o.id}`}
                onClick={() => toggle(o.id)}
                className={`flex w-full items-center justify-between gap-3 whitespace-nowrap rounded-input px-3 py-2 text-left text-body hover:bg-surface-2 ${selected.includes(o.id) ? 'font-semibold text-text' : 'text-text-muted'}`}
              >
                <span>
                  {o.label}
                  {o.hint && <span className="ml-2 text-text-faint">{o.hint}</span>}
                </span>
                {selected.includes(o.id) && (
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12l5 5 9-10" />
                  </svg>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
