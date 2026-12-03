import type { SymbolProfile } from '../../../shared/api/types';

/**
 * The text to show and the label it needs in a Vietnamese UI: `original` = the English original ("Original description in
 * English"), `ai` = our stored AI translation ("Automatic translation"); neither = CoinGecko's own text, no label.
 */
export type PickedDescription = { text: string; original: boolean; ai?: true };

type Input = Pick<SymbolProfile, 'description' | 'descriptionVi'> & Partial<Pick<SymbolProfile, 'descriptionViSource'>>;

/**
 * Phase 7c2 (O1), 7d: Vietnamese UI → the Vietnamese description (CoinGecko's, else the AI translation of the current text),
 * otherwise the English text flagged `original`; English UI → always the English description. Nothing when there is no text at all.
 */
export function pickDescription(profile: Input | undefined, language: string): PickedDescription | null {
  if (!profile) return null;
  if (language.startsWith('vi') && profile.descriptionVi) {
    return { text: profile.descriptionVi, original: false, ...(profile.descriptionViSource === 'ai' ? { ai: true as const } : {}) };
  }
  if (!profile.description) return null;
  return { text: profile.description, original: language.startsWith('vi') };
}

/** i18n key of the label above, or null. */
export const descriptionLabelKey = (d: PickedDescription | null): 'symbol.project.autoTranslated' | 'symbol.project.originalEnglish' | null =>
  d?.ai ? 'symbol.project.autoTranslated' : d?.original ? 'symbol.project.originalEnglish' : null;
