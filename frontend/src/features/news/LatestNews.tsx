import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Card } from '../../shared/ui/Card';
import { SectionHeader } from '../../shared/ui/SectionHeader';
import { NewsItemRow } from './NewsItemRow';
import { NewsSkeleton } from './NewsList';
import { useNewsList } from './queries';
import { useNow } from '../../shared/format/useNow';

type Props = { testId: string; title: string; limit: number; /** Only articles about this pair. */ coin?: string; /** Page with the whole list. */ to: string; className?: string };

/** Newest articles on another page (home, symbol overview; AC-NEWS-05). Without articles the section is hidden. */
export function LatestNews({ testId, title, limit, coin, to, className = '' }: Props) {
  const { t } = useTranslation();
  const now = useNow();
  const list = useNewsList(coin ? { coin } : {}, limit);
  const items = list.data?.pages[0]?.items ?? [];
  if (!list.isPending && items.length === 0) return null;
  return (
    <section data-testid={testId} className={className}>
      <SectionHeader title={title} to={to}>
        <Link to={to} data-testid={`${testId}-all`} className="ml-auto text-body font-medium text-accent hover:underline">
          {t('news.viewAll')}
        </Link>
      </SectionHeader>
      {list.isPending ? (
        <NewsSkeleton rows={limit} />
      ) : (
        <Card className="divide-y divide-border">
          {items.map((item) => (
            <NewsItemRow key={item.id} item={item} now={now} heading="h3" />
          ))}
        </Card>
      )}
    </section>
  );
}
