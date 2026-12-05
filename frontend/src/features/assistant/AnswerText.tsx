import { Fragment, useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { AssistantMessage } from '../../shared/api/types';
import { parseAnswer, type Inline } from './lib/answer';

type Citations = AssistantMessage['citations'];

/** An assistant answer: our parser's blocks rendered as React elements and text nodes only (never HTML from the model). */
export function AnswerText({ text, citations }: { text: string; citations: Citations }) {
  const { i18n } = useTranslation();
  const blocks = useMemo(() => parseAnswer(text), [text]);
  const news = new Map(citations.map((c) => [c.n, c.news]));
  const inline = (parts: Inline[]): ReactNode[] =>
    parts.map((p, i) => {
      if (p.type === 'text') return <Fragment key={i}>{p.text}</Fragment>;
      if (p.type === 'bold')
        return (
          <strong key={i} className={`font-semibold text-text ${p.numeric ? 'font-mono' : ''}`}>
            {p.text}
          </strong>
        );
      const item = news.get(p.n);
      if (!item) return <Fragment key={i}>{`[${p.n}]`}</Fragment>;
      const title = i18n.language === 'vi' ? (item.titleVi ?? item.title) : item.title;
      return (
        <Link key={i} to={`/news/${item.id}`} title={title} data-testid="assistant-cite" data-news-id={item.id} className="text-accent hover:underline">
          [{p.n}]
        </Link>
      );
    });
  return (
    <div data-testid="assistant-answer" className="flex flex-col gap-2 text-body leading-relaxed text-text">
      {blocks.map((b, i) => {
        if (b.type === 'p')
          return (
            <p key={i}>
              {b.lines.map((l, j) => (
                <Fragment key={j}>
                  {j > 0 && <br />}
                  {inline(l)}
                </Fragment>
              ))}
            </p>
          );
        const items = b.items.map((it, j) => <li key={j}>{inline(it)}</li>);
        return b.type === 'ul' ? (
          <ul key={i} className="flex list-disc flex-col gap-1 pl-5">
            {items}
          </ul>
        ) : (
          <ol key={i} start={b.start} className="flex list-decimal flex-col gap-1 pl-5">
            {items}
          </ol>
        );
      })}
    </div>
  );
}
