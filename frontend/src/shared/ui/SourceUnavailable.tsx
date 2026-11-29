import { useTranslation } from 'react-i18next';

/** Translated "Temporarily unavailable" state of a section whose source has no data (AC-SRC-01). */
export function SourceUnavailable({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <p data-testid="source-unavailable" role="status" className={`flex items-center justify-center rounded-input border border-dashed border-border px-4 py-6 text-center text-body text-text-muted ${className}`}>
      {t('sources.unavailable')}
    </p>
  );
}
