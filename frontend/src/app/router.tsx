import { createBrowserRouter, Navigate, useLocation, useParams } from 'react-router-dom';
import { RootLayout } from './RootLayout';
import { RouteError } from './RouteError';
import { SiteShell } from './shells/site/SiteShell';
import { ChartShell } from './shells/chart/ChartShell';
import { NotFoundPage } from './pages/NotFoundPage';
import { AccountPage } from '../features/account/AccountPage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { WatchlistPage } from '../features/watchlist/WatchlistPage';
import { LoginPage } from '../features/auth/LoginPage';
import { RegisterPage } from '../features/auth/RegisterPage';
import { ForgotPasswordPage } from '../features/auth/ForgotPasswordPage';
import { ResetPasswordPage } from '../features/auth/ResetPasswordPage';
import { VerifyEmailPage } from '../features/auth/VerifyEmailPage';
import { GuestOnly, RequireAuth } from '../features/auth/RequireAuth';
import { ChartPage } from './pages/ChartPage';
import { HomePage } from './pages/HomePage';
import { AlertsPage } from './pages/AlertsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { MarketsCryptoPage } from './pages/MarketsCryptoPage';
import { ScreenerPage } from './pages/ScreenerPage';
import { HeatmapPage } from './pages/HeatmapPage';
import { SymbolCommunityTab, SymbolDerivativesTab, SymbolNewsTab, SymbolOverviewTab, SymbolPage, SymbolPairsTab, SymbolSeasonalsTab, SymbolTechnicalsTab } from '../features/symbol';
import { NewsArticlePage, NewsPage } from '../features/news';
import { IdeaPage, IdeasPage, MindPage, MindsPage, ModerationPage, MyIdeasPage, NewIdeaPage, ProfileFollowers, ProfileFollowing, ProfileIdeas, ProfileMinds, ProfilePage } from '../features/community';
import { ContentPage } from '../features/static/ContentPage';
import { AssistantPage } from '../features/assistant';
import { StatusPage } from '../features/static/StatusPage';

/** `/chart/btcusdt` → `/chart/BTCUSDT` (SPEC §4) */
function ChartRoute() {
  const { symbol = '' } = useParams();
  if (symbol !== symbol.toUpperCase()) return <Navigate to={`/chart/${symbol.toUpperCase()}${location.search}`} replace />;
  return <ChartPage />;
}

/** `/trade/:symbol?tf=4h` → `/chart/:symbol?tf=4h` (SPEC §3, kept for old links) */
function TradeRedirect() {
  const { symbol = '' } = useParams();
  return <Navigate to={`/chart/${symbol.toUpperCase()}${location.search}`} replace />;
}

/** `/coin/:symbol?x=1` → `/symbols/:symbol?x=1` (SPEC §3, kept for old links) */
function CoinRedirect() {
  const { symbol = '' } = useParams();
  return <Navigate to={`/symbols/${symbol.toUpperCase()}${location.search}`} replace />;
}

/** Unknown tab of the symbol page → its overview (keeps the query string). */
function SymbolTabFallback() {
  const { symbol = '' } = useParams();
  return <Navigate to={`/symbols/${symbol.toUpperCase()}${location.search}`} replace />;
}

/** `/me/settings` → `/settings`, `/me/notifications` → `/notifications` (SPEC §3), with query and section. */
function MoveTo({ path }: { path: string }) {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: path, search, hash }} replace />;
}

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    errorElement: <RouteError />,
    children: [
      {
        element: <ChartShell />,
        // The error screen of a page sits inside its shell, so the header stays usable.
        children: [{ errorElement: <RouteError />, children: [{ path: '/chart/:symbol', element: <ChartRoute /> }] }],
      },
      {
        element: <SiteShell />,
        children: [{ errorElement: <RouteError />, children: [
          { path: '/', element: <HomePage /> },
          { path: '/markets/crypto', element: <MarketsCryptoPage /> },
          { path: '/screener', element: <ScreenerPage /> },
          { path: '/heatmap', element: <HeatmapPage /> },
          { path: '/news', element: <NewsPage /> },
          { path: '/news/:id', element: <NewsArticlePage /> },
          { path: '/settings', element: <SettingsPage /> },
          { path: '/me/settings', element: <MoveTo path="/settings" /> },
          { path: '/me/notifications', element: <MoveTo path="/notifications" /> },
          { path: '/ideas', element: <IdeasPage /> },
          { path: '/ideas/:id', element: <IdeaPage /> },
          { path: '/minds', element: <MindsPage /> },
          { path: '/minds/:id', element: <MindPage /> },
          {
            path: '/u/:username',
            element: <ProfilePage />,
            children: [
              { index: true, element: <ProfileIdeas /> },
              { path: 'minds', element: <ProfileMinds /> },
              { path: 'followers', element: <ProfileFollowers /> },
              { path: 'following', element: <ProfileFollowing /> },
              { path: '*', element: <NotFoundPage /> },
            ],
          },
          { path: '/trade/:symbol', element: <TradeRedirect /> },
          { path: '/coin/:symbol', element: <CoinRedirect /> },
          {
            path: '/symbols/:symbol',
            element: <SymbolPage />,
            children: [
              { index: true, element: <SymbolOverviewTab /> },
              { path: 'technicals', element: <SymbolTechnicalsTab /> },
              { path: 'seasonals', element: <SymbolSeasonalsTab /> },
              { path: 'pairs', element: <SymbolPairsTab /> },
              { path: 'derivatives', element: <SymbolDerivativesTab /> },
              { path: 'news', element: <SymbolNewsTab /> },
              { path: 'community', element: <SymbolCommunityTab /> },
              { path: '*', element: <SymbolTabFallback /> },
            ],
          },
          { element: <GuestOnly />, children: [{ path: '/login', element: <LoginPage /> }, { path: '/register', element: <RegisterPage /> }, { path: '/forgot-password', element: <ForgotPasswordPage /> }] },
          { path: '/reset-password', element: <ResetPasswordPage /> },
          { path: '/verify-email', element: <VerifyEmailPage /> },
          {
            element: <RequireAuth />,
            children: [
              { path: '/account', element: <AccountPage /> },
              { path: '/alerts', element: <AlertsPage /> },
              { path: '/watchlist', element: <WatchlistPage /> },
              { path: '/notifications', element: <NotificationsPage /> },
              { path: '/ideas/new', element: <NewIdeaPage /> },
              { path: '/me/ideas', element: <MyIdeasPage /> },
              { path: '/assistant', element: <AssistantPage /> },
            ],
          },
          { path: '/me/moderation', element: <ModerationPage /> },
          { path: '/about', element: <ContentPage id="about" /> },
          { path: '/faq', element: <ContentPage id="faq" /> },
          { path: '/status', element: <StatusPage /> },
          { path: '/contact', element: <ContentPage id="contact" /> },
          { path: '/community-rules', element: <ContentPage id="community-rules" /> },
          { path: '/legal/terms', element: <ContentPage id="terms" /> },
          { path: '/legal/privacy', element: <ContentPage id="privacy" /> },
          { path: '/legal/cookies', element: <ContentPage id="cookies" /> },
          { path: '/legal/disclaimer', element: <ContentPage id="disclaimer" /> },
          { path: '*', element: <NotFoundPage /> },
        ] }],
      },
    ],
  },
]);
