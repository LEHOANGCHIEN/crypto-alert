import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../shared/auth/auth.store';

/** Shown in both shells for the whole demo session (Phase 8): what is reset and what is switched off. */
export function DemoBanner() {
  const { t } = useTranslation();
  const isDemo = useAuth((s) => s.user?.isDemo === true);
  if (!isDemo) return null;
  return (
    <p data-testid="demo-banner" role="status" className="shrink-0 border-b border-border px-4 py-1 text-meta text-text">
      {/* Phones get one short line; from 768 px the full sentence. */}
      <span data-testid="demo-banner-short" className="md:hidden">
        {t('demo.bannerShort')}
      </span>
      <span data-testid="demo-banner-full" className="hidden md:inline">
        {t('demo.banner')}
      </span>
    </p>
  );
}
