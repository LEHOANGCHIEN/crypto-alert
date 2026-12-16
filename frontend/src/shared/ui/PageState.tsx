import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { errorText } from '../i18n/errorText';
import { Button } from './Button';
import { Card } from './Card';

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

/** What a list shows when its data could not be loaded (never the "nothing here yet" text). */
export function LoadError({ error, retry }: { error: unknown; retry: () => void }) {
  const { t } = useTranslation();
  return (
    <Message testId="load-error" text={errorText(t, error)}>
      <Button variant="secondary" onClick={retry}>
        {t('common.retry')}
      </Button>
    </Message>
  );
}
