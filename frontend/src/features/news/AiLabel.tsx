import { useTranslation } from 'react-i18next';

/** Marks a text written by the AI; the tooltip says it may be wrong. */
export function AiLabel() {
  const { t } = useTranslation();
  return (
    <span role="img" data-testid="news-ai-label" title={t('news.aiNote')} aria-label={t('news.aiNote')} className="mr-2 inline-block rounded-chip bg-surface-3 px-1.5 text-meta font-semibold text-text-muted">
      {t('news.ai')}
    </span>
  );
}
