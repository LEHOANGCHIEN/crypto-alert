import { DominanceCard } from '../catalog/SideCards';
import { GlobalCard } from '../catalog/GlobalCard';
import { FearGreedGaugeCard } from '../sentiment/FearGreedCards';

/** Under Market summary: total market cap card (1D / 1W / 1M), Fear & Greed gauge and dominance bar (AC-OVW-07). */
export function MarketOverview() {
  return (
    <section data-testid="home-overview" className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <GlobalCard ranges={['1D', '1W', '1M']} variant="home" />
      <div className="flex flex-col gap-4">
        <FearGreedGaugeCard />
        <DominanceCard />
      </div>
    </section>
  );
}
