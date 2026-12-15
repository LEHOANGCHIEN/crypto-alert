import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import '../../shared/i18n';
import type { UserMe } from '../../shared/api/types';
import { useAuth } from '../../shared/auth/auth.store';
import { ScreenerNlField } from './ScreenerNlField';

const user = { id: 1, displayName: 'Demo' } as unknown as UserMe;
const renderField = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <ScreenerNlField onApply={() => {}} />
      </MemoryRouter>
    </QueryClientProvider>,
  );

afterEach(() => act(() => useAuth.setState({ status: 'loading', user: null })));

describe('ScreenerNlField (review 7f, ruling 8)', () => {
  it('while the session is restored: the signed-in field, disabled, without the guest login text; then enabled', () => {
    act(() => useAuth.setState({ status: 'loading', user: null }));
    renderField();
    expect(screen.getByTestId('screener-nl-input')).toHaveProperty('disabled', true);
    expect(screen.queryByTestId('screener-nl-login')).toBeNull();
    act(() => useAuth.setState({ status: 'authenticated', user }));
    expect(screen.getByTestId('screener-nl-input')).toHaveProperty('disabled', false);
    expect(screen.queryByTestId('screener-nl-login')).toBeNull();
  });

  it('a guest sees the field disabled with the login text', () => {
    act(() => useAuth.setState({ status: 'guest', user: null }));
    renderField();
    expect(screen.getByTestId('screener-nl-input')).toHaveProperty('disabled', true);
    expect(screen.getByTestId('screener-nl-login').textContent).toContain('Đăng nhập để dùng');
  });
});
