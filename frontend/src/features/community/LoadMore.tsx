import { useTranslation } from 'react-i18next';
import { errorText } from '../../shared/i18n/errorText';
import { Button } from '../../shared/ui/Button';

type Pages = { hasNextPage: boolean; isFetchingNextPage: boolean; isFetchNextPageError: boolean; error: unknown; fetchNextPage: () => Promise<unknown> };

/** "Load more" under a list; the items already shown stay when the next page fails. */
export function LoadMore({ list }: { list: Pages }) {
  const { t } = useTranslation();
  return (
    <>
      {list.isFetchNextPageError && (
        <p role="alert" className="text-center text-body text-danger">
          {errorText(t, list.error)}
        </p>
      )}
      {list.hasNextPage && (
        <Button variant="secondary" data-testid="community-load-more" aria-busy={list.isFetchingNextPage} disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} className="self-center">
          {t('community.loadMore')}
        </Button>
      )}
    </>
  );
}
