import { Link, useLocation } from 'react-router-dom';

/** Link to the login page that returns to this page (guests see it instead of a form). */
export function LoginHint({ text, testId }: { text: string; testId: string }) {
  const { pathname, search, hash } = useLocation();
  return (
    <Link to="/login" state={{ from: `${pathname}${search}${hash}` }} data-testid={testId} className="self-start text-body font-medium text-accent hover:underline">
      {text}
    </Link>
  );
}
