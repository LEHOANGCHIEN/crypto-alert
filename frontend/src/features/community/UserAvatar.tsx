import { avatarColor } from './lib/avatar';

const SIZES = { sm: 'h-6 w-6 text-meta', md: 'h-avatar w-avatar text-body', lg: 'h-20 w-20 text-page-title' } as const;

/** Initial of the display name on a colour that always belongs to the same username (no picture upload). */
export function UserAvatar({ username, displayName, size = 'md' }: { username: string; displayName: string; size?: keyof typeof SIZES }) {
  return (
    <span aria-hidden="true" data-testid="user-avatar" className={`flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-bg ${avatarColor(username)} ${SIZES[size]}`}>
      {Array.from(displayName.trim())[0]?.toUpperCase() ?? '?'}
    </span>
  );
}
