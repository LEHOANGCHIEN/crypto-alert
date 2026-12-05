import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import type { AssistantMessage } from '../../shared/api/types';
import { useFormat } from '../../shared/format/useFormat';

/** "Nguồn: [1] CoinDesk · số liệu lúc 00:11. Không phải lời khuyên đầu tư." under every answer. */
export function MetaLine({ message }: { message: Pick<AssistantMessage, 'citations' | 'dataAt'> }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const sources = message.citations.filter((c) => c.news !== null);
  const parts: string[] = [];
  if (message.dataAt) parts.push(t(sources.length > 0 ? 'assistant.meta.dataAt' : 'assistant.meta.dataAtStart', { time: fmt.clock(Date.parse(message.dataAt)) }));
  return (
    <p data-testid="assistant-meta" className="text-meta text-text-faint">
      {sources.length > 0 && (
        <>
          {t('assistant.meta.sources')}{' '}
          {sources.map((c, i) => (
            <Fragment key={c.n}>
              {i > 0 && ' · '}
              <span data-testid="assistant-source">{`[${c.n}] ${c.news!.sourceName}`}</span>
            </Fragment>
          ))}
          {parts.length > 0 && ' · '}
        </>
      )}
      {parts.join(' · ')}
      {(sources.length > 0 || parts.length > 0) && '. '}
      {t('assistant.meta.disclaimer')}
    </p>
  );
}
