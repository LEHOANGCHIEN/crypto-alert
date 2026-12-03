import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useFormat } from '../../shared/format/useFormat';
import type { SymbolProfile } from '../../shared/api/types';
import { Card } from '../../shared/ui/Card';
import { SourceUnavailable } from '../../shared/ui/SourceUnavailable';
import { descriptionLabelKey, pickDescription } from './lib/description';

export const DESCRIPTION_PREVIEW_CHARS = 600;

/** Link text: host without `www.` plus a short path (the full URL is the link target). */
function linkLabel(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/$/, '');
    return `${u.hostname.replace(/^www\./, '')}${path.length > 1 && path.length <= 24 ? path : ''}`;
  } catch {
    return url;
  }
}

/** First `max` characters, cut at a word boundary, with an ellipsis (the stored text is plain text; React escapes it). */
export function previewText(text: string, max = DESCRIPTION_PREVIEW_CHARS): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

type Props = { profile: SymbolProfile | undefined; category: string | null; failed: boolean };

/** "Project info" (AC-COIN-04): category, external links (new tab, noopener noreferrer), hashing algorithm, plain-text description. */
export function ProjectInfoCard({ profile, category, failed }: Props) {
  const { t, i18n } = useTranslation();
  const fmt = useFormat();
  const [expanded, setExpanded] = useState(false);
  const links: { key: string; label: string; url: string | null | undefined }[] = [
    { key: 'website', label: t('symbol.project.website'), url: profile?.homepageUrl },
    { key: 'source', label: t('symbol.project.sourceCode'), url: profile?.sourceCodeUrl },
    { key: 'explorer', label: t('symbol.project.explorer'), url: profile?.explorerUrl },
    { key: 'whitepaper', label: t('symbol.project.whitepaper'), url: profile?.whitepaperUrl },
  ];
  const picked = pickDescription(profile, i18n.language);
  const description = picked?.text ?? null;
  const descriptionLabel = descriptionLabelKey(picked);
  const rows = links.filter((l) => l.url);
  const empty = !category && !profile?.hashingAlgorithm && !profile?.genesisDate && !description && rows.length === 0;
  const categoryText = category ? t(`catalog.category.${category}`, { defaultValue: category }) : null;

  return (
    <Card testId="coin-project" className="flex flex-col gap-2 p-5">
      <h2 className="mb-1 text-section font-semibold">{t('symbol.project.title')}</h2>
      {failed ? (
        <SourceUnavailable />
      ) : empty ? (
        <p data-testid="coin-project-empty" className="text-body text-text-muted">
          {t('symbol.project.none')}
        </p>
      ) : (
        <>
          <dl>
            {categoryText && <Row id="category" label={t('symbol.project.category')} value={categoryText} />}
            {profile?.hashingAlgorithm && <Row id="hashing" label={t('symbol.project.hashing')} value={profile.hashingAlgorithm} />}
            {profile?.genesisDate && <Row id="genesis" label={t('symbol.project.genesis')} value={fmt.date(Date.parse(`${profile.genesisDate}T00:00:00Z`))} />}
            {rows.map((l) => (
              <div key={l.key} className="flex items-center justify-between gap-3 border-b border-border py-2.5 last:border-b-0">
                <dt className="text-body text-text-muted">{l.label}</dt>
                <dd className="min-w-0 text-right text-body">
                  <a href={l.url!} target="_blank" rel="noopener noreferrer" data-testid={`coin-link-${l.key}`} className="break-all text-accent hover:underline">
                    {linkLabel(l.url!)} ↗
                  </a>
                </dd>
              </div>
            ))}
          </dl>
          {descriptionLabel && (
            <p data-testid="profile-description-lang" className="text-meta text-text-faint">
              {t(descriptionLabel)}
            </p>
          )}
          {description && (
            <p data-testid="coin-description" data-expanded={String(expanded)} className="whitespace-pre-line text-body text-text-muted">
              {expanded ? description : previewText(description)}
              {description.length > DESCRIPTION_PREVIEW_CHARS && (
                <button type="button" data-testid="coin-description-toggle" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)} className="ml-1 text-accent hover:underline">
                  {expanded ? t('symbol.project.readLess') : t('symbol.project.readMore')}
                </button>
              )}
            </p>
          )}
        </>
      )}
      <p data-testid="coin-attribution" className="text-meta text-text-faint">
        {t('symbol.project.attribution')}
      </p>
    </Card>
  );
}

function Row({ id, label, value }: { id: string; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border py-2.5 last:border-b-0">
      <dt className="text-body text-text-muted">{label}</dt>
      <dd data-testid={`coin-project-${id}`} className="text-right text-body">
        {value}
      </dd>
    </div>
  );
}
