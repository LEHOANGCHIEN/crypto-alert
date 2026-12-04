import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../shared/auth/auth.store';

/** Actions that need an account: a guest goes to the login page and comes back here. */
export function useLoginFirst(): (action: () => void) => void {
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();
  const user = useAuth((s) => s.user);
  return (action) => (user ? action() : void navigate('/login', { state: { from: `${pathname}${search}${hash}` } }));
}
