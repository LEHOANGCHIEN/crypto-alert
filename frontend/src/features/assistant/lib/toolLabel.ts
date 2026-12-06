import type { TFunction } from 'i18next';
import type { AssistantToolCall } from '../../../shared/api/types';

const KNOWN = ['get_market_snapshot', 'get_technicals', 'get_price_history', 'get_derivatives', 'get_market_overview', 'search_news', 'screen_coins', 'draft_alert', 'decline'] as const;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/**
 * The translated chip of one tool call, built from its name and validated arguments (decision §4), e.g.
 * "Lấy dữ liệu thị trường BTCUSDT". Never text written by the model.
 */
export function toolLabel(t: TFunction, call: Pick<AssistantToolCall, 'name' | 'args'>): string {
  const a = call.args;
  if (!(KNOWN as readonly string[]).includes(call.name)) return t('assistant.tool.unknown');
  if (call.name === 'decline') return t(`assistant.tool.decline.${str(a.reason) || 'off_topic'}`, { defaultValue: t('assistant.tool.decline.off_topic') });
  const symbols = Array.isArray(a.symbols) ? a.symbols.filter((s): s is string => typeof s === 'string').join(', ') : '';
  return t(`assistant.tool.${call.name}`, { symbols, symbol: str(a.symbol), interval: str(a.interval) }).replace(/\s+/g, ' ').trim();
}

/** Why a tool failed, for the ✕ chip's title (our codes, translated; unknown codes get the generic text). */
export const toolErrorText = (t: TFunction, code: string | null): string =>
  t(`assistant.toolError.${code ?? 'UNKNOWN'}`, { defaultValue: t(`errors.${code ?? 'UNKNOWN'}`, { defaultValue: t('assistant.toolError.UNKNOWN') }) });
