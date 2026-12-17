import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../shared/i18n';
import { AlertsPanel } from '../features/alerts/AlertsPanel';
import { NotificationsList } from '../features/notifications/NotificationsList';
import { useAuth } from '../shared/auth/auth.store';
import { AlertsPage } from './pages/AlertsPage';
import { BottomPanel } from './shells/chart/BottomPanel';

const request = vi.hoisted(() => vi.fn());
vi.mock('../shared/api/http', async (orig) => ({ ...(await orig<typeof import('../shared/api/http')>()), request }));

/** What the two lists answer: still on the way, failed, or really empty. */
type State = 'loading' | 'failed' | 'empty';
const answer = (state: State) => (_method: string, path: string) => {
  if (!path.startsWith('/alerts') && !path.startsWith('/notifications')) return Promise.resolve([]);
  if (state === 'loading') return new Promise(() => {});
  if (state === 'failed') return Promise.reject(new Error('boom'));
  return Promise.resolve(path.startsWith('/alerts') ? [] : { items: [], unreadCount: 0 });
};

function show(state: State, element: React.ReactNode) {
  request.mockImplementation(answer(state));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{element}</MemoryRouter>
    </QueryClientProvider>,
  );
}

const text = (testId: string) => screen.getByTestId(testId).textContent;

beforeEach(() => useAuth.setState({ status: 'authenticated' }));
afterEach(() => {
  cleanup();
  request.mockReset();
});

describe.each(['loading', 'failed'] as const)('counts while the list is %s', (state) => {
  /** A failure is shown by the list itself: wait for it, so the assertions are about the settled state. */
  const settled = async (testId: string) => {
    if (state === 'failed') await screen.findByTestId(testId);
  };

  it('alerts page: tabs without a number, no summary', async () => {
    show(state, <AlertsPage />);
    await settled('load-error');
    expect(['all', 'active', 'triggered'].map((f) => text(`alerts-filter-${f}`))).toEqual(['Tất cả', 'Đang chạy', 'Đã kích hoạt']);
    expect(screen.queryByTestId('alerts-summary')).toBeNull();
  });

  it('notifications page: tabs without a number, no summary', async () => {
    show(state, <NotificationsList />);
    await settled('load-error');
    expect(['all', 'unread'].map((f) => text(`notifications-filter-${f}`))).toEqual(['Tất cả', 'Chưa đọc']);
    expect(screen.queryByTestId('notifications-summary')).toBeNull();
  });

  it('chart bottom panel: tab without a number, and no "nothing yet" text', async () => {
    show(state, <BottomPanel symbol="BTCUSDT" centerHeight={800} />);
    await settled('bottom-load-error');
    expect(text('bottom-tab-active')).toBe('Cảnh báo đang chạy');
    expect(screen.queryByTestId('bottom-active-empty')).toBeNull();
  });

  it('chart alerts panel: no "0 of 20" line', async () => {
    show(state, <AlertsPanel />);
    await settled('alerts-error');
    expect(screen.queryByTestId('alerts-active-hint')).toBeNull();
  });
});

describe('counts of a list that really is empty', () => {
  it('say 0', async () => {
    show('empty', <AlertsPage />);
    await waitFor(() => expect(text('alerts-filter-all')).toBe('Tất cả (0)'));
    cleanup();
    show('empty', <NotificationsList />);
    await waitFor(() => expect(text('notifications-filter-all')).toBe('Tất cả (0)'));
    cleanup();
    show('empty', <BottomPanel symbol="BTCUSDT" centerHeight={800} />);
    await waitFor(() => expect(text('bottom-tab-active')).toBe('Cảnh báo đang chạy (0)'));
  });
});
