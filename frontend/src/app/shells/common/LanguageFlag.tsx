import { useId } from 'react';
import type { Locale } from '../../../shared/i18n';

/**
 * Flag of a UI language for the `lang-toggle` (owner, hotfix-idea-length): Vietnam for `vi`, United Kingdom for `en`. Inline SVG,
 * 1.5 × 1rem (24 × 16 px at the base size), 2 px radius and a 1 px border token so it stays visible on light and dark.
 */
export function LanguageFlag({ locale }: { locale: Locale }) {
  const clip = `flag-uk-${useId()}`;
  return (
    <span data-testid={`flag-${locale}`} aria-hidden="true" className="inline-flex h-4 w-6 shrink-0 overflow-hidden rounded-flag border border-border">
      {locale === 'vi' ? (
        <svg viewBox="0 0 30 20" preserveAspectRatio="none" className="h-full w-full">
          <rect width="30" height="20" className="fill-flag-vn-red" />
          <polygon points="15,4 16.76,9.57 22.6,9.53 17.85,12.93 19.7,18.47 15,15 10.3,18.47 12.15,12.93 7.4,9.53 13.24,9.57" className="fill-flag-vn-yellow" />
        </svg>
      ) : (
        <svg viewBox="0 0 60 30" preserveAspectRatio="none" className="h-full w-full">
          <clipPath id={clip}>
            <path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" />
          </clipPath>
          <rect width="60" height="30" className="fill-flag-uk-blue" />
          <path d="M0,0 L60,30 M60,0 L0,30" strokeWidth="6" className="stroke-flag-uk-white" />
          <path d="M0,0 L60,30 M60,0 L0,30" strokeWidth="4" clipPath={`url(#${clip})`} className="stroke-flag-uk-red" />
          <path d="M30,0 v30 M0,15 h60" strokeWidth="10" className="stroke-flag-uk-white" />
          <path d="M30,0 v30 M0,15 h60" strokeWidth="6" className="stroke-flag-uk-red" />
        </svg>
      )}
    </span>
  );
}
