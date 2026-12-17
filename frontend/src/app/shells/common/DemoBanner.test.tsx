import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import i18n from 'i18next';
import '../../../shared/i18n';
import type { UserMe } from '../../../shared/api/types';
import { useAuth } from '../../../shared/auth/auth.store';
import { DemoBanner } from './DemoBanner';

const user = (isDemo: boolean): UserMe => ({
  id: 1, email: 'a@b.co', username: 'user', displayName: 'A', bio: null, role: 'user', createdAt: '2026-12-02T00:00:00.000Z',
  settings: { locale: 'vi', theme: 'dark', timezone: 'UTC', fontSize: 'md', reduceMotion: false, numberFormat: null, defaultInterval: '1h' }, hasPassword: true, identities: [], emailVerified: true, isDemo,
});

beforeEach(async () => {
  await i18n.changeLanguage('vi');
});

describe('DemoBanner', () => {
  it('tells a demo session that the data is reset daily and posting is off', () => {
    useAuth.setState({ status: 'authenticated', user: user(true) });
    render(<DemoBanner />);
    expect(screen.getByTestId('demo-banner')).toHaveTextContent('đặt lại mỗi ngày lúc 07:00 (giờ Việt Nam)');
  });

  it('has a short line for phones and keeps the full sentence for wider screens', async () => {
    useAuth.setState({ status: 'authenticated', user: user(true) });
    render(<DemoBanner />);
    const short = screen.getByTestId('demo-banner-short');
    expect(short).toHaveTextContent('Tài khoản demo · dữ liệu đặt lại lúc 07:00 mỗi ngày');
    expect(short).toHaveClass('md:hidden');
    expect(screen.getByTestId('demo-banner-full')).toHaveClass('hidden', 'md:inline');
    await act(() => i18n.changeLanguage('en'));
    expect(short).toHaveTextContent('Demo account · data resets daily at 07:00 (UTC+7)');
  });

  it.each([
    ['a normal account', () => useAuth.setState({ status: 'authenticated', user: user(false) })],
    ['a guest', () => useAuth.setState({ status: 'guest', user: null })],
  ])('is not shown to %s', (_name, setup) => {
    setup();
    render(<DemoBanner />);
    expect(screen.queryByTestId('demo-banner')).toBeNull();
  });
});
