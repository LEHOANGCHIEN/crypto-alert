import { useCallback, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../shared/auth/auth.store';

/**
 * Actions that need an account: a guest goes to the login page and comes back here. While the session is still being
 * restored (right after a page load) the decision waits for it, so a signed-in user is never sent to the login page.
 * At most one action waits: a later click replaces the earlier one, and nothing runs after the component is gone.
 */
export function useLoginFirst(): (action: () => void) => void {
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();
  const stopWaiting = useRef<(() => void) | null>(null);
  const cancel = useCallback(() => {
    stopWaiting.current?.();
    stopWaiting.current = null;
  }, []);
  useEffect(() => cancel, [cancel]);
  return useCallback(
    (action) => {
      cancel();
      const decide = () => (useAuth.getState().user ? action() : void navigate('/login', { state: { from: `${pathname}${search}${hash}` } }));
      if (useAuth.getState().status !== 'loading') return decide();
      stopWaiting.current = useAuth.subscribe((s) => {
        if (s.status === 'loading') return;
        cancel();
        decide();
      });
    },
    [cancel, navigate, pathname, search, hash],
  );
}
