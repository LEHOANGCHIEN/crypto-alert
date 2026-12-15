import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import '../../shared/i18n';
import type { UserMe } from '../../shared/api/types';
import { useAuth } from '../../shared/auth/auth.store';
import { AssistantButton } from './AssistantButton';
import { useDock } from './dock.store';

const user = { id: 1, displayName: 'Demo' } as unknown as UserMe;

const renderButton = () =>
  render(
    <MemoryRouter initialEntries={['/markets']}>
      <Routes>
        <Route path="/markets" element={<AssistantButton />} />
        <Route path="/login" element={<p>login page</p>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => act(() => useDock.setState({ open: false })));
afterEach(() => act(() => useAuth.setState({ status: 'loading', user: null })));

describe('AssistantButton (review 7f, ruling 8)', () => {
  it('right after a reload (session loading) a signed-in user opens the dock after the restore and never sees /login', () => {
    act(() => useAuth.setState({ status: 'loading', user: null }));
    renderButton();
    fireEvent.click(screen.getByTestId('assistant-button'));
    expect(useDock.getState().open).toBe(false);
    expect(screen.queryByText('login page')).toBeNull();
    act(() => useAuth.setState({ status: 'authenticated', user }));
    expect(useDock.getState().open).toBe(true);
    expect(screen.queryByText('login page')).toBeNull();
  });

  it('a signed-in user opens the dock at once; a guest goes to /login', () => {
    act(() => useAuth.setState({ status: 'authenticated', user }));
    renderButton();
    fireEvent.click(screen.getByTestId('assistant-button'));
    expect(useDock.getState().open).toBe(true);
    act(() => useAuth.setState({ status: 'guest', user: null }));
    fireEvent.click(screen.getByTestId('assistant-button'));
    expect(screen.getByText('login page')).toBeTruthy();
  });
});
