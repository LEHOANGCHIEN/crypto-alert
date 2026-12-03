import { useTranslation } from 'react-i18next';
import { useConnection } from '../../shared/socket/connection.store';
import { useLiveTickers } from '../../shared/market/useLiveMarket';
import { Breadcrumb } from '../../shared/ui/Breadcrumb';
import { Dropdown } from '../../shared/ui/Dropdown';
import { DerivativesCard, DominanceCard, StablecoinCard } from '../catalog/SideCards';
import { GlobalCard } from '../catalog/GlobalCard';
import { BreakdownCard, FearGreedChartCard } from '../sentiment/FearGreedCards';
import { Collections } from './Collections';
import { MoversLists } from './MoversLists';
import { RankingTable } from './RankingTable';
import { SummaryChips } from './SummaryChips';

/** `/markets/crypto` (docs/design/v2/02-markets-crypto.png): overview of the crypto market (AC-OVW-01…06). */
export function MarketsCryptoPage() {
  const { t } = useTranslation();
  useLiveTickers();
  const live = useConnection((s) => s.tickersLive);
  const items = [
    { id: 'crypto', label: t('markets.menu.crypto'), to: '/markets/crypto', selected: true },
    { id: 'screener', label: t('markets.menu.screener'), to: '/screener' },
    { id: 'heatmap', label: t('markets.menu.heatmap'), to: '/heatmap' },
  ];
  return (
    <div data-testid="page-markets" data-live={String(live)} className="mx-auto flex w-full max-w-site flex-col gap-10 px-0 sm:px-4 lg:px-8">
      <div>
        <Breadcrumb items={[{ label: t('markets.breadcrumbMarkets') }, { label: t('markets.breadcrumbCrypto') }]} />
        <div className="flex flex-col items-center gap-1 text-center">
          <p data-testid="markets-subtitle" className="text-section text-text-muted">{t('markets.subtitle')}</p>
          <h1 className="text-page-title font-extrabold text-text lg:text-hub">
            <Dropdown testId="markets-title-menu" label={t('markets.titleMenu')} items={items} align="left">
              <span data-testid="markets-title">{t('markets.title')}</span>
            </Dropdown>
          </h1>
        </div>
      </div>

      <SummaryChips />

      <div id="overview" className="grid grid-cols-1 gap-6 lg:grid-cols-main-side">
        <GlobalCard ranges={['1D', '1W', '1M', 'ALL']} variant="markets" />
        <div className="flex flex-col gap-6">
          <StablecoinCard />
          <DominanceCard />
          <div id="derivatives">
            <DerivativesCard />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-main-side">
        <RankingTable />
        <div id="movers">
          <MoversLists />
        </div>
      </div>

      <Collections />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <BreakdownCard />
        <div id="fear-greed">
          <FearGreedChartCard />
        </div>
      </div>
    </div>
  );
}
