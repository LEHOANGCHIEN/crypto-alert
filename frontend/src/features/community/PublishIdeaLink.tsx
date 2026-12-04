import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

/**
 * "Publish idea" (decision hotfix-7e-publish-entry §1): opens step 1 of `/ideas/new`, preset to `symbol` when given. Guests are sent
 * to `/login` by the protected route and come back to the same address.
 */
export function PublishIdeaLink({ symbol, testId = 'ideas-publish', className = '' }: { symbol?: string; testId?: string; className?: string }) {
  const { t } = useTranslation();
  return (
    <Link
      to={symbol ? `/ideas/new?symbol=${encodeURIComponent(symbol)}` : '/ideas/new'}
      data-testid={testId}
      className={`inline-flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-button bg-accent px-4 text-body font-medium text-bg hover:opacity-90 ${className}`}
    >
      {t('community.ideas.publish')}
    </Link>
  );
}
