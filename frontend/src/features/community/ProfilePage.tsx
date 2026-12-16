import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet, useOutletContext, useParams } from 'react-router-dom';
import { NotFoundPage } from '../../app/pages/NotFoundPage';
import { ApiError } from '../../shared/api/http';
import type { PublicProfile } from '../../shared/api/types';
import { useAuth } from '../../shared/auth/auth.store';
import { formatMonth } from '../../shared/format';
import { useFormat } from '../../shared/format/useFormat';
import { FollowButton } from './FollowButton';
import { IdeaGrid } from './IdeaGrid';
import { MindList } from './MindList';
import { Breadcrumb } from '../../shared/ui/Breadcrumb';
import { LoadError, Message } from '../../shared/ui/PageState';
import { PublishIdeaLink } from './PublishIdeaLink';
import { PeopleList } from './PeopleList';
import { useProfile } from './queries';
import { UserAvatar } from './UserAvatar';

const TABS = [
  { id: 'ideas', path: '' },
  { id: 'minds', path: '/minds' },
  { id: 'followers', path: '/followers' },
  { id: 'following', path: '/following' },
] as const;

/** `/u/:username` and its tabs (AC-COMM-01). An unknown name shows the 404 page. */
export function ProfilePage() {
  const { username = '' } = useParams();
  const name = /^[a-z0-9_]{3,20}$/i.test(username) ? username.toLowerCase() : null;
  const profile = useProfile(name);
  if (name === null || (profile.error instanceof ApiError && profile.error.code === 'USER_NOT_FOUND')) return <NotFoundPage />;
  return (
    <div data-testid="page-profile" className="mx-auto flex w-full max-w-site flex-col gap-6 px-0 sm:px-4 lg:px-8">
      {profile.data ? <Profile profile={profile.data} /> : profile.isError ? <LoadError error={profile.error} retry={() => void profile.refetch()} /> : <div data-testid="profile-loading" aria-busy="true" className="h-40 skeleton rounded-site-card bg-surface-2" />}
    </div>
  );
}

function Profile({ profile }: { profile: PublicProfile }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const mine = useAuth((s) => s.user?.username) === profile.username;
  return (
    <>
      <div>
        <Breadcrumb items={[{ label: profile.displayName }]} />
        <header className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <UserAvatar username={profile.username} displayName={profile.displayName} size="lg" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <h1 data-testid="profile-name" className="break-words text-site-section font-extrabold text-text">
              {profile.displayName}
            </h1>
            <p className="flex flex-wrap gap-x-3 text-body text-text-muted">
              <span data-testid="profile-username">@{profile.username}</span>
              <span data-testid="profile-joined">{t('community.profile.joined', { month: formatMonth(profile.joinedAt) })}</span>
            </p>
            {profile.bio && (
              <p data-testid="profile-bio" className="max-w-article break-words text-body text-text">
                {profile.bio}
              </p>
            )}
            <dl className="flex flex-wrap gap-x-6 gap-y-1 text-body text-text-muted">
              {(['followers', 'following', 'ideas', 'minds'] as const).map((k) => (
                <div key={k} className="flex flex-row-reverse gap-1.5">
                  <dt>{t(`community.profile.${k}`)}</dt>
                  <dd data-testid={`profile-count-${k}`} className="font-semibold text-text">
                    {fmt.decimal(profile[k], 0)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="shrink-0 empty:hidden">
            <FollowButton username={profile.username} />
          </div>
          {mine && (
            <Link to="/settings#profile" data-testid="profile-edit" className="self-start whitespace-nowrap rounded-button border border-border bg-surface-2 px-4 py-2 text-body font-medium text-text hover:bg-surface-3">
              {t('community.profile.edit')}
            </Link>
          )}
        </header>
      </div>
      <nav aria-label={t('community.profile.tabsLabel')} data-testid="profile-tabs" className="overflow-x-auto border-b border-border">
        <ul className="flex min-w-max gap-6">
          {TABS.map((tab) => (
            <li key={tab.id}>
              <NavLink
                to={`/u/${profile.username}${tab.path}`}
                end
                data-testid={`profile-tab-${tab.id}`}
                className={({ isActive }) => `block whitespace-nowrap border-b-2 py-3 text-body font-medium ${isActive ? 'border-accent text-text' : 'border-transparent text-text-muted hover:text-text'}`}
              >
                {t(`community.profile.${tab.id}`)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <Outlet context={profile} />
    </>
  );
}

const useProfileContext = (): PublicProfile => useOutletContext<PublicProfile>();

export function ProfileIdeas() {
  const { t } = useTranslation();
  const { username } = useProfileContext();
  const mine = useAuth((s) => s.user?.username === username);
  return (
    <IdeaGrid
      query={{ author: username }}
      empty={
        <Message testId="profile-empty" text={t('community.profile.emptyIdeas')}>
          {mine && <PublishIdeaLink testId="ideas-empty-publish" />}
        </Message>
      }
    />
  );
}
export function ProfileMinds() {
  const { t } = useTranslation();
  return <MindList query={{ author: useProfileContext().username }} empty={<Message testId="profile-empty" text={t('community.profile.emptyMinds')} />} />;
}
export function ProfileFollowers() {
  const { t } = useTranslation();
  return <PeopleList side="followers" username={useProfileContext().username} empty={t('community.profile.emptyFollowers')} />;
}
export function ProfileFollowing() {
  const { t } = useTranslation();
  return <PeopleList side="following" username={useProfileContext().username} empty={t('community.profile.emptyFollowing')} />;
}
