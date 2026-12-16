import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { usePreferenceActions } from '../../app/usePreferenceActions';
import type { DefaultInterval, FontSize, Locale, NumberFormat, Theme } from '../../shared/api/types';
import { useAuth } from '../../shared/auth/auth.store';
import { useFormat } from '../../shared/format/useFormat';
import { DEFAULT_INTERVALS, effectiveNumberFormat, FONT_SIZES, THEMES } from '../../shared/settings/settings';
import { useSettings } from '../../shared/settings/settings.store';
import { timezoneOptions } from '../../shared/settings/timezones';
import { useTheme } from '../../shared/theme/ThemeProvider';
import { Breadcrumb } from '../../shared/ui/Breadcrumb';
import { Card } from '../../shared/ui/Card';
import { SegmentedControl } from '../../shared/ui/SegmentedControl';
import { Switch } from '../../shared/ui/Switch';
import { ProfileSettings } from './ProfileSettings';

const selectClass = 'h-9 w-full max-w-72 rounded-input border border-border bg-surface-2 px-3 text-body text-text';

/** One setting: label and one-line description on the left, the control on the right (stacked on narrow screens). */
function Row({ title, hint, children, id }: { title: string; hint: string; children: ReactNode; id: string }) {
  return (
    <div className="flex flex-col gap-3 border-b border-border py-4 last:border-b-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="flex min-w-0 flex-col gap-1">
        <span id={id} className="text-body font-medium text-text">{title}</span>
        <span className="text-meta text-text-muted">{hint}</span>
      </div>
      <div className="flex shrink-0 sm:justify-end">{children}</div>
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} data-testid={`settings-section-${id}`}>
      <Card className="p-5">
        <h2 className="text-card-title font-semibold text-text">{title}</h2>
        <div className="mt-1">{children}</div>
      </Card>
    </section>
  );
}

/**
 * `/settings` (public, F20): every control applies and saves immediately — guests to the browser, users to the account (AC-SET-01…05).
 * Logged-in users also edit their public profile here, with a save button (AC-COMM-01).
 */
