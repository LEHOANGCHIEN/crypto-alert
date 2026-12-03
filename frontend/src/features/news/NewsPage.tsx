import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { KEEP_SCROLL } from '../../shared/nav/keepScroll';
import { Breadcrumb } from '../../shared/ui/Breadcrumb';
import { parseFilters, toParams, type NewsFilters } from './lib/filters';
import { NewsFilterBar } from './NewsFilterBar';
import { NewsList } from './NewsList';
import { NewsSearchForm } from './NewsSearchForm';

/** `/news` (AC-NEWS-01, AC-NEWS-02): text list with search and filters; the state lives in the URL. */
export function NewsPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => parseFilters(params), [params]);
  const go = (next: NewsFilters) => setParams(toParams(next), { state: KEEP_SCROLL });
  return (
    <div data-testid="page-news" className="mx-auto flex w-full max-w-site flex-col gap-5 px-0 sm:px-4 lg:px-8">
      <div>
        <Breadcrumb items={[{ label: t('news.title') }]} />
        <p className="text-body text-text-muted">{t('news.subtitle')}</p>
        <h1 data-testid="news-title" className="text-page-title font-extrabold text-text">
          {t('news.title')}
        </h1>
      </div>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <NewsFilterBar filters={filters} onChange={go} />
        <NewsSearchForm value={filters.q} onSearch={(q) => go({ ...filters, q })} />
      </div>
      <NewsList filters={filters} onClear={() => go({})} />
    </div>
  );
}
