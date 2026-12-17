import { useRef } from 'react';
import { Outlet, useMatch } from 'react-router-dom';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';
import { ConnBanner } from '../common/ConnBanner';
import { DemoBanner } from '../common/DemoBanner';
import { useConnection } from '../../../shared/socket/connection.store';
import { ScrollManager } from './ScrollManager';
import { VerifyEmailBanner } from './VerifyEmailBanner';
import { SearchDialog } from '../../../shared/search/SearchDialog';

/** Site shell: header + page + full footer. Used by every page except `/chart/*`. */
export function SiteShell() {
  // Auth pages are two full-bleed columns (AC-UI-10): no padding, the page fills the area; the footer stays below.
  const isLogin = useMatch('/login') !== null;
  const isRegister = useMatch('/register') !== null;
  const isForgot = useMatch('/forgot-password') !== null;
  const isReset = useMatch('/reset-password') !== null;
  const isVerify = useMatch('/verify-email') !== null;
  const isAuth = isLogin || isRegister || isForgot || isReset || isVerify;
  // The home hero is full-bleed under the header (decision 7c4 §4); its content below keeps its own padding.
  const isHome = useMatch({ path: '/', end: true }) !== null;
  // Test hook: the realtime socket to our backend is connected (site pages have no status bar).
  const connected = useConnection((s) => s.connected);
  const shellRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={shellRef} data-testid="site-shell" data-connected={String(connected)} className="flex h-full flex-col overflow-auto bg-bg text-text">
      <SiteHeader />
      <DemoBanner />
      <ConnBanner />
      <VerifyEmailBanner />
      <main className={`flex flex-1 flex-col ${isAuth || isHome ? '' : 'p-4'}`}>
        <Outlet />
      </main>
      <SiteFooter flush={isAuth} />
      <SearchDialog />
      <ScrollManager containerRef={shellRef} />
    </div>
  );
}
