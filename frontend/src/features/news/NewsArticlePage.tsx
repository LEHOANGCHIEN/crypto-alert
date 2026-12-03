import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { NotFoundPage } from '../../app/pages/NotFoundPage';
import { ApiError } from '../../shared/api/http';
import type { NewsArticle } from '../../shared/api/types';
import { useFormat } from '../../shared/format/useFormat';
import { errorText } from '../../shared/i18n/errorText';
import { Breadcrumb } from '../../shared/ui/Breadcrumb';
import { Button } from '../../shared/ui/Button';
import { Card } from '../../shared/ui/Card';
import { CoinChips } from './CoinChips';
import { newsText } from './lib/text';
import { NewsItemRow } from './NewsItemRow';
import { useNewsArticle } from './queries';
import { SentimentBadge } from './SentimentBadge';
import { useNow } from './useNow';

const MAX_ID = 2_147_483_647;

/** `/news/:id` (AC-NEWS-03). An id that cannot exist, or no longer exists, shows the 404 page. */
export function NewsArticlePage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const articleId = /^[1-9]\d{0,9}$/.test(id) && Number(id) <= MAX_ID ? Number(id) : null;
  const article = useNewsArticle(articleId);

  if (articleId === null || (article.error instanceof ApiError && article.error.code === 'NEWS_NOT_FOUND')) return <NotFoundPage />;
  return (
    <div data-testid="page-news-article" className="mx-auto w-full max-w-4xl px-0 sm:px-4">
      {article.data ? (
        <Article article={article.data} />
      ) : article.isError ? (
        <Card testId="news-article-error" className="flex flex-col items-center gap-3 px-4 py-12 text-center">
          <p role="status" className="text-section text-text-muted">
            {errorText(t, article.error)}
          </p>
          <Button variant="secondary" onClick={() => void article.refetch()}>
            {t('news.retry')}
          </Button>
        </Card>
      ) : (
        <div data-testid="news-article-loading" aria-busy="true" className="flex flex-col gap-4">
          <div className="h-5 w-48 skeleton rounded-input bg-surface-2" />
          <div className="h-10 w-full skeleton rounded-input bg-surface-2" />
          <div className="h-32 w-full skeleton rounded-input bg-surface-2" />
        </div>
      )}
    </div>
  );
}

function Article({ article }: { article: NewsArticle }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const now = useNow();
  const at = Date.parse(article.publishedAt);
  const text = newsText(article, fmt.locale);
  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <Breadcrumb items={[{ label: t('news.title'), to: '/news' }, { label: article.sourceName }]} />
        <h1 data-testid="news-headline" lang={text.originalTitle === null ? 'en' : 'vi'} className="break-words text-site-section font-extrabold text-text sm:text-page-title">
          {text.headline}
        </h1>
        {text.originalTitle !== null && (
          <p data-testid="news-original-title" lang="en" className="break-words text-section text-text-muted">
            {text.originalTitle}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3 text-body text-text-muted">
          <p>
            <span data-testid="news-source" className="font-semibold text-text">
              {article.sourceName}
            </span>
            <span aria-hidden="true"> · </span>
            <time data-testid="news-time" dateTime={article.publishedAt}>
              {fmt.dateTime(at)} ({fmt.gmtOffset(at)})
            </time>
          </p>
          {article.sentiment && <SentimentBadge value={article.sentiment} />}
        </div>
      </header>

      {article.sourceSummary !== '' && (
        <Section title={t('news.sourceSummary')}>
          <p data-testid="news-source-summary" lang="en" className="break-words text-section leading-relaxed text-text">
            {article.sourceSummary}
          </p>
        </Section>
      )}
      {text.isAi && (
        <Card className="p-5">
          <Section title={t('news.aiSummary')}>
            <p data-testid="news-ai-summary" className="break-words text-section leading-relaxed text-text">
              {text.summary}
            </p>
            <p data-testid="news-ai-note" className="text-meta text-text-muted">
              {t('news.aiNote')}
            </p>
          </Section>
        </Card>
      )}
      <CoinChips coins={article.coins} />
      <div className="flex flex-col items-start gap-3">
        <a
          href={article.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          data-testid="news-read-original"
          className="inline-flex h-button-lg items-center rounded-button bg-accent px-5 text-section font-medium text-bg"
        >
          {t('news.readOriginal')} ↗
        </a>
        <p className="text-meta text-text-muted">{t('news.copyright', { source: article.sourceName })}</p>
      </div>

      {article.related.length > 0 && (
        <section data-testid="news-related" aria-labelledby="news-related-title" className="mt-4">
          <h2 id="news-related-title" className="mb-4 text-price font-bold text-text">
            {t('news.related')}
          </h2>
          <Card className="divide-y divide-border">
            {article.related.map((item) => (
              <NewsItemRow key={item.id} item={item} now={now} compact heading="h3" />
            ))}
          </Card>
        </section>
      )}
    </article>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-body font-semibold text-text-muted">{title}</h2>
      {children}
    </section>
  );
}
