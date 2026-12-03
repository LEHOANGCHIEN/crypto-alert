import type { NewsItem } from '../../../shared/api/types';

/** Headline and summary in the UI language: the AI text when there is one, else the publisher's own words. */
export function newsText(item: NewsItem & { sourceSummary?: string }, locale: 'vi' | 'en') {
  const translated = locale === 'vi' ? item.titleVi : null;
  const ai = locale === 'vi' ? item.summaryVi : item.summaryEn;
  return {
    headline: translated ?? item.title,
    /** Set only when the headline is a translation. */
    originalTitle: translated === null ? null : item.title,
    summary: ai ?? (item.sourceSummary || null),
    isAi: ai !== null,
  };
}
