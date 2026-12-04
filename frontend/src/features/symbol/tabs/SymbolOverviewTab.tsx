import { LatestIdeas } from '../../community';
import { LatestNews } from '../../news';
import { useSymbolContext } from '../context';
import { KeyStatsCard } from '../KeyStatsCard';
import { DerivativesCards } from '../DerivativesCards';
import { FaqSection } from '../FaqSection';
import { SeasonalsTable } from '../SeasonalsTable';
import { PriceChartSection } from '../PriceChartSection';
import { ProjectInfoCard } from '../ProjectInfoCard';
import { useSymbolProfile } from '../queries';
import { TechnicalsSummary } from '../TechnicalsSummary';
import { pickDescription } from '../lib/description';
import { useTranslation } from 'react-i18next';

/** Overview tab (03-symbol-overview.png): chart, key stats + project info; the other sections are added item by item (Phase 7c). */
export function SymbolOverviewTab() {
  const { symbol, info, ticker, overview } = useSymbolContext();
  const profile = useSymbolProfile(symbol);
  const { t, i18n } = useTranslation();
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PriceChartSection symbol={symbol} info={info} hasMarketCap={overview?.hasMarketCapHistory ?? false} />
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <KeyStatsCard info={info} ticker={ticker} overview={overview} />
        <ProjectInfoCard profile={profile.data} category={overview?.category ?? null} failed={profile.isError} />
      </div>
      <TechnicalsSummary symbol={symbol} />
      <DerivativesCards symbol={symbol} />
      <SeasonalsTable symbol={symbol} extended={false} />
      <LatestIdeas symbol={symbol} />
      <LatestNews testId="symbol-news" title={t('news.latestTitle')} limit={3} coin={symbol} to={`/symbols/${symbol}/news`} />
      <FaqSection info={info} ticker={ticker} overview={overview} description={pickDescription(profile.data, i18n.language)} />
    </div>
  );
}
