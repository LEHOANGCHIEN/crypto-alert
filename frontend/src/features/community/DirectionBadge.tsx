import { useTranslation } from 'react-i18next';
import type { IdeaDirection } from '../../shared/api/types';

/** Long and Short are price directions, so they may use the up/down colours (ARCHITECTURE §11.3). */
const STYLE: Record<IdeaDirection, { className: string; icon: string }> = {
  long: { className: 'bg-up-soft text-up', icon: 'M3 11l4-4 2.5 2.5L13 5M9.5 5H13v3.5' },
  short: { className: 'bg-down-soft text-down', icon: 'M3 5l4 4 2.5-2.5L13 11M9.5 11H13V7.5' },
  neutral: { className: 'bg-surface-3 text-text-muted', icon: 'M3 8h10' },
};

export function DirectionBadge({ direction }: { direction: IdeaDirection }) {
  const { t } = useTranslation();
  const { className, icon } = STYLE[direction];
  return (
    <span data-testid="idea-direction" data-direction={direction} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-chip px-2 py-0.5 text-meta font-semibold ${className}`}>
      <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d={icon} />
      </svg>
      {t(`community.direction.${direction}`)}
    </span>
  );
}
