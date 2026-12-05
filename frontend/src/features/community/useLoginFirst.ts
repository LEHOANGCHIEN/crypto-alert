import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../shared/auth/auth.store';

/**
 * Actions that need an account: a guest goes to the login page and comes back here. While the session is still being
 * restored (right after a page load) the decision waits for it, so a signed-in user is never sent to the login page.
 */
export function useLoginFirst(): (action: () => void) => void {
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();
  return (action) => {
    const decide = () => (useAuth.getState().user ? action() : void navigate('/login', { state: { from: `${pathname}${search}${hash}` } }));
    if (useAuth.getState().status !== 'loading') return decide();
    const stop = useAuth.subscribe((s) => {
      if (s.status === 'loading') return;
      stop();
      decide();
    });
  };
}
