import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useSymbols } from '../market/queries';
import { coinName } from '../market/coin-names';
import { useLastSymbol } from '../nav/lastSymbol';
import { matchPages, searchPairs } from './lib/search';
import { readRecent, rememberSymbol } from './lib/recent';
import { useSearch } from './search.store';
import { useCommunitySearch } from './useCommunitySearch';

type Item = { kind: 'pair' | 'recent' | 'page' | 'idea' | 'user'; key: string; label: string; sub?: string; to: string; /** Set on pairs. */ symbol?: string };

const GROUP = { pair: 'pairs', recent: 'recent', page: 'pages', idea: 'ideas', user: 'users' } as const satisfies Record<Item['kind'], string>;

/**
 * Search dialog (AC-SITE-02): Ctrl+K / Cmd+K or any trigger opens it; pairs (symbol, base asset, known name)
 * and pages, ideas by title and people by name (AC-COMM-11); ↑/↓ + Enter, Esc closes and returns the focus to the trigger; empty query = recent pairs.
 */
export function SearchDialog() {
  const open = useSearch((s) => s.open);
  const show = useSearch((s) => s.show);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      // Ctrl+K (Windows/Linux) or Cmd+K (macOS)
      if (e.key.toLowerCase() !== 'k' || !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      if (useSearch.getState().open) return; // keep the original trigger for the focus return
      const active = document.activeElement;
      show(active instanceof HTMLElement && active !== document.body ? active : null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [show]);

  return open ? <SearchPanel /> : null;
}

function SearchPanel() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const initialQuery = useSearch((s) => s.initialQuery);
  const trigger = useSearch((s) => s.trigger);
  const hide = useSearch((s) => s.hide);
  const symbols = useSymbols();
  const lastSymbol = useLastSymbol((s) => s.symbol);
  const [query, setQuery] = useState(initialQuery);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const recent = useMemo(() => readRecent(), []);

  useEffect(() => inputRef.current?.focus(), []);

  const community = useCommunitySearch(query);

  const items = useMemo<Item[]>(() => {
    const all = symbols.data ?? [];
    const pairItem = (kind: Item['kind'], s: { symbol: string; baseAsset: string }): Item => ({
      kind,
      key: `${kind}-${s.symbol}`,
      label: `${s.baseAsset}/USDT`,
      sub: coinName(s.baseAsset),
      to: `/symbols/${s.symbol}`,
      symbol: s.symbol,
    });
    if (!query.trim()) {
      return recent.flatMap((sym) => {
        const info = all.find((x) => x.symbol === sym);
        return info ? [pairItem('recent', info)] : [];
      });
    }
    const pages = [
      { id: 'chart', label: t('nav.chart'), to: `/chart/${lastSymbol}` },
      { id: 'overview', label: t('nav.overview'), to: `/symbols/${lastSymbol}` },
      { id: 'crypto', label: t('nav.crypto'), to: '/markets/crypto' },
      { id: 'screener', label: t('nav.screener'), to: '/screener' },
      { id: 'heatmap', label: t('nav.heatmap'), to: '/heatmap' },
      { id: 'alerts', label: t('nav.alerts'), to: '/alerts' },
      { id: 'notifications', label: t('nav.notifications'), to: '/notifications' },
    ];
    return [
      ...searchPairs(all, query).map((s) => pairItem('pair', s)),
      ...matchPages(pages, query).map((p): Item => ({ kind: 'page', key: `page-${p.id}`, label: p.label, to: p.to })),
      ...(community.data?.ideas ?? []).map((i): Item => ({ kind: 'idea', key: `idea-${i.id}`, label: i.title, sub: i.symbol, to: `/ideas/${i.id}` })),
      ...(community.data?.users ?? []).map((u): Item => ({ kind: 'user', key: `user-${u.username}`, label: u.displayName, sub: `@${u.username}`, to: `/u/${u.username}` })),
    ];
  }, [symbols.data, query, recent, t, lastSymbol, community.data]);

  const close = () => {
    hide();
    trigger?.focus();
  };
  const go = (item: Item) => {
    // LastSymbolTracker runs only once the new page has rendered, which is after the URL changed. Remembering the pair here
    // keeps a search opened in between from offering the previous one.
    if (item.symbol) {
      useLastSymbol.getState().set(item.symbol);
      rememberSymbol(item.symbol);
    }
    hide();
    navigate(item.to);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowDown' && items.length > 0) {
      e.preventDefault();
      setActive((a) => (a + 1) % items.length);
    } else if (e.key === 'ArrowUp' && items.length > 0) {
      e.preventDefault();
      setActive((a) => (a - 1 + items.length) % items.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const item = items[Math.min(active, items.length - 1)];
      if (item) go(item);
    } else if (e.key === 'Tab') {
      e.preventDefault(); // focus stays in the input (options are chosen with the arrow keys)
    }
  };

  const sectionLabel = (kind: Item['kind']) => t(`search.${GROUP[kind]}`);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-bg/70 px-4 pt-24" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('search.title')}
        data-testid="search-dialog"
        onKeyDown={onKeyDown}
        className="flex max-h-dialog w-full max-w-xl flex-col overflow-hidden popover-dialog"
      >
        <input
          ref={inputRef}
          data-testid="search-input"
          role="combobox"
          aria-expanded="true"
          aria-controls="search-results"
          aria-activedescendant={items.length > 0 ? `search-opt-${Math.min(active, items.length - 1)}` : undefined}
          value={query}
          placeholder={t('search.placeholder')}
          aria-label={t('search.title')}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          className="h-12 border-b border-border bg-transparent px-4 text-section text-text outline-none placeholder:text-text-faint"
        />
        <ul id="search-results" role="listbox" aria-label={t('search.title')} data-testid="search-results" className="min-h-0 overflow-auto p-2">
          {items.map((item, i) => {
            const selected = i === Math.min(active, items.length - 1);
            const header = i === 0 || items[i - 1]!.kind !== item.kind;
            return (
              <li key={item.key} role="presentation">
                {header && <p className="px-3 pb-1 pt-2 text-meta font-semibold uppercase tracking-wide text-text-faint">{sectionLabel(item.kind)}</p>}
                <div
                  id={`search-opt-${i}`}
                  role="option"
                  aria-selected={selected}
                  data-testid={`search-result-${item.key}`}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => go(item)}
                  className={`flex cursor-pointer items-center gap-3 rounded-input px-3 py-2 text-section ${selected ? 'bg-surface-3' : ''}`}
                >
                  <span className="min-w-0 truncate font-semibold text-text">{item.label}</span>
                  {item.sub && <span className="shrink-0 text-text-muted">{item.sub}</span>}
                </div>
              </li>
            );
          })}
        </ul>
        {items.length === 0 && !community.pending && (
          <p data-testid={query.trim() ? 'search-empty' : 'search-hint'} className="px-4 py-6 text-center text-body text-text-muted">
            {query.trim() ? t('search.empty') : t('search.hint')}
          </p>
        )}
      </div>
    </div>
  );
}
