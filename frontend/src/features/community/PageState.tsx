import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../shared/i18n/errorText';
import { Button } from '../../shared/ui/Button';
import { Card } from '../../shared/ui/Card';

/** Centred sentence in a card: empty lists, hints, errors. */
export function Message({ testId, text, children }: { testId: string; text: string; children?: ReactNode }) {
  return (
    <Card testId={testId} className="flex flex-col items-center gap-3 px-4 py-12 text-center">
      <p role="status" className="text-section text-text-muted">
        {text}
      </p>
      {children}
    </Card>
  );
}

export function LoadError({ error, retry }: { error: unknown; retry: () => void }) {
  const { t } = useTranslation();
  return (
    <Message testId="community-error" text={errorText(t, error)}>
      <Button variant="secondary" onClick={retry}>
        {t('community.retry')}
      </Button>
    </Message>
  );
}
