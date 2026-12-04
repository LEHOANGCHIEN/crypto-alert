import { useTranslation } from 'react-i18next';

/** `?publish=1`: step 2 of 2 of a new idea, above the chart (decision hotfix-7e-publish-entry §3). */
export function PublishBar({ onCapture, onCancel, disabled }: { onCapture: () => void; onCancel: () => void; disabled: boolean }) {
  const { t } = useTranslation();
  return (
    <div data-testid="publish-bar" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border bg-surface-2 px-3 py-1.5 text-row text-text-muted">
      <span className="min-w-0 flex-1">{t('chart.publish.barText')}</span>
      <button
        type="button"
        data-testid="publish-bar-capture"
        disabled={disabled}
        aria-busy={disabled}
        onClick={onCapture}
        className="h-7 shrink-0 rounded-button bg-accent px-3 text-row font-medium text-bg disabled:opacity-60"
      >
        {t('chart.publish.capture')}
      </button>
      <button type="button" data-testid="publish-bar-cancel" onClick={onCancel} className="shrink-0 text-accent hover:underline">
        {t('chart.publish.cancel')}
      </button>
    </div>
  );
}
