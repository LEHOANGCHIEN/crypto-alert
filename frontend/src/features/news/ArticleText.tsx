import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { ApiError } from '../../shared/api/http';
import type { NewsArticle } from '../../shared/api/types';
import { useFormat } from '../../shared/format/useFormat';
import { errorText } from '../../shared/i18n/errorText';
import { Button } from '../../shared/ui/Button';
import { toast } from '../../shared/ui/toast';
import { useLoginFirst } from '../community/useLoginFirst';
import { ArticleBody } from './ArticleBody';
import { useNewsArticle, useTranslateArticle } from './queries';

type Props = { article: NewsArticle; html: string };

/**
 * The article text (AC-NEWS-07). English UI: the original, as before. Vietnamese UI: the stored translation by default, with the AI
 * note and a switch to the original (`?original=1`); without one, the original with its source and the translate button.
 */
export function ArticleText({ article, html }: Props) {
  const { t } = useTranslation();
  const { locale } = useFormat();
  const [params, setParams] = useSearchParams();
  const translation = article.contentHtmlVi;
  if (locale !== 'vi') return <ArticleBody html={html} lang="en" />;

  const showOriginal = translation === null || params.get('original') === '1';
  const toggle = () =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (showOriginal) next.delete('original');
        else next.set('original', '1');
        return next;
      },
      { replace: true },
    );
  return (
    <>
      <div className="flex max-w-article flex-wrap items-center gap-x-4 gap-y-2">
        {showOriginal ? (
          <p data-testid="news-original-label" className="text-meta text-text-muted">
            {t('news.translate.originalFrom', { source: article.sourceName })}
          </p>
        ) : (
          <p data-testid="news-translation-note" className="text-meta text-text-muted">
            {t('news.translate.note')}
          </p>
        )}
        {translation !== null ? (
          <button type="button" data-testid="news-translation-toggle" onClick={toggle} className="text-meta font-medium text-accent hover:underline">
            {showOriginal ? t('news.translate.showTranslation') : t('news.translate.showOriginal')}
          </button>
        ) : (
          article.translatable && <TranslateButton id={article.id} />
        )}
      </div>
      <ArticleBody html={showOriginal ? html : translation} lang={showOriginal ? 'en' : 'vi'} />
    </>
  );
}

/** A guest is sent to the login page and comes back here. Translating can take a minute; the rest of the page stays usable. */
function TranslateButton({ id }: { id: number }) {
  const { t } = useTranslation();
  const loginFirst = useLoginFirst();
  const translate = useTranslateArticle(id);
  const article = useNewsArticle(id);
  const start = () =>
    translate.mutate(undefined, {
      onError: (err) => {
        toast.error(errorText(t, err));
        if (err instanceof ApiError && err.code === 'NEWS_NOT_TRANSLATABLE') void article.refetch();
      },
    });
  return (
    <Button variant="secondary" data-testid="news-translate" disabled={translate.isPending} aria-busy={translate.isPending} onClick={() => loginFirst(start)}>
      {translate.isPending ? t('news.translate.pending') : t('news.translate.button')}
    </Button>
  );
}
