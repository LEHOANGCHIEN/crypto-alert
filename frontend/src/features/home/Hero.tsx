import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HeroMedia } from './HeroMedia';

/**
 * Home hero (decision 7c4 §4): full height below the header, centered headline + two buttons over the NASA video. Always dark
 * (hero tokens), in both themes. The headline keeps `thị trường` / `trước khi quyết định` together with U+00A0 (in the i18n strings).
 */
export function Hero() {
  const { t } = useTranslation();
  return (
    <section data-testid="home-hero" className="relative isolate flex min-h-[calc(100svh-var(--spacing-site-header))] flex-col items-center justify-center overflow-hidden bg-hero-bg px-6 py-16 text-center">
      <HeroMedia />
      {/* Positioned above the absolutely placed media (the section is `isolate`). */}
      <div className="relative z-10 flex flex-col items-center">
        <h1 data-testid="home-title" className="max-w-hero text-balance text-hero font-bold leading-hero tracking-hero text-hero-text hero-text-shadow">
          {t('home.title')}
        </h1>
        <div className="mt-12 flex flex-wrap items-center justify-center gap-4">
          <Link to="/chart/BTCUSDT" data-testid="home-open-chart" className="flex h-15 items-center rounded-button bg-accent px-9 text-hero-button font-semibold text-hero-text">
            {t('home.openChart')}
          </Link>
          <Link
            to="/markets/crypto"
            data-testid="home-view-markets"
            className="flex h-15 items-center rounded-button border border-hero-glass-border bg-hero-glass px-9 text-hero-button font-semibold text-hero-text"
          >
            {t('home.viewMarkets')}
          </Link>
        </div>
      </div>
    </section>
  );
}
