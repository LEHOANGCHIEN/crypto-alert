import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { request } from '../../shared/api/http';
import type { Mind } from '../../shared/api/types';
import { useAuth } from '../../shared/auth/auth.store';
import { Card } from '../../shared/ui/Card';
import { toast } from '../../shared/ui/toast';
import { CoinChip } from './CoinChip';
import { Composer } from './Composer';
import { LoginHint } from './LoginHint';
import { MIND_MAX } from './MindItem';
import { refreshCommunity } from './queries';

/** New mind (AC-COMM-07). `symbol` = the coin of the page or of the filter, used until another one is chosen. */
export function MindComposer({ symbol }: { symbol?: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const status = useAuth((s) => s.status);
  /** `undefined` = nothing chosen yet, `null` = the coin was removed. */
  const [chosen, setChosen] = useState<string | null | undefined>();
  const coin = chosen === undefined ? symbol : (chosen ?? undefined);
  const [missing, setMissing] = useState(false);

  if (status === 'loading') return null;
  if (status === 'guest') {
    return (
      <Card className="flex p-4 sm:p-5">
        <LoginHint testId="minds-login" text={t('community.minds.login')} />
      </Card>
    );
  }
  return (
    <Card testId="mind-composer" className="p-4 sm:p-5">
      <Composer
        name="mind"
        label={t('community.minds.field')}
        placeholder={t('community.minds.placeholder')}
        max={MIND_MAX}
        submitLabel={t('community.minds.submit')}
        onSubmit={async (body) => {
          setMissing(!coin);
          if (!coin) return false;
          await request<Mind>('POST', '/minds', { symbol: coin, body });
          toast.success(t('community.minds.published'));
          await refreshCommunity(client);
          return true;
        }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <CoinChip
            id="mind-coin"
            purpose="choice"
            value={coin}
            onChange={(next) => {
              setChosen(next ?? null);
              setMissing(false);
            }}
          />
          {missing && (
            <span role="alert" data-testid="error-mind-coin" className="text-meta text-danger">
              {t('community.minds.coinRequired')}
            </span>
          )}
        </div>
      </Composer>
    </Card>
  );
}
