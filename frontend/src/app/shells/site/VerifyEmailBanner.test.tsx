import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../shared/i18n';
import i18n from 'i18next';
import { useAuth } from '../../../shared/auth/auth.store';
import type { UserMe } from '../../../shared/api/types';
import { BANNER_DISMISS_KEY, VerifyEmailBanner } from './VerifyEmailBanner';

const request = vi.hoisted(() => vi.fn());
vi.mock('../../../shared/api/http', async (orig) => ({ ...(await orig<typeof import('../../../shared/api/http')>()), request }));

const user = (emailVerified: boolean): UserMe => ({
  id: 1, email: 'a@b.co', username: 'user', displayName: 'A', bio: null, role: 'user', createdAt: '2026-12-02T00:00:00.000Z',
  settings: { locale: 'vi', theme: 'dark', timezone: 'UTC', fontSize: 'md', reduceMotion: false, numberFormat: null, defaultInterval: '1h' }, hasPassword: true, identities: [], emailVerified, isDemo: false,
});
const renderBanner = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <VerifyEmailBanner />
    </QueryClientProvider>,
  );

beforeEach(async () => {
  request.mockReset();
  request.mockImplementation(async (_m: string, path: string) => (path === '/auth/providers' ? { google: false, email: true } : null));
  sessionStorage.clear();
  await i18n.changeLanguage('vi');
});

describe('VerifyEmailBanner', () => {
  it('shows for a logged-in unverified user when email is on, with the translated text', async () => {
    useAuth.setState({ status: 'authenticated', user: user(false) });
    renderBanner();
    expect(await screen.findByTestId('verify-email-banner')).toHaveTextContent('Email chưa được xác minh.');
  });

  it.each([
    ['a verified user', () => useAuth.setState({ status: 'authenticated', user: user(true) })],
    ['a guest', () => useAuth.setState({ status: 'guest', user: null })],
  ])('is hidden for %s', async (_n, setup) => {
    setup();
    renderBanner();
    await waitFor(() => expect(request).toHaveBeenCalled());
    expect(screen.queryByTestId('verify-email-banner')).toBeNull();
  });

  it('is hidden while account email is off', async () => {
    request.mockImplementation(async () => ({ google: false, email: false }));
    useAuth.setState({ status: 'authenticated', user: user(false) });
    renderBanner();
    await waitFor(() => expect(request).toHaveBeenCalled());
    expect(screen.queryByTestId('verify-email-banner')).toBeNull();
  });

  it('dismiss hides it and remembers that for the browser session only', async () => {
    useAuth.setState({ status: 'authenticated', user: user(false) });
    renderBanner();
    fireEvent.click(await screen.findByTestId('verify-email-banner-dismiss'));
    expect(screen.queryByTestId('verify-email-banner')).toBeNull();
    expect(sessionStorage.getItem(BANNER_DISMISS_KEY)).toBe('1');
    expect(localStorage.getItem(BANNER_DISMISS_KEY)).toBeNull();
  });

  it('the resend button posts to /auth/resend-verification', async () => {
    useAuth.setState({ status: 'authenticated', user: user(false) });
    renderBanner();
    fireEvent.click(await screen.findByTestId('verify-email-banner-resend'));
    await waitFor(() => expect(request).toHaveBeenCalledWith('POST', '/auth/resend-verification'));
  });
});
