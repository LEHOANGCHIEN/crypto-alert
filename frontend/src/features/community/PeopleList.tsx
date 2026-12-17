import { Link } from 'react-router-dom';
import { Card } from '../../shared/ui/Card';
import { LoadMore } from './LoadMore';
import { LoadError, Message } from '../../shared/ui/PageState';
import { usePeople } from './queries';
import { UserAvatar } from './UserAvatar';

/** Followers of a person, or the people they follow. */
export function PeopleList({ username, side, empty }: { username: string; side: 'followers' | 'following'; empty: string }) {
  const list = usePeople(username, side);
  const people = [...new Map((list.data?.pages ?? []).flatMap((p) => p.items).map((p) => [p.username, p])).values()];
  if (list.isPending) return <div aria-busy="true" className="h-32 skeleton rounded-site-card bg-surface-2" />;
  if (!list.data) return <LoadError error={list.error} retry={() => void list.refetch()} />;
  if (people.length === 0) return <Message testId="profile-empty" text={empty} />;
  return (
    <div className="flex flex-col gap-6">
      <Card testId="people-list" className="divide-y divide-border">
        {people.map((p) => (
          <Link key={p.username} to={`/u/${p.username}`} data-testid={`person-${p.username}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
            <UserAvatar username={p.username} displayName={p.displayName} />
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-body font-semibold text-text">
                {p.displayName} <span className="text-meta font-normal text-text-muted">@{p.username}</span>
              </span>
              {p.bio && <span className="truncate text-meta text-text-muted">{p.bio}</span>}
            </span>
          </Link>
        ))}
      </Card>
      <LoadMore list={list} />
    </div>
  );
}
