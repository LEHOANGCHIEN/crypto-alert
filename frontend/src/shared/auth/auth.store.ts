import { create } from 'zustand';
import { refreshSession, request, setAccessToken, setAuthFailureHandler } from '../api/http';
import type { AuthResult, Locale, ProfileCard, Theme, UserMe, UserSettings } from '../api/types';
import { guestSettingsPatch } from '../settings/settings';
import { useSettings } from '../settings/settings.store';

type Status = 'loading' | 'authenticated' | 'guest';

type RegisterInput = { email: string; password: string; displayName: string; locale: Locale; theme: Theme; timezone: string };

type AuthState = {
  status: Status;
  user: UserMe | null;
  /** Settings the user picked while the session was being restored: they win over the account's values (Phase 8). */
  picked: Partial<UserSettings>;
  /** Session restore on app start: refresh cookie → access token → profile (ARCHITECTURE §3.4). */
  restore: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  /** "Use the demo account" (Phase 8): a session without typing its password. */
  loginDemo: () => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (patch: Partial<ProfileCard>) => Promise<UserMe>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  /** Google-only account → account with a password (API.md §3.1 `POST /auth/set-password`). */
  setPassword: (newPassword: string) => Promise<void>;
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  /** Reloads `GET /users/me` (e.g. after the email was verified in this browser). */
  refreshMe: () => Promise<void>;
};

export const useAuth = create<AuthState>((set, get) => ({
  status: 'loading',
  user: null,
  picked: {},

  async restore() {
    try {
      const refreshed = await refreshSession();
      if (!refreshed) return set({ status: 'guest', user: null, picked: {} });
      const user = await request<UserMe>('GET', '/users/me');
      const { picked } = get();
      const hasPicks = Object.keys(picked).length > 0;
      // Merged before anything reads the account (PreferencesSync), then saved like any other setting change.
      set({ status: 'authenticated', user: hasPicks ? { ...user, settings: { ...user.settings, ...picked } } : user, picked: {} });
      if (hasPicks) void get().updateSettings(picked).catch((err: unknown) => console.warn('[settings] saving the settings picked during the restore failed', err));
    } catch {
      set({ status: 'guest', user: null, picked: {} });
    }
  },

  async login(email, password) {
    const r = await request<AuthResult>('POST', '/auth/login', { email, password }, { auth: false });
    setAccessToken(r.accessToken);
    set({ status: 'authenticated', user: r.user });
  },

  async loginDemo() {
    const r = await request<AuthResult>('POST', '/auth/demo', undefined, { auth: false });
    setAccessToken(r.accessToken);
    set({ status: 'authenticated', user: r.user });
  },

  async register(input) {
    const r = await request<AuthResult>('POST', '/auth/register', input, { auth: false });
    setAccessToken(r.accessToken);
    // The guest's display values become the account's settings (AC-SET-01): applied at once (PreferencesSync keeps
    // them instead of the defaults) and saved by one PATCH that registration never waits for and never fails on.
    const guest = guestSettingsPatch(useSettings.getState());
    set({ status: 'authenticated', user: guest ? { ...r.user, settings: { ...r.user.settings, ...guest } } : r.user });
    if (guest) {
      void request<UserSettings>('PATCH', '/users/me/settings', guest)
        .then((settings) => {
          const user = get().user;
          if (user?.id === r.user.id) set({ user: { ...user, settings } });
        })
        .catch((err: unknown) => console.warn('[settings] saving the guest settings after registering failed', err));
    }
  },

  async logout() {
    try {
      await request<null>('POST', '/auth/logout', undefined, { auth: false });
    } catch {
      /* the server session may already be gone; local logout still happens */
    }
    setAccessToken(null);
    set({ status: 'guest', user: null });
  },

  async updateProfile(patch) {
    const user = await request<UserMe>('PATCH', '/users/me', patch);
    set({ user });
    return user;
  },

  async changePassword(currentPassword, newPassword) {
    await request<null>('POST', '/auth/change-password', { currentPassword, newPassword });
  },

  async setPassword(newPassword) {
    await request<null>('POST', '/auth/set-password', { newPassword });
    const user = get().user;
    if (user) set({ user: { ...user, hasPassword: true } });
  },

  async refreshMe() {
    if (get().status !== 'authenticated') return;
    set({ user: await request<UserMe>('GET', '/users/me') });
  },

  async updateSettings(patch) {
    // No session yet: remembered, and applied + saved by `restore` if it turns out to be a user.
    if (get().status === 'loading') return set({ picked: { ...get().picked, ...patch } });
    const settings = await request<UserSettings>('PATCH', '/users/me/settings', patch);
    const user = get().user;
    if (user) set({ user: { ...user, settings } });
  },
}));

// When the session can no longer be refreshed the user is a guest again (RequireAuth redirects to /login).
setAuthFailureHandler(() => {
  setAccessToken(null);
  useAuth.setState({ status: 'guest', user: null });
});
