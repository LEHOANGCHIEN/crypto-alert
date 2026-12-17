import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { NotFoundPage } from '../../app/pages/NotFoundPage';
import type { ModerationItem } from '../../shared/api/types';
import { useAuth } from '../../shared/auth/auth.store';
import { useNow } from '../../shared/format/useNow';
import { Breadcrumb } from '../../shared/ui/Breadcrumb';
import { Button } from '../../shared/ui/Button';
import { Card } from '../../shared/ui/Card';
import { AuthorLine } from './AuthorLine';
import { RemoveDialog } from './ItemMenu';
import { LoadMore } from './LoadMore';
import { LoadError, Message } from '../../shared/ui/PageState';
import { useDecision, useModerationQueue } from './queries';
import { StatusBadge } from './StatusBanner';
import { UserText } from './UserText';

/** `/me/moderation`: what waits for a decision (AC-COMM-10). The 404 page for everybody but admins; the API checks the role again. */
export function ModerationPage() {
  const { status, user } = useAuth();
  if (status === 'loading') return <div aria-busy="true" className="min-h-screen" />;
  return user?.role === 'admin' ? <Queue /> : <NotFoundPage />;
}

function Queue() {
  const { t } = useTranslation();
  const now = useNow();
  const list = useModerationQueue();
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <div data-testid="page-moderation" className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-0 sm:px-4">
      <div>
        <Breadcrumb items={[{ label: t('community.moderation.title') }]} />
        <p className="text-pretty text-body text-text-muted">{t('community.moderation.subtitle')}</p>
        <h1 className="text-page-title font-extrabold text-text">{t('community.moderation.title')}</h1>
      </div>
      {list.isPending ? (
        <div aria-busy="true" className="h-32 skeleton rounded-site-card bg-surface-2" />
      ) : !list.data ? (
        <LoadError error={list.error} retry={() => void list.refetch()} />
      ) : items.length === 0 ? (
        <Message testId="moderation-empty" text={t('community.moderation.empty')} />
      ) : (
        <div className="flex flex-col gap-4">
          {items.map((item) => (
            <QueueItem key={`${item.targetType}-${item.id}`} item={item} now={now} />
          ))}
          <LoadMore list={list} />
        </div>
      )}
    </div>
  );
}

const Chip = ({ testId, children }: { testId: string; children: string }) => (
  <span data-testid={testId} className="whitespace-nowrap rounded-chip bg-surface-3 px-2 py-0.5 text-meta text-text-muted">
    {children}
  </span>
);

function QueueItem({ item, now }: { item: ModerationItem; now: number }) {
  const { t } = useTranslation();
  const decision = useDecision(item.targetType, item.id);
  const [removing, setRemoving] = useState(false);
  const flagged = item.modStatus === 'review' || item.modStatus === 'block';
  const { reports, parent } = item;
  const path = parent ? `/${parent.type}s/${parent.id}#comment-${item.id}` : `/${item.targetType}s/${item.id}`;
  return (
    <Card testId={`queue-${item.targetType}-${item.id}`} className="flex flex-col gap-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <AuthorLine author={item.author} createdAt={item.createdAt} editedAt={null} now={now} />
        <div className="flex flex-wrap items-center gap-2">
          <Chip testId="queue-type">{t(`community.moderation.types.${item.targetType}`)}</Chip>
          <StatusBadge status={item.status} />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        {item.title && <p className="break-words text-section font-semibold text-text">{item.title}</p>}
        <div className="max-h-60 overflow-y-auto">
          {item.body && <UserText testId="queue-body" text={item.body} className="text-body text-text" />}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-body text-text">
        {item.hiddenBy && <Chip testId="queue-hidden-by">{t(`community.moderation.hiddenBy.${item.hiddenBy}`)}</Chip>}
        {flagged && <Chip testId="queue-ai">{[t(`community.moderation.aiVerdict.${item.modStatus}`), ...item.categories.map((c) => t(`community.moderation.categories.${c}`))].join(' · ')}</Chip>}
        {reports.count > 0 && (
          <>
            <Chip testId="queue-reports">{t('community.moderation.reports', { count: reports.count })}</Chip>
            {reports.reasons.map((r) => (
              <Chip key={r.reason} testId={`queue-reason-${r.reason}`}>
                {t('community.moderation.reason', { reason: t(`community.report.reasons.${r.reason}`), count: r.count })}
              </Chip>
            ))}
          </>
        )}
      </div>
      {reports.notes.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-meta font-medium text-text-muted">{t('community.moderation.notes')}</p>
          <ul data-testid="queue-notes" className="flex list-disc flex-col gap-1 pl-5 text-body text-text">
            {reports.notes.map((note, i) => (
              <li key={i} className="break-words">
                {note}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to={path} data-testid="queue-open" className="text-body font-medium text-accent">
          {t(parent ? 'community.moderation.openComment' : 'community.moderation.open')}
        </Link>
        <div className="flex gap-2">
          <Button variant="secondary" data-testid="queue-restore" disabled={decision.isPending} onClick={() => decision.mutate('restore')}>
            {t(item.status === 'published' ? 'community.moderation.keep' : 'community.menu.restore')}
          </Button>
          {item.status !== 'removed' && (
            <Button data-testid="queue-remove" disabled={decision.isPending} onClick={() => setRemoving(true)}>
              {t('community.menu.remove')}
            </Button>
          )}
        </div>
      </div>
      {removing && <RemoveDialog decision={decision} onClose={() => setRemoving(false)} />}
    </Card>
  );
}
