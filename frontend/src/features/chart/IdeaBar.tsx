import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { Idea } from '../../shared/api/types';

/** Slim bar above the chart of an idea, with the way back to the user's own settings. */
export function IdeaBar({ idea, tooOld, onRestore }: { idea: Idea; tooOld: boolean; onRestore: () => void }) {
  const { t } = useTranslation();
  return (
    <div data-testid="idea-bar" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-surface-2 px-3 py-1.5 text-row text-text-muted">
      <span className="flex min-w-0 flex-1 gap-1">
        <span className="shrink-0">{t('chart.idea.viewing')}</span>
        <Link to={`/ideas/${idea.id}`} data-testid="idea-bar-title" className="truncate font-medium text-text hover:text-accent">
          “{idea.title}”
        </Link>
      </span>
      <button type="button" data-testid="idea-bar-restore" onClick={onRestore} className="shrink-0 text-accent hover:underline">
        {t('chart.idea.restore')}
      </button>
      {tooOld && (
        <p role="status" data-testid="idea-bar-old" className="w-full">
          {t('chart.idea.tooOld')}
        </p>
      )}
    </div>
  );
}
