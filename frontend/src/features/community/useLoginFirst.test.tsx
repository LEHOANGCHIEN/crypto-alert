import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UserMe } from '../../shared/api/types';
import { useAuth } from '../../shared/auth/auth.store';
import { useLoginFirst } from './useLoginFirst';

const action = vi.fn();

function Harness() {
  const loginFirst = useLoginFirst();
  return (
    <button type="button" onClick={() => loginFirst(action)}>
      go
    </button>
  );
}

const renderAt = () =>
  render(
    <MemoryRouter initialEntries={['/news/3']}>
      <Routes>
        <Route path="/news/3" element={<Harness />} />
        <Route path="/login" element={<p>login page</p>} />
      </Routes>
    </MemoryRouter>,
  );

const user = { id: 1, displayName: 'Demo' } as unknown as UserMe;

afterEach(() => {
  action.mockClear();
  act(() => useAuth.setState({ status: 'loading', user: null }));
});

describe('useLoginFirst', () => {
  it('a signed-in user runs the action at once; a guest goes to the login page', () => {
    act(() => useAuth.setState({ status: 'authenticated', user }));
    renderAt();
    fireEvent.click(screen.getByText('go'));
    expect(action).toHaveBeenCalledTimes(1);

    act(() => useAuth.setState({ status: 'guest', user: null }));
    fireEvent.click(screen.getByText('go'));
    expect(screen.getByText('login page')).toBeTruthy();
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('a click while the session is being restored waits: the restored user runs the action and never sees the login page', () => {
    act(() => useAuth.setState({ status: 'loading', user: null }));
    renderAt();
    fireEvent.click(screen.getByText('go'));
    expect(action).not.toHaveBeenCalled();
    expect(screen.queryByText('login page')).toBeNull();
    act(() => useAuth.setState({ status: 'authenticated', user }));
    expect(action).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('login page')).toBeNull();
    act(() => useAuth.setState({ status: 'authenticated', user: { ...user } }));
    expect(action).toHaveBeenCalledTimes(1); // decided once
  });

  it('a click while restoring that ends as a guest goes to the login page', () => {
    act(() => useAuth.setState({ status: 'loading', user: null }));
    renderAt();
    fireEvent.click(screen.getByText('go'));
    act(() => useAuth.setState({ status: 'guest', user: null }));
    expect(screen.getByText('login page')).toBeTruthy();
    expect(action).not.toHaveBeenCalled();
  });

  it('two clicks while the session is being restored run ONE action (a later click replaces the earlier one)', () => {
    act(() => useAuth.setState({ status: 'loading', user: null }));
    renderAt();
    fireEvent.click(screen.getByText('go'));
    fireEvent.click(screen.getByText('go'));
    expect(action).not.toHaveBeenCalled();
    act(() => useAuth.setState({ status: 'authenticated', user }));
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('the later click is the action that runs', () => {
    const first = vi.fn();
    const second = vi.fn();
    function Two() {
      const loginFirst = useLoginFirst();
      return (
        <>
          <button type="button" onClick={() => loginFirst(first)}>
            first
          </button>
          <button type="button" onClick={() => loginFirst(second)}>
            second
          </button>
        </>
      );
    }
    act(() => useAuth.setState({ status: 'loading', user: null }));
    render(
      <MemoryRouter>
        <Two />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByText('first'));
    fireEvent.click(screen.getByText('second'));
    act(() => useAuth.setState({ status: 'authenticated', user }));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('unmounting while the session is being restored runs no action afterwards', () => {
    act(() => useAuth.setState({ status: 'loading', user: null }));
    const view = renderAt();
    fireEvent.click(screen.getByText('go'));
    view.unmount();
    act(() => useAuth.setState({ status: 'authenticated', user }));
    expect(action).not.toHaveBeenCalled();
  });
});
