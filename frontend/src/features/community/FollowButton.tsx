import { useTranslation } from 'react-i18next';
import { useAuth } from '../../shared/auth/auth.store';
import { Button } from '../../shared/ui/Button';
import { useFollow, useProfile } from './queries';
import { useLoginFirst } from './useLoginFirst';

/** Follow / Following. Nothing on your own profile and ideas, and nothing until the state is known. */
export function FollowButton({ username }: { username: string }) {
  const { t } = useTranslation();
  const me = useAuth((s) => s.user?.username);
  const profile = useProfile(username);
  const follow = useFollow(username);
  const loginFirst = useLoginFirst();
  if (!profile.data || me === username) return null;
  const { followedByMe, displayName } = profile.data;
  return (
    <Button
      variant={followedByMe ? 'secondary' : 'primary'}
      data-testid="follow-button"
      aria-pressed={followedByMe}
      title={followedByMe ? t('community.follow.remove', { name: displayName }) : undefined}
      disabled={follow.isPending}
      onClick={() => loginFirst(() => follow.mutate(!followedByMe))}
      className="shrink-0 whitespace-nowrap"
    >
      {t(followedByMe ? 'community.follow.active' : 'community.follow.add')}
    </Button>
  );
}
