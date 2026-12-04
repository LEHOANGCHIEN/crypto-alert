import { useTranslation } from 'react-i18next';
import { useConnection } from '../../shared/socket/connection.store';
import { useLiveTickers } from '../../shared/market/useLiveMarket';
import { Hero } from '../../features/home/Hero';
import { MarketSummary } from '../../features/home/MarketSummary';
import { MarketOverview } from '../../features/home/MarketOverview';
import { Movers } from '../../features/home/Movers';
import { HomeIdeas } from '../../features/community';
import { LatestNews } from '../../features/news';

/** `/` — home v2 (docs/design/v2/01-home.png): hero, market summary, market overview widgets, community ideas, latest news, movers. Real data only. */
export function HomePage() {
  const { t } = useTranslation();
  useLiveTickers();
  const live = useConnection((s) => s.tickersLive);
  return (
    <div data-testid="page-home" data-live={String(live)} className="w-full">
      <Hero />
      <div className="mx-auto w-full max-w-site px-4 py-4 sm:px-8 lg:px-12">
        <MarketSummary />
        <MarketOverview />
        <HomeIdeas className="mt-14" />
        <LatestNews testId="home-news" title={t('news.homeTitle')} limit={6} to="/news" className="mt-14" />
        <Movers />
      </div>
    </div>
  );
}
