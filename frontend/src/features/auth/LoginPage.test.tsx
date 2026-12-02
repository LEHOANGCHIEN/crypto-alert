import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../shared/i18n';
import i18n from 'i18next';
import vi_ from '../../shared/i18n/locales/vi.json';
import { LoginPage } from './LoginPage';
import { RegisterPage } from './RegisterPage';

const request = vi.hoisted(() => vi.fn());
vi.mock('../../shared/api/http', async (orig) => ({ ...(await orig<typeof import('../../shared/api/http')>()), request }));

vi.mock('../../shared/theme/ThemeProvider', () => ({ useTheme: () => ({ theme: 'dark' }) }));

function Where() {
  const l = useLocation();
  return <p data-testid="where">{`${l.pathname}${l.search}`}</p>;
}
const renderAt = (url: string, page: 'login' | 'register' = 'login', state?: unknown) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[{ pathname: page === 'login' ? '/login' : '/register', search: url, state }]}>
        {page === 'login' ? <LoginPage /> : <RegisterPage />}
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(async () => {
  request.mockReset();
  await i18n.changeLanguage('vi');
});

describe('Login page — errors from the Google redirect', () => {
  it.each(['GOOGLE_AUTH_FAILED', 'GOOGLE_EMAIL_UNVERIFIED', 'GOOGLE_NOT_CONFIGURED', 'RATE_LIMITED'] as const)('?error=%s shows the translated message and removes the parameter', async (code) => {
    request.mockResolvedValue({ google: false });
    renderAt(`?error=${code}`);
    expect(screen.getByTestId('form-error')).toHaveTextContent(vi_.errors[code]);
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(/^\/login$/));
    expect(screen.getByTestId('form-error')).toHaveTextContent(vi_.errors[code]); // stays after the parameter is gone
  });

  it('an unknown error value is ignored (and removed), no message', async () => {
    request.mockResolvedValue({ google: false });
    renderAt('?error=<script>');
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(/^\/login$/));
    expect(screen.queryByTestId('form-error')).toBeNull();
  });
});

describe('Google button', () => {
  it('is hidden while the provider is off', async () => {
    request.mockResolvedValue({ google: false });
    renderAt('');
    await waitFor(() => expect(request).toHaveBeenCalledWith('GET', '/auth/providers', undefined, { auth: false }));
    expect(screen.queryByTestId('google-button')).toBeNull();
  });

  it('shows on login and register when on, linking to the backend start URL with the encoded return-to page', async () => {
    request.mockResolvedValue({ google: true });
    const view = renderAt('', 'login', { from: '/alerts?tab=active' });
    const button = await screen.findByTestId('google-button');
    expect(button).toHaveTextContent('Tiếp tục với Google');
    expect(button).toHaveAttribute('href', '/api/v1/auth/google/start?returnTo=%2Falerts%3Ftab%3Dactive');
    expect(button.querySelector('svg[data-icon="google"]')).not.toBeNull();
    view.unmount();
    renderAt('', 'register');
    expect(await screen.findByTestId('google-button')).toHaveAttribute('href', '/api/v1/auth/google/start?returnTo=%2F');
  });

  it.each(['https://evil.example', '//evil.example', '/\\evil.example', 'alerts'])('never sends %s as return-to', async (from) => {
    request.mockResolvedValue({ google: true });
    renderAt('', 'login', { from });
    expect(await screen.findByTestId('google-button')).toHaveAttribute('href', '/api/v1/auth/google/start?returnTo=%2F');
  });
});

describe('Forgot password link (Phase 7c3)', () => {
  it('is hidden while account email is off and shown, linking to /forgot-password, when it is on', async () => {
    request.mockResolvedValue({ google: false, email: false });
    const view = renderAt('');
    await waitFor(() => expect(request).toHaveBeenCalledWith('GET', '/auth/providers', undefined, { auth: false }));
    expect(screen.queryByTestId('forgot-password-link')).toBeNull();
    view.unmount();
    request.mockResolvedValue({ google: false, email: true });
    renderAt('');
    const link = await screen.findByTestId('forgot-password-link');
    expect(link).toHaveTextContent('Quên mật khẩu?');
    expect(link).toHaveAttribute('href', '/forgot-password');
  });
});
