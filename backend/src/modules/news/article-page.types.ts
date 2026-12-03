export const ARTICLE_PAGE_PROVIDER = Symbol('ARTICLE_PAGE_PROVIDER');

/** `url` = the address after redirects. */
export type ArticlePage = { url: string; html: string };

/** The publishers' article pages (`NEWS_FULLTEXT` = on | mock | off), asked by the job `news-content` only. */
export interface ArticlePageProvider {
  readonly name: 'web' | 'mock' | 'off';
  /** One article page. `site` = the publisher's domain; nothing outside it is asked. Throws `SourceError(code)`. */
  fetchPage(url: string, site: string): Promise<ArticlePage>;
}

/** Errors that may be gone a few minutes later (a brand-new article can answer 404). Everything else is final: blocked, not HTML, too large, refused address. */
const TRANSIENT = /^(?:HTTP_(?:404|408|5\d\d)|TIMEOUT|NETWORK)$/;
export const isTransient = (code: string): boolean => TRANSIENT.test(code);

/** "https://www.coindesk.com/…" → "coindesk.com" */
export const siteOf = (feedUrl: string): string => new URL(feedUrl).hostname.replace(/^www\./, '');
