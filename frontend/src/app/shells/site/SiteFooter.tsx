import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { NEWS_PUBLISHERS } from '../../../shared/config/news-publishers';
import { useLastSymbol } from '../../../shared/nav/lastSymbol';
import { FooterSocial } from '../../../shared/ui/SocialLinks';

/** Hit area by padding/min-height, not font size: ≥ 44 px below 1024 px, ≥ 24 px on desktop (AC-SITE-06). */
const TAP = 'inline-flex min-h-11 items-center lg:min-h-6';
const CHARTS_URL = 'https://www.tradingview.com/lightweight-charts/';
/** Data sources of Phase 7b: attribution required by their terms (docs/DATA-SOURCES.md). */
const SOURCES = [
  { id: 'coingecko', url: 'https://www.coingecko.com/', text: 'footer.attrCoingecko', link: 'CoinGecko' },
  { id: 'alternative', url: 'https://alternative.me/crypto/fear-and-greed-index/', text: 'footer.attrAlternative', link: 'alternative.me' },
  { id: 'binance-futures', url: 'https://www.binance.com/en/futures', text: 'footer.attrFutures', link: 'Binance Futures' },
  // Home hero background (public-domain NASA media, no logo): credit required by the decision 7c4 §4.
  { id: 'nasa', url: 'https://svs.gsfc.nasa.gov/30878', text: 'footer.attrNasa', link: "NASA's Goddard Space Flight Center" },
] as const;

/**
 * Full site footer (AC-UI-03, docs/design/v2/01-home.png): brand column + link columns.
 * Every link opens an existing page — columns grow only when their pages exist.
 */
export function SiteFooter({ flush = false }: { flush?: boolean }) {
  const { t } = useTranslation();
  const symbol = useLastSymbol((s) => s.symbol);
  // Columns list only pages that exist (AC-UI-03).
  const columns = [
    {
      id: 'products',
      title: 'footer.products',
      links: [
        { id: 'chart', to: `/chart/${symbol}`, label: 'nav.chart' },
        { id: 'overview', to: `/symbols/${symbol}`, label: 'nav.overview' },
        { id: 'products-screener', to: '/screener', label: 'nav.screener' },
        { id: 'products-heatmap', to: '/heatmap', label: 'nav.heatmap' },
        { id: 'alerts', to: '/alerts', label: 'nav.alerts' },
        { id: 'notifications', to: '/notifications', label: 'nav.notifications' },
      ],
    },
    {
      id: 'markets',
      title: 'footer.colMarkets',
      links: [
        { id: 'markets-crypto', to: '/markets/crypto', label: 'nav.crypto' },
        { id: 'markets-screener', to: '/screener', label: 'nav.screener' },
        { id: 'markets-heatmap', to: '/heatmap', label: 'nav.heatmap' },
      ],
    },
    {
      id: 'about',
      title: 'footer.colAbout',
      links: [
        { id: 'about', to: '/about', label: 'static.about.title' },
        { id: 'faq', to: '/faq', label: 'static.faq.title' },
        { id: 'status', to: '/status', label: 'static.status.title' },
        { id: 'contact', to: '/contact', label: 'static.contact.title' },
      ],
    },
    {
      id: 'community',
      title: 'footer.colCommunity',
      links: [
        { id: 'community-ideas', to: '/ideas', label: 'nav.ideas' },
        { id: 'community-minds', to: '/minds', label: 'nav.minds' },
        { id: 'community-rules', to: '/community-rules', label: 'static.community-rules.title' },
      ],
    },
    {
      id: 'policies',
      title: 'footer.colPolicies',
      links: [
        { id: 'terms', to: '/legal/terms', label: 'static.terms.title' },
        { id: 'privacy', to: '/legal/privacy', label: 'static.privacy.title' },
        { id: 'cookies', to: '/legal/cookies', label: 'static.cookies.title' },
        { id: 'disclaimer', to: '/legal/disclaimer', label: 'static.disclaimer.title' },
      ],
    },
  ];
  return (
    <footer id="site-footer" data-testid="site-footer" className={`${flush ? '' : 'mt-16'} shrink-0 border-t border-border bg-bg px-4 py-10 text-body text-text-muted lg:px-8`}>
      <div className="mx-auto grid max-w-site gap-10 lg:grid-cols-footer">
        <div className="flex flex-col gap-2">
          <p className="text-section font-semibold text-text">{t('footer.brand')}</p>
          <p data-testid="footer-title" className="text-text">{t('footer.title')}</p>
          <p data-testid="footer-course">{t('footer.course')}</p>
          <FooterSocial />
          <p data-testid="footer-attribution">
            {t('footer.attribution')}{' '}
            <a href={CHARTS_URL} target="_blank" rel="noopener noreferrer" data-testid="footer-link-charts" className={`${TAP} text-accent hover:underline`}>
              {t('footer.chartsLink')}
            </a>
          </p>
          {SOURCES.map((src) => (
            <p key={src.id} data-testid={`footer-attribution-${src.id}`}>
              {t(src.text)}{' '}
              <a href={src.url} target="_blank" rel="noopener noreferrer" data-testid={`footer-link-${src.id}`} className={`${TAP} text-accent hover:underline`}>
                {src.link}
              </a>
            </p>
          ))}
          <p data-testid="footer-attribution-news">
            {t('footer.attrNews')}{' '}
            {NEWS_PUBLISHERS.map((p, i) => (
              <Fragment key={p.id}>
                {i > 0 && ', '}
                <a href={p.url} target="_blank" rel="noopener noreferrer" data-testid={`footer-link-news-${p.id}`} className={`${TAP} text-accent hover:underline`}>
                  {p.name}
                </a>
              </Fragment>
            ))}
          </p>
          <p data-testid="footer-disclaimer">{t('footer.disclaimer')}</p>
          <p data-testid="footer-copyright">{t('footer.copyright', { year: new Date().getFullYear() })}</p>
        </div>
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-5">
          {columns.map((col) => (
            <div key={col.id} data-testid={`footer-col-${col.id}`} className="flex flex-col gap-0 lg:gap-2">
              <p className="text-meta font-semibold uppercase tracking-wide text-text-faint">{t(col.title)}</p>
              {col.links.map((l) => (
                <Link key={l.id} to={l.to} data-testid={`footer-link-${l.id}`} className={`${TAP} hover:text-text`}>
                  {t(l.label)}
                </Link>
              ))}
            </div>
          ))}
        </div>
      </div>
    </footer>
  );
}
