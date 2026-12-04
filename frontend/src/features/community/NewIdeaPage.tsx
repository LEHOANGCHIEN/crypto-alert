import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError, request } from '../../shared/api/http';
import type { Idea, IdeaDirection } from '../../shared/api/types';
import { useAuth } from '../../shared/auth/auth.store';
import { useIdeaDraft, type IdeaDraft } from '../../shared/community/idea-draft.store';
import { COMMUNITY } from '../../shared/community/queries';
import { errorText } from '../../shared/i18n/errorText';
import { useLastSymbol } from '../../shared/nav/lastSymbol';
import { Breadcrumb } from '../../shared/ui/Breadcrumb';
import { Button } from '../../shared/ui/Button';
import { Card } from '../../shared/ui/Card';
import { toast } from '../../shared/ui/toast';
import { useForm } from '../../shared/ui/useForm';
import { IdeaFields, validateIdea, type IdeaValues } from './IdeaFields';
import { Message } from './PageState';
import { SymbolChip } from './SymbolChip';
import { VerifyNotice } from './VerifyNotice';

/** `/ideas/new` (AC-COMM-02): the chart that was captured on Supercharts plus a title, a direction and a text. */
export function NewIdeaPage() {
  const { t } = useTranslation();
  // The draft as it was when the page opened: it is discarded at the moment of publishing, while this page is still on screen.
  const [draft] = useState(() => useIdeaDraft.getState().draft);
  const symbol = useLastSymbol((s) => s.symbol);
  return (
    <div data-testid="page-idea-new" className="mx-auto w-full max-w-4xl px-0 sm:px-4">
      <Breadcrumb items={[{ label: t('community.ideas.title'), to: '/ideas' }, { label: t('community.ideas.newTitle') }]} />
      <h1 className="mb-6 text-page-title font-extrabold text-text">{t('community.ideas.newTitle')}</h1>
      {draft ? (
        <NewIdeaForm draft={draft} />
      ) : (
        <Message testId="idea-from-chart" text={t('community.ideas.fromChart')}>
          <p className="max-w-md text-body text-text-muted">{t('community.ideas.fromChartHint')}</p>
          <Link to={`/chart/${symbol}`} data-testid="idea-go-chart" className="rounded-button bg-accent px-4 py-2 text-body font-medium text-bg">
            {t('community.ideas.goChart')}
          </Link>
        </Message>
      )}
    </div>
  );
}

function NewIdeaForm({ draft }: { draft: IdeaDraft }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queries = useQueryClient();
  const verified = useAuth((s) => s.user!.emailVerified);
  const [refused, setRefused] = useState(false);
  const [busy, setBusy] = useState(false);
  const form = useForm<IdeaValues>({ title: '', body: '', direction: 'neutral' }, validateIdea);
  const { symbol, interval } = draft.chartState;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.beginSubmit()) return;
    const data = new FormData();
    data.set('image', draft.image, 'chart');
    data.set('data', JSON.stringify({ symbol, interval, direction: form.values.direction as IdeaDirection, title: form.values.title, body: form.values.body, chartState: draft.chartState }));
    setBusy(true);
    try {
      const idea = await request<Idea>('POST', '/ideas', data);
      void queries.invalidateQueries({ queryKey: [COMMUNITY] });
      toast.success(t('community.ideas.published'));
      await navigate(`/ideas/${idea.id}`, { replace: true });
      useIdeaDraft.getState().discard();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') setRefused(true);
      else if (!form.applyServerErrors(err instanceof ApiError ? err.details : undefined)) toast.error(errorText(t, err));
      setBusy(false);
    }
  };

  return (
    <form noValidate onSubmit={onSubmit} data-testid="idea-form" className="flex flex-col gap-6">
      {(!verified || refused) && <VerifyNotice />}
      <Card className="overflow-hidden">
        <img data-testid="idea-preview" src={draft.previewUrl} alt={t('community.ideas.imageAlt', { title: symbol })} className="w-full" />
        <div className="flex items-center gap-2 border-t border-border px-4 py-3">
          <SymbolChip symbol={symbol} />
          <span data-testid="idea-interval" className="font-mono text-meta text-text-muted">
            {interval}
          </span>
        </div>
      </Card>
      <IdeaFields form={form} />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-meta text-text-muted">
          <Trans i18nKey="community.ideas.rules" components={{ 1: <Link to="/community-rules" className="text-accent hover:underline" /> }} />
        </p>
        <Button type="submit" disabled={busy} aria-busy={busy} data-testid="idea-submit">
          {t('community.ideas.submit')}
        </Button>
      </div>
    </form>
  );
}
