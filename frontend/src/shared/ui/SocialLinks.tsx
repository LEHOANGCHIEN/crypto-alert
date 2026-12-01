import { useTranslation } from 'react-i18next';
import linkedinSvg from 'bootstrap-icons/icons/linkedin.svg?raw';
import { siFacebook, siGithub, siInstagram, siReddit, siThreads, siX } from 'simple-icons';
import { SOCIAL_LINKS, type SocialId, type SocialLink } from '../config/social';

// Brand icons come from the CC0 `simple-icons` package; LinkedIn (removed from simple-icons in v14) comes from the
// MIT `bootstrap-icons` package. Never hand-draw a brand logo.
type Icon = { path: string; viewBox: string };
const fromSvg = (svg: string): Icon => ({ path: /<path[^>]*\sd="([^"]+)"/.exec(svg)![1], viewBox: /viewBox="([^"]+)"/.exec(svg)![1] });
const simple = (path: string): Icon => ({ path, viewBox: '0 0 24 24' });
const ICONS: Record<SocialId, Icon> = {
  facebook: simple(siFacebook.path),
  github: simple(siGithub.path),
  linkedin: fromSvg(linkedinSvg),
  instagram: simple(siInstagram.path),
  x: simple(siX.path),
  reddit: simple(siReddit.path),
  threads: simple(siThreads.path),
};

function SocialIcon({ id }: { id: SocialId }) {
  const icon = ICONS[id];
  return (
    <svg aria-hidden="true" data-icon={id} viewBox={icon.viewBox} className="h-5 w-5 shrink-0" fill="currentColor">
      <path d={icon.path} />
    </svg>
  );
}

const LINK_CLASS =
  'inline-flex min-h-11 min-w-11 items-center lg:min-h-8 lg:min-w-8 justify-center gap-2 rounded-button text-text-muted hover:text-text focus-visible:text-text';

function useAriaLabel() {
  const { t } = useTranslation();
  return (link: SocialLink) => t('social.ariaLabel', { label: link.label });
}

/** Row of icon-only links (footer brand column). Test ids: `footer-social`, `footer-social-<id>`. */
export function FooterSocial() {
  const aria = useAriaLabel();
  return (
    <div data-testid="footer-social" className="mt-1 flex flex-wrap gap-1">
      {SOCIAL_LINKS.map((l) => (
        <a key={l.id} href={l.url} target="_blank" rel="noopener noreferrer" aria-label={aria(l)} title={l.label} data-testid={`footer-social-${l.id}`} className={LINK_CLASS}>
          <SocialIcon id={l.id} />
        </a>
      ))}
    </div>
  );
}

/** Same list with icon + label (`/contact`). Test ids: `contact-social`, `contact-social-<id>`. */
export function ContactSocial() {
  const aria = useAriaLabel();
  return (
    <ul data-testid="contact-social" className="flex flex-col gap-2">
      {SOCIAL_LINKS.map((l) => (
        <li key={l.id}>
          <a href={l.url} target="_blank" rel="noopener noreferrer" aria-label={aria(l)} data-testid={`contact-social-${l.id}`} className={`${LINK_CLASS} justify-start`}>
            <SocialIcon id={l.id} />
            <span>{l.label}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
