import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { SectionHeader } from '../../shared/ui/SectionHeader';
import { COLLECTION_IDS } from './lib';

/** "Collections": one pill per screener preset, each links to `/screener?preset=<id>` (AC-OVW-05). */
export function Collections() {
  const { t } = useTranslation();
  return (
    <section data-testid="collections">
      <SectionHeader title={t('markets.collections')} />
      <div className="flex flex-wrap gap-2">
        {COLLECTION_IDS.map((id) => (
          <Link key={id} to={id === 'all' ? '/screener' : `/screener?preset=${id}`} data-testid={`collection-${id}`} className="flex h-9 items-center rounded-button border border-border px-4 text-body font-medium text-text hover:bg-surface-2">
            {t(`screener.preset.${id}`)}
          </Link>
        ))}
      </div>
    </section>
  );
}
