import { useTranslation } from 'react-i18next';
import { Button } from '../shared/ui/Button';

/** Shown in place of a page that threw while rendering (or whose code could not be loaded after a deploy). */
export function RouteError() {
  const { t } = useTranslation();
  return (
    <div role="alert" data-testid="route-error" className="mx-auto flex max-w-xl flex-col items-center gap-4 px-4 py-16 text-center">
      <h1 className="text-section font-bold text-text">{t('routeError.title')}</h1>
      <p className="text-body text-text-muted">{t('routeError.hint')}</p>
      <Button data-testid="route-error-reload" onClick={() => window.location.reload()}>
        {t('routeError.reload')}
      </Button>
    </div>
  );
}
