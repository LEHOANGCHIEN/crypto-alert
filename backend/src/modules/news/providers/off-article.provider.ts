import { SourceError } from '../../sources/source.types';
import type { ArticlePage, ArticlePageProvider } from '../article-page.types';

/** `NEWS_FULLTEXT=off`: nothing is fetched and no stored full text is served. */
export class OffArticleProvider implements ArticlePageProvider {
  readonly name = 'off' as const;
  fetchPage(): Promise<ArticlePage> {
    return Promise.reject(new SourceError('OFF'));
  }
}
