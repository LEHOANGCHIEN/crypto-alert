import { useTranslation } from 'react-i18next';
import type { PostStatus } from '../../shared/api/types';

const BADGE: Record<PostStatus, string> = { published: 'bg-surface-3 text-text-muted', hidden: 'bg-surface-3 text-warning', removed: 'bg-surface-3 text-danger' };

/** State of an own post in the list `/me/ideas`. */
export function StatusBadge({ status }: { status: PostStatus }) {
  const { t } = useTranslation();
  return (
    <span data-testid="status-badge" data-status={status} className={`whitespace-nowrap rounded-chip px-2 py-0.5 text-meta font-semibold ${BADGE[status]}`}>
      {t(`community.status.${status}`)}
    </span>
  );
}

/** Only the author and admins can open a hidden or removed item; this tells them why nobody else sees it. */
export function StatusBanner({ status }: { status: PostStatus }) {
  const { t } = useTranslation();
  if (status === 'published') return null;
  return (
    <p role="status" data-testid="status-banner" data-status={status} className="rounded-site-card border border-warning bg-surface px-4 py-3 text-body text-text">
      {t(`community.status.${status}Banner`)}
    </p>
  );
}
