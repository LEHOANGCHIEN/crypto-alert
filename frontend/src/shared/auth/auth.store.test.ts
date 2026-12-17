import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthResult, UserMe } from '../api/types';
import { DEFAULT_STORED_SETTINGS } from '../settings/settings';
import { useSettings } from '../settings/settings.store';
import { useAuth } from './auth.store';

const request = vi.hoisted(() => vi.fn());
vi.mock('../api/http', async (orig) => ({ ...(await orig<typeof import('../api/http')>()), request, setAccessToken: vi.fn() }));

const DEFAULTS = { locale: 'vi', theme: 'dark', timezone: 'UTC', fontSize: 'md', reduceMotion: false, numberFormat: null, defaultInterval: '1h' } as const;
const user: UserMe = {
  id: 7, email: 'new@example.com', username: 'new_1', displayName: 'New', bio: null, role: 'user', createdAt: '2026-12-03T00:00:00.000Z',
  settings: { ...DEFAULTS }, hasPassword: true, identities: [], emailVerified: false, isDemo: false,
};
const registered: AuthResult = { accessToken: 'token', user } as AuthResult;
const input = { email: 'new@example.com', password: 'Passw0rdX1', displayName: 'New', locale: 'vi', theme: 'dark', timezone: 'UTC' } as const;
const GUEST = { fontSize: 'lg', reduceMotion: true, numberFormat: 'dot_decimal', defaultInterval: '4h' } as const;

/** POST /auth/register answers at once; PATCH /users/me/settings behaves as the test says. */
const answer = (patch: () => Promise<unknown>) =>
  request.mockImplementation((method: string) => (method === 'POST' ? Promise.resolve(registered) : patch()));
const patchCalls = () => request.mock.calls.filter(([method]) => method === 'PATCH');

beforeEach(() => {
  request.mockReset();
  useAuth.setState({ status: 'guest', user: null });
  useSettings.getState().patch({ ...DEFAULT_STORED_SETTINGS, ...GUEST });
});
afterEach(() => vi.restoreAllMocks());

describe('register keeps the guest settings (7c4 review ruling 8)', () => {
  it('does not wait for the settings PATCH: a PATCH that never answers does not delay registration', async () => {
    answer(() => new Promise(() => {}));
    await useAuth.getState().register(input);
    expect(useAuth.getState().status).toBe('authenticated');
    expect(useAuth.getState().user?.settings).toMatchObject(GUEST); // applied at once, not the defaults
    expect(request).toHaveBeenCalledWith('POST', '/auth/register', input, { auth: false });
    expect(patchCalls()).toEqual([['PATCH', '/users/me/settings', GUEST]]);
  });

  it('a failed PATCH never fails registration: it is only logged', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    answer(() => Promise.reject(new Error('network down')));
    await expect(useAuth.getState().register(input)).resolves.toBeUndefined();
    await vi.waitFor(() => expect(warn).toHaveBeenCalledTimes(1));
    expect(useAuth.getState().status).toBe('authenticated');
    expect(useAuth.getState().user?.settings).toMatchObject(GUEST);
  });

  it('the saved settings from the server replace the local copy', async () => {
    const saved = { ...DEFAULTS, ...GUEST };
    answer(() => Promise.resolve(saved));
    await useAuth.getState().register(input);
    await vi.waitFor(() => expect(useAuth.getState().user?.settings).toEqual(saved));
  });

  it('a guest with the default display values sends no PATCH', async () => {
    useSettings.getState().patch(DEFAULT_STORED_SETTINGS);
    answer(() => Promise.reject(new Error('must not be called')));
    await useAuth.getState().register(input);
    expect(patchCalls()).toHaveLength(0);
    expect(useAuth.getState().user).toEqual(user);
  });
});