export function SettingsPage() {
  const { t, i18n } = useTranslation();
  const fmt = useFormat();
  const { preference } = useTheme();
  const { change } = usePreferenceActions();
  const { fontSize, reduceMotion, numberFormat, defaultInterval, timezone } = useSettings();
  const user = useAuth((s) => s.user);
  const locale: Locale = i18n.language === 'en' ? 'en' : 'vi';
  const effectiveFormat = effectiveNumberFormat(numberFormat, locale);

  const navItems = [
    { id: 'display', label: t('settings.nav.display') },
    { id: 'region', label: t('settings.nav.region') },
    { id: 'chart', label: t('settings.nav.chart') },
    ...(user ? [{ id: 'profile', label: t('settings.nav.profile') }] : []),
  ];

  return (
    <div data-testid="page-settings" className="mx-auto flex w-full max-w-site flex-col px-0 sm:px-4 lg:px-8">
      <Breadcrumb items={[{ label: t('settings.breadcrumbAccount'), to: '/account' }, { label: t('settings.title') }]} />
      <h1 className="mb-6 text-page-title font-extrabold text-text">{t('settings.title')}</h1>
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <nav aria-label={t('settings.navLabel')} data-testid="settings-nav" className="flex flex-wrap gap-1 lg:sticky lg:top-4 lg:w-56 lg:shrink-0 lg:flex-col">
          {navItems.map((n) => (
            <Link key={n.id} to={`/settings#${n.id}`} data-testid={`settings-nav-${n.id}`} className="rounded-input px-3 py-2 text-body text-text-muted hover:bg-surface-2 hover:text-text">
              {n.label}
            </Link>
          ))}
          <Link to="/account" data-testid="settings-nav-account" className="rounded-input px-3 py-2 text-body text-text-muted hover:bg-surface-2 hover:text-text">
            {t('settings.nav.account')} ↗
          </Link>
        </nav>

        <div className="flex min-w-0 flex-1 flex-col gap-6">
          <Section id="display" title={t('settings.nav.display')}>
            <Row id="lbl-font" title={t('settings.fontSize.title')} hint={t('settings.fontSize.hint')}>
              <SegmentedControl<FontSize>
                testId="settings-font"
                label={t('settings.fontSize.title')}
                value={fontSize}
                onChange={(v) => change({ fontSize: v })}
                options={FONT_SIZES.map((v) => ({ value: v, label: t(`settings.fontSize.${v}`), testId: `settings-font-${v}` }))}
              />
            </Row>
            <div data-testid="settings-preview" className="mb-2 rounded-input border border-border bg-surface-2 p-4">
              <span className="text-meta text-text-faint">{t('settings.preview.label')}</span>
              <div className="mt-1 font-mono text-card-price font-semibold text-text">{fmt.autoPrice(67890.12)}</div>
              <div className="text-meta text-text-muted">{t('settings.preview.meta')}</div>
            </div>
            <Row id="lbl-theme" title={t('settings.theme.title')} hint={t('settings.theme.hint')}>
              <SegmentedControl<Theme>
                testId="settings-theme"
                label={t('settings.theme.title')}
                value={preference}
                onChange={(v) => change({ theme: v })}
                options={THEMES.map((v) => ({ value: v, label: t(`settings.theme.${v}`), testId: `settings-theme-${v}` }))}
              />
            </Row>
            <Row id="lbl-motion" title={t('settings.reduceMotion.title')} hint={t('settings.reduceMotion.hint')}>
              <Switch testId="settings-reduce-motion" label={t('settings.reduceMotion.title')} checked={reduceMotion} onChange={(v) => change({ reduceMotion: v })} />
            </Row>
          </Section>

          <Section id="region" title={t('settings.nav.region')}>
            <Row id="lbl-language" title={t('settings.language.title')} hint={t('settings.language.hint')}>
              <select data-testid="settings-language" aria-labelledby="lbl-language" className={selectClass} value={locale} onChange={(e) => change({ locale: e.target.value as Locale })}>
                <option value="vi" data-testid="settings-language-vi">{t('language.name.vi')}</option>
                <option value="en">{t('language.name.en')}</option>
              </select>
            </Row>
            <Row id="lbl-timezone" title={t('settings.timezone.title')} hint={t('settings.timezone.hint')}>
              <select data-testid="settings-timezone" aria-labelledby="lbl-timezone" className={selectClass} value={timezone} onChange={(e) => change({ timezone: e.target.value })}>
                {timezoneOptions(timezone).map((tz) => (
                  <option key={tz} value={tz}>{tz}</option>
                ))}
              </select>
            </Row>
            <Row id="lbl-number" title={t('settings.numberFormat.title')} hint={numberFormat === null ? t('settings.numberFormat.hintAuto') : t('settings.numberFormat.hint')}>
              <SegmentedControl<NumberFormat>
                testId="settings-number"
                label={t('settings.numberFormat.title')}
                value={effectiveFormat}
                onChange={(v) => change({ numberFormat: v })}
                options={[
                  { value: 'comma_decimal', label: '1.234,56', testId: 'settings-number-comma_decimal' },
                  { value: 'dot_decimal', label: '1,234.56', testId: 'settings-number-dot_decimal' },
                ]}
              />
            </Row>
          </Section>

          <Section id="chart" title={t('settings.nav.chart')}>
            <Row id="lbl-timeframe" title={t('settings.timeframe.title')} hint={t('settings.timeframe.hint')}>
              <SegmentedControl<DefaultInterval>
                testId="settings-timeframe"
                label={t('settings.timeframe.title')}
                value={defaultInterval}
                onChange={(v) => change({ defaultInterval: v })}
                options={DEFAULT_INTERVALS.map((v) => ({ value: v, label: v === '1d' ? '1D' : v, testId: `settings-timeframe-${v}` }))}
              />
            </Row>
          </Section>

          <p data-testid="settings-saved-note" className="text-meta text-text-faint">{t('settings.savedNote')}</p>

          {user && (
            <Section id="profile" title={t('settings.nav.profile')}>
              <ProfileSettings key={user.id} user={user} />
            </Section>
          )}
        </div>
      </div>
    </div>
  );
}
