import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router-dom';

export const SYMBOL_TABS = ['overview', 'technicals', 'seasonals', 'pairs', 'derivatives', 'news', 'community'] as const;
export type SymbolTab = (typeof SYMBOL_TABS)[number];

/** Overview / Technicals / Seasonals / Pairs / Derivatives / News / Community: links to the sub-routes (AC-COIN-01); scrolls inside its bar on mobile. */
export function SymbolTabs({ symbol }: { symbol: string }) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('symbol.tabs.label')} data-testid="symbol-tabs" className="overflow-x-auto border-b border-border">
      <ul className="flex min-w-max gap-6">
        {SYMBOL_TABS.map((tab) => (
          <li key={tab}>
            <NavLink
              to={tab === 'overview' ? `/symbols/${symbol}` : `/symbols/${symbol}/${tab}`}
              end
              data-testid={`symbol-tab-${tab}`}
              className={({ isActive }) => `block whitespace-nowrap border-b-2 py-3 text-body font-medium ${isActive ? 'border-accent text-text' : 'border-transparent text-text-muted hover:text-text'}`}
            >
              {t(`symbol.tabs.${tab}`)}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
