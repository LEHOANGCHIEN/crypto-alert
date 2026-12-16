import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { KEEP_SCROLL } from '../../shared/nav/keepScroll';
import { Pill } from '../../shared/ui/Pill';
import { IdeaGrid } from './IdeaGrid';
import { MindComposer } from './MindComposer';
import { MindList } from './MindList';
import { Message } from '../../shared/ui/PageState';
import { PublishIdeaLink } from './PublishIdeaLink';

/** Tab "Community" of a pair: its ideas and its minds (`?view=minds`). */
export function SymbolCommunity({ symbol }: { symbol: string }) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'minds' ? 'minds' : 'ideas';
  return (
    <div data-testid="symbol-community" className="flex min-w-0 flex-col gap-5">
      <div role="tablist" aria-label={t('community.symbol.tabsLabel')} className="flex gap-2">
        {(['ideas', 'minds'] as const).map((v) => (
          <Pill key={v} active={view === v} testId={`symbol-community-${v}`} onClick={() => setParams(v === 'minds' ? { view: v } : {}, { state: KEEP_SCROLL })}>
            {t(`community.${v}.title`)}
          </Pill>
        ))}
      </div>
      {view === 'ideas' ? (
        <>
          <PublishIdeaLink symbol={symbol} className="self-start" />
          <IdeaGrid
            query={{ symbol }}
            empty={
              <Message testId="ideas-empty" text={t('community.ideas.empty')}>
                <PublishIdeaLink symbol={symbol} testId="ideas-empty-publish" />
              </Message>
            }
          />
        </>
      ) : (
        <>
          <MindComposer key={symbol} symbol={symbol} />
          <MindList query={{ symbol }} empty={<Message testId="minds-empty" text={t('community.minds.empty')} />} />
        </>
      )}
    </div>
  );
}
