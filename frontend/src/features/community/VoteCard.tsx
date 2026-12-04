import { useTranslation } from 'react-i18next';
import type { VoteSide } from '../../shared/api/types';
import { useAuth } from '../../shared/auth/auth.store';
import { useFormat } from '../../shared/format/useFormat';
import { Card } from '../../shared/ui/Card';
import { LoginHint } from './LoginHint';
import { useVotes } from './queries';

/** Bullish and Bearish are price directions, so they use the up/down colours. */
const STYLE: Record<VoteSide, { on: string; off: string }> = {
  bull: { on: 'border-up bg-up-soft text-up', off: 'text-up' },
  bear: { on: 'border-down bg-down-soft text-down', off: 'text-down' },
};

/** "Community sentiment" of a coin: one vote per person and UTC day; a click on the own vote takes it back (AC-COMM-08). */
export function VoteCard({ symbol, coin }: { symbol: string; coin: string }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const status = useAuth((s) => s.status);
  const { votes, vote } = useVotes(symbol);
  const data = votes.data;
  if (votes.isError && !data) return null; // a side card: the page works without it
  const total = data ? data.bull + data.bear : 0;
  const share = total > 0 ? Math.round((data!.bull / total) * 100) : 0;
  return (
    <Card testId="vote-card" className="flex flex-col gap-3 p-4">
      <h2 className="text-section font-semibold">{t('community.votes.title')}</h2>
      {status === 'authenticated' && (
        <>
          <p className="text-body text-text-muted">{t('community.votes.question', { coin })}</p>
          <div className="grid grid-cols-2 gap-2">
            {(['bull', 'bear'] as const).map((side) => {
              const on = data?.myVote === side;
              return (
                <button
                  key={side}
                  type="button"
                  data-testid={`vote-${side}`}
                  aria-pressed={on}
                  disabled={!data || vote.isPending}
                  onClick={() => vote.mutate(on ? null : side)}
                  className={`h-9 rounded-button border text-body font-semibold ${on ? STYLE[side].on : `border-border bg-surface-2 hover:bg-surface-3 ${STYLE[side].off}`}`}
                >
                  {t(`community.votes.${side}`)}
                </button>
              );
            })}
          </div>
        </>
      )}
      {!data ? (
        <div aria-busy="true" className="h-8 skeleton rounded-input bg-surface-2" />
      ) : total === 0 ? (
        <p data-testid="vote-empty" className="text-body text-text-muted">
          {t('community.votes.empty')}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <div role="img" aria-label={t('community.votes.split', { bull: data.bull, bear: data.bear })} data-testid="vote-bar" data-bull={share} className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full">
            {data.bull > 0 && <div className="bg-up" style={{ width: `${share}%` }} />}
            {data.bear > 0 && <div className="flex-1 bg-down" />}
          </div>
          <div className="flex justify-between text-meta text-text-muted">
            <span>
              {t('community.votes.bull')} <span data-testid="vote-bull-share">{fmt.decimal(share, 0)}%</span> (<span data-testid="vote-bull-count">{fmt.decimal(data.bull, 0)}</span>)
            </span>
            <span>
              {t('community.votes.bear')} <span data-testid="vote-bear-share">{fmt.decimal(100 - share, 0)}%</span> (<span data-testid="vote-bear-count">{fmt.decimal(data.bear, 0)}</span>)
            </span>
          </div>
        </div>
      )}
      {status === 'guest' && <LoginHint testId="vote-login" text={t('community.votes.login')} />}
    </Card>
  );
}
