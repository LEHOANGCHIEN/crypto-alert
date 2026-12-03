type Props = { html: string };

/**
 * The full text of an article (AC-NEWS-06). The only place of the app that inserts HTML: our server already reduced it to a fixed
 * list of tags without styles, scripts or event handlers (decision 7d §13.2). Never pass anything but `contentHtml` here.
 */
export function ArticleBody({ html }: Props) {
  return <div data-testid="news-article-body" lang="en" className="article-body" dangerouslySetInnerHTML={{ __html: html }} />;
}
