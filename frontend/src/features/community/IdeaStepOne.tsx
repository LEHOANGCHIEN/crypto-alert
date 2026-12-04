import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import type { Interval } from '../../shared/api/types';
import { useLastSymbol } from '../../shared/nav/lastSymbol';
import { useSettings } from '../../shared/settings/settings.store';
import { Card } from '../../shared/ui/Card';
import { INTERVALS } from '../chart/TimeframeBar';
import { CoinChip } from './CoinChip';

const SYMBOL = /^[A-Z0-9]{2,20}$/;

/**
 * `/ideas/new` without a captured chart = step 1 of 2 (decision hotfix-7e-publish-entry §2): coin + timeframe, then the chart opens
 * with the capture bar (`?publish=1`).
 */
export function IdeaStepOne() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const last = useLastSymbol((s) => s.symbol);
  const defaultInterval = useSettings((s) => s.defaultInterval);
  const asked = params.get('symbol')?.toUpperCase();
  const [coin, setCoin] = useState<string | undefined>(asked && SYMBOL.test(asked) ? asked : last);
  const [interval, setInterval] = useState<Interval>(INTERVALS.includes(defaultInterval as Interval) ? (defaultInterval as Interval) : '1h');

  return (
    <Card testId="idea-step1" className="flex flex-col gap-5 p-4 sm:p-6">
      <p data-testid="idea-step" className="text-meta font-semibold uppercase tracking-wide text-text-muted">
        {t('community.ideas.step', { n: 1 })}
      </p>
      <p data-testid="idea-step-intro" className="max-w-prose text-pretty text-body text-text">{t('community.ideas.stepIntro')}</p>
      <div className="flex flex-col gap-1">
        <span className="text-meta font-medium text-text-muted">{t('community.feed.coin')}</span>
        <div>
          <CoinChip id="idea-coin" purpose="choice" value={coin} onChange={setCoin} />
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <span id="idea-interval-label" className="text-meta font-medium text-text-muted">
          {t('community.ideas.interval')}
        </span>
        <div role="radiogroup" aria-labelledby="idea-interval-label" className="flex flex-wrap gap-2">
          {INTERVALS.map((i) => (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={interval === i}
              data-testid={`idea-tf-${i}`}
              onClick={() => setInterval(i)}
              className={`h-8 rounded-button border px-3 font-mono text-body font-medium ${interval === i ? 'border-text bg-text text-bg' : 'border-border text-text-muted hover:bg-surface-2'}`}
            >
              {i}
            </button>
          ))}
        </div>
      </div>
      {coin ? (
        <Link to={`/chart/${coin}?tf=${interval}&publish=1`} data-testid="idea-open-capture" className="inline-flex h-9 items-center self-start rounded-button bg-accent px-4 text-body font-medium text-bg hover:opacity-90">
          {t('community.ideas.openCapture')}
        </Link>
      ) : (
        <span aria-disabled="true" data-testid="idea-open-capture" className="inline-flex h-9 items-center self-start rounded-button bg-accent px-4 text-body font-medium text-bg opacity-60">
          {t('community.ideas.openCapture')}
        </span>
      )}
    </Card>
  );
}
