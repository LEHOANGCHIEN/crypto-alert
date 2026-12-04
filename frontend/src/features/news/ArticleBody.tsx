type Props = { html: string; lang: 'en' | 'vi' };

/**
 * The full text of an article (AC-NEWS-06) or its stored Vietnamese translation (AC-NEWS-07). The only place of the app that inserts
 * HTML: our server already reduced both to a fixed list of tags without styles, scripts or event handlers (decision 7d §13.2,
 * news-translate §3). Never pass anything but `contentHtml` or `contentHtmlVi` here.
 */
export function ArticleBody({ html, lang }: Props) {
  return <div data-testid="news-article-body" lang={lang} className="article-body" dangerouslySetInnerHTML={{ __html: html }} />;
}
