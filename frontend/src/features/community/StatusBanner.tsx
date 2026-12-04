import { useTranslation } from 'react-i18next';
import type { PostStatus } from '../../shared/api/types';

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
