import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SourceError } from '../../../sources/source.types';
import type { ArticlePage, ArticlePageProvider } from '../../article-page.types';

/** Pages from the repo, no network: `…/mock/pages/<name>` → `fixtures/pages/<name>.html`; any other address answers like a site that blocks bots. */
export class MockArticleProvider implements ArticlePageProvider {
  readonly name = 'mock' as const;
  private asked: string[] = [];

  async fetchPage(url: string): Promise<ArticlePage> {
    this.asked.push(url);
    const name = /\/mock\/pages\/([a-z0-9-]+)$/.exec(new URL(url).pathname)?.[1];
    const file = name === undefined ? null : join(__dirname, 'fixtures', 'pages', `${name}.html`);
    if (file === null || !existsSync(file)) throw new SourceError('HTTP_403');
    return { url, html: readFileSync(file, 'utf8') };
  }

  /** `GET /test/news/content-calls` */
  calls(): string[] {
    return [...this.asked];
  }

  reset(): void {
    this.asked = [];
  }
}
