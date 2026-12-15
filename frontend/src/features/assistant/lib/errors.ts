import type { TFunction } from 'i18next';
import { ApiError } from '../../../shared/api/http';

/** An error of the assistant, translated: its own wording for the AI codes (the shared texts speak of translation), else the shared one. */
export function assistantErrorText(t: TFunction, err: unknown): string {
  const code = err instanceof ApiError ? err.code : 'UNKNOWN';
  return t(`assistant.errors.${code}`, { defaultValue: t(`errors.${code}`, { defaultValue: t('errors.UNKNOWN') }) });
}
