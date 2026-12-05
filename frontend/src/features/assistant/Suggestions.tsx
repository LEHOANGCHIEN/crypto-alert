import { useTranslation } from 'react-i18next';

const ITEMS = [
  { key: 'gainers' },
  { key: 'btcNews' },
  { key: 'screen' },
  { key: 'alert', fill: 'alertFill' },
] as const;

/** Four example questions; a click only fills the box (nothing is sent, no AI call). */
export function Suggestions({ onPick }: { onPick: (text: string) => void }) {
  const { t } = useTranslation();
  return (
    <ul aria-label={t('assistant.suggestions.label')} data-testid="assistant-suggestions" className="flex flex-wrap gap-2">
      {ITEMS.map((s) => (
        <li key={s.key}>
          <button
            type="button"
            data-testid="assistant-suggestion"
            onClick={() => onPick(t(`assistant.suggestions.${'fill' in s ? s.fill : s.key}`))}
            className="rounded-button border border-border bg-surface-2 px-3 py-1 text-left text-meta text-text hover:bg-surface-3"
          >
            {t(`assistant.suggestions.${s.key}`)}
          </button>
        </li>
      ))}
    </ul>
  );
}
