import type { SymbolProfile } from '../../../shared/api/types';

/** The text to show and whether it is the English original shown in a Vietnamese UI (needs the "Original description in English" label). */
export type PickedDescription = { text: string; original: boolean };

/**
 * Phase 7c2 (O1): Vietnamese UI → the Vietnamese description when CoinGecko has one, otherwise the English text flagged
 * `original`; English UI → always the English description. Nothing when there is no text at all.
 */
export function pickDescription(profile: Pick<SymbolProfile, 'description' | 'descriptionVi'> | undefined, language: string): PickedDescription | null {
  if (!profile) return null;
  if (language.startsWith('vi') && profile.descriptionVi) return { text: profile.descriptionVi, original: false };
  if (!profile.description) return null;
  return { text: profile.description, original: language.startsWith('vi') };
}
