import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { NotFoundPage } from '../../app/pages/NotFoundPage';
import { ApiError } from '../../shared/api/http';
import { parseId } from '../../shared/community/queries';
import { useNow } from '../../shared/format/useNow';
import { Breadcrumb } from '../../shared/ui/Breadcrumb';
import { MindItem } from './MindItem';
import { LoadError } from '../../shared/ui/PageState';
import { useMind } from './queries';

/** `/minds/:id`: one mind with its comments open (target of links from notifications and the queue). */
export function MindPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const now = useNow();
  const id = parseId(useParams().id);
  const mind = useMind(id);
  if (id === null || (mind.error instanceof ApiError && mind.error.code === 'MIND_NOT_FOUND')) return <NotFoundPage />;
  return (
    <div data-testid="page-mind" className="mx-auto w-full max-w-4xl px-0 sm:px-4">
      <Breadcrumb items={[{ label: t('community.minds.title'), to: '/minds' }, { label: mind.data?.symbol ?? t('community.minds.single') }]} />
      <h1 className="sr-only">{t('community.minds.single')}</h1>
      {mind.data ? (
        <MindItem key={id} mind={mind.data} now={now} open onDeleted={() => navigate('/minds', { replace: true })} />
      ) : mind.isError ? (
        <LoadError error={mind.error} retry={() => void mind.refetch()} />
      ) : (
        <div aria-busy="true" className="h-40 skeleton rounded-site-card bg-surface-2" />
      )}
    </div>
  );
}
