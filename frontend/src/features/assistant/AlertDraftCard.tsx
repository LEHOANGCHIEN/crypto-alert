import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { AlertDraftAction } from '../../shared/api/types';
import { useFormat } from '../../shared/format/useFormat';
import { Button } from '../../shared/ui/Button';
import { useAlerts } from '../alerts/useAlerts';
import { assistantErrorText } from './lib/errors';
import { useConfirmAlert, useDismissAlert } from './queries';

const ALERT_LIMIT = 20;

/** The confirm card of an alert draft (decision §5): nothing is created until "Tạo"; errors stay on the card, which stays pending. */
export function AlertDraftCard({ messageId, conversationId, action }: { messageId: number; conversationId: number; action: AlertDraftAction }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const alerts = useAlerts();
  const confirm = useConfirmAlert(conversationId);
  const dismiss = useDismissAlert(conversationId);
  const active = alerts.data?.filter((a) => a.status === 'ACTIVE').length;
  const busy = confirm.isPending || dismiss.isPending;
  const error = confirm.error ?? dismiss.error;

  return (
    <section data-testid="assistant-alert-card" data-status={action.status} aria-labelledby={`alert-card-${messageId}`} className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4">
      <h3 id={`alert-card-${messageId}`} className="text-body font-semibold text-text">
        {t('assistant.alert.title')}
      </h3>
      <p data-testid="assistant-alert-summary" className="font-mono text-body text-text">
        {`${action.symbol} · ${t(`assistant.alert.${action.condition}`)} · ${fmt.amount(action.targetPrice)}`}
      </p>
      <p className="text-meta text-text-muted">{t('assistant.alert.current', { price: fmt.amount(action.priceAtDraft) })}</p>
      {action.status === 'pending' && (
        <>
          {active !== undefined && (
            <p data-testid="assistant-alert-count" className="text-meta text-text-muted">
              {t('assistant.alert.count', { count: active, limit: ALERT_LIMIT })}
            </p>
          )}
          <div className="flex gap-2">
            <Button data-testid="assistant-alert-create" disabled={busy} aria-busy={confirm.isPending} onClick={() => confirm.mutate(messageId)}>
              {t('assistant.alert.create')}
            </Button>
            <Button variant="secondary" data-testid="assistant-alert-dismiss" disabled={busy} aria-busy={dismiss.isPending} onClick={() => dismiss.mutate(messageId)}>
              {t('assistant.alert.cancel')}
            </Button>
          </div>
          {error && (
            <p role="alert" data-testid="assistant-alert-error" className="text-meta text-danger">
              {assistantErrorText(t, error)}
            </p>
          )}
        </>
      )}
      {action.status === 'created' && (
        <p data-testid="assistant-alert-done" className="text-meta text-text-muted">
          {t('assistant.alert.created')} ·{' '}
          <Link to="/alerts" className="text-accent hover:underline">
            {t('assistant.alert.view')}
          </Link>
        </p>
      )}
      {action.status === 'dismissed' && (
        <p data-testid="assistant-alert-done" className="text-meta text-text-faint">
          {t('assistant.alert.dismissed')}
        </p>
      )}
    </section>
  );
}
