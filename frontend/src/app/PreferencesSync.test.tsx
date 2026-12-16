import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import i18n from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../shared/i18n';
import type { UserMe } from '../shared/api/types';
import { useAuth } from '../shared/auth/auth.store';
import { DEFAULT_STORED_SETTINGS } from '../shared/settings/settings';
import { useSettings } from '../shared/settings/settings.store';
import { ThemeProvider } from '../shared/theme/ThemeProvider';
import { PreferencesSync } from './PreferencesSync';
import { usePreferenceActions } from './usePreferenceActions';

const request = vi.hoisted(() => vi.fn());
const refreshSession = vi.hoisted(() => vi.fn());
vi.mock('../shared/api/http', async (orig) => ({ ...(await orig<typeof import('../shared/api/http')>()), request, refreshSession, setAccessToken: vi.fn() }));

const ACCOUNT = { locale: 'vi', theme: 'dark', timezone: 'UTC', fontSize: 'lg', reduceMotion: false, numberFormat: null, defaultInterval: '1h' } as const;
const user: UserMe = {
  id: 7, email: 'a@example.com', username: 'a_1', displayName: 'A', bio: null, role: 'user', createdAt: '2026-12-16T00:00:00.000Z',
  settings: { ...ACCOUNT }, hasPassword: true, identities: [], emailVerified: true, isDemo: false,
};

/** The header controls, reduced to two buttons. */
function Controls() {
  const { changeLocale, changeTheme } = usePreferenceActions();
  return (
    <>
      <button type="button" onClick={() => changeLocale('en')}>english</button>
      <button type="button" onClick={() => changeTheme('light')}>light</button>
    </>
  );
}

/** Renders the sync + the controls with a session restore that the test finishes itself. */
function start() {
  let finish!: (refreshed: boolean) => void;
  refreshSession.mockReturnValue(new Promise<boolean>((resolve) => (finish = resolve)));
  render(
    <ThemeProvider>
      <PreferencesSync />
      <Controls />
    </ThemeProvider>,
  );
  const restored = useAuth.getState().restore();
  return async (refreshed: boolean) => {
    await act(async () => {
      finish(refreshed);
      await restored;
    });
  };
}
const patches = () => request.mock.calls.filter(([method]) => method === 'PATCH');

beforeEach(async () => {
  localStorage.clear();
  request.mockReset();
  request.mockImplementation((method: string, _path: string, body: object) => Promise.resolve(method === 'PATCH' ? { ...ACCOUNT, ...body } : user));
  useAuth.setState({ status: 'loading', user: null });
  useSettings.getState().patch({ ...DEFAULT_STORED_SETTINGS });
  await i18n.changeLanguage('vi');
});
afterEach(cleanup);

describe('a language or theme picked while the session is being restored (Phase 8 §7)', () => {
  it('wins over the account value applied after the restore, and is saved to the account', async () => {
    const finish = start();
    fireEvent.click(screen.getByText('english'));
    fireEvent.click(screen.getByText('light'));
    await finish(true);

    await waitFor(() => expect(patches()).toEqual([['PATCH', '/users/me/settings', { locale: 'en', theme: 'light' }]]));
    expect(i18n.language).toBe('en');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(useSettings.getState().fontSize).toBe('lg'); // what was not picked still comes from the account
    expect(useAuth.getState().user?.settings).toMatchObject({ locale: 'en', theme: 'light', fontSize: 'lg' });
  });

  it('nothing picked: the account values are applied and nothing is saved', async () => {
    await i18n.changeLanguage('en');
    const finish = start();
    await finish(true);
    expect(i18n.language).toBe('vi');
    expect(patches()).toHaveLength(0);
  });

  it('the restore ends as a guest: the pick stays in the browser and is not carried into a later login', async () => {
    const finish = start();
    fireEvent.click(screen.getByText('english'));
    await finish(false);
    expect(i18n.language).toBe('en');
    expect(patches()).toHaveLength(0);

    request.mockImplementation((method: string) => Promise.resolve(method === 'POST' ? { accessToken: 't', user } : user));
    await act(() => useAuth.getState().login('a@example.com', 'Passw0rdX1'));
    expect(i18n.language).toBe('vi'); // the account wins on a normal login (AC-I18N-05)
    expect(patches()).toHaveLength(0);
  });
});
