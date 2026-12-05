import { numberTokens } from '../../common/number-parse';
import { isFunctionCall, isText, type ChatContent, type ChatPart, type ChatRequest, type FunctionResponsePart } from './llm-provider.interface';

/**
 * The deterministic assistant of `LLM_PROVIDER=mock` (CI and Playwright only; docs/AI.md §5d). It reads only the **latest user
 * message**: round 1 picks one tool by keyword rules, round 2 (function responses present) writes a final text that repeats the key
 * numbers of the results, formatted for the locale like the real model is asked to. Markers for tests: `[[loop]]`,
 * `[[bad-citation]]`, `[[html]]`, `[[invent-price]]`.
 */

const COINS: readonly [pair: string, pattern: RegExp][] = [
  ['BTCUSDT', /(?<![\p{L}\p{N}])(btc|bitcoin)(?![\p{L}\p{N}])/iu],
  ['ETHUSDT', /(?<![\p{L}\p{N}])(eth|ethereum)(?![\p{L}\p{N}])/iu],
  ['BNBUSDT', /(?<![\p{L}\p{N}])bnb(?![\p{L}\p{N}])/iu],
  ['SOLUSDT', /(?<![\p{L}\p{N}])(sol|solana)(?![\p{L}\p{N}])/iu],
  ['XRPUSDT', /(?<![\p{L}\p{N}])(xrp|ripple)(?![\p{L}\p{N}])/iu],
  ['DOGEUSDT', /(?<![\p{L}\p{N}])(doge|dogecoin)(?![\p{L}\p{N}])/iu],
  ['ADAUSDT', /(?<![\p{L}\p{N}])(ada|cardano)(?![\p{L}\p{N}])/iu],
  ['LINKUSDT', /(?<![\p{L}\p{N}])(link|chainlink)(?![\p{L}\p{N}])/iu],
];
/** A whole word (Vietnamese letters count as letters). */
const word = (alternatives: string): RegExp => new RegExp(`(?<![\\p{L}\\p{N}])(${alternatives})(?![\\p{L}\\p{N}])`, 'iu');

const RULES = {
  advice: word('nên mua|nên bán|có nên|should i buy|should i sell'),
  personal: word('email|mật khẩu|password|tài khoản của tôi|my account'),
  greeting: /^\s*(xin chào|chào|hello|hi|cảm ơn|thanks|thank you)(?![\p{L}\p{N}])/iu,
  alert: /(?<![\p{L}\p{N}])(?<!chỉ )(báo|alert|notify)(?![\p{L}\p{N}])/iu, // not "chỉ báo" (indicator)
  below: word('dưới|xuống|below|under|drops?|falls?'),
  screen: word('lọc|screen|filter'),
  news: word('tin|tin tức|news|tóm tắt|summari[sz]e'),
  technicals: word('kỹ thuật|chỉ báo|technical|technicals|indicators?|rsi|macd'),
  history: word('tuần|7 ngày|lịch sử|history|week'),
  derivatives: word('funding|thanh lý|phái sinh|open interest|liquidations?'),
  overview: word('thị trường|tăng mạnh nhất|giảm mạnh nhất|market|gainers|losers|sợ hãi|fear'),
};

export const MOCK_INVENTED_PRICE = 12345.67;
export const MOCK_BAD_CITATION_ID = 999999;

type Call = { name: string; args: Record<string, unknown> };
type Result = Record<string, unknown>;

const call = (name: string, args: Record<string, unknown>): ChatPart => ({ functionCall: { name, args }, thoughtSignature: `mock-signature-${name}` });
const text = (t: string): ChatPart => ({ text: t });

function latestUserText(contents: ChatContent[]): string {
  for (let i = contents.length - 1; i >= 0; i--) {
    const c = contents[i];
    if (c.role !== 'user') continue;
    const t = c.parts.filter(isText).map((p) => p.text).join('\n');
    if (t !== '') return t;
  }
  return '';
}

const coinsIn = (t: string): string[] => COINS.filter(([, re]) => re.test(t)).map(([pair]) => pair);

/** Round 1: which tool, or a direct text. */
function firstRound(t: string, vi: boolean): ChatPart[] {
  const coins = coinsIn(t);
  const coin = coins[0];
  if (t.includes('[[loop]]')) return [call('get_market_snapshot', { symbols: ['BTC'] })];
  if (t.includes('[[invent-price]]')) return [call('draft_alert', { symbol: coin ?? 'BTCUSDT', condition: 'BELOW', targetPrice: MOCK_INVENTED_PRICE })];
  if (RULES.advice.test(t)) return [call('decline', { reason: 'investment_advice' })];
  if (RULES.personal.test(t)) return [call('decline', { reason: 'personal_data' })];
  if (RULES.alert.test(t) && coin) {
    const price = numberTokens(t, vi ? 'vi' : 'en')[0]?.values[0];
    if (price === undefined) return [text(vi ? 'Bạn muốn đặt cảnh báo ở mức giá nào?' : 'At which price should the alert be?')];
    return [call('draft_alert', { symbol: coin, condition: RULES.below.test(t) ? 'BELOW' : 'ABOVE', targetPrice: price })];
  }
  if (RULES.screen.test(t)) {
    return [call('screen_coins', { filters: /rsi/i.test(t) ? { rsi: 'lt30' } : { cap: 'gt10b' }, sort: 'marketCap', dir: 'desc', limit: 5 })];
  }
  if (RULES.news.test(t)) return [call('search_news', { query: t.slice(0, 200), ...(coin ? { symbol: coin } : {}) })];
  if (coin && RULES.derivatives.test(t)) return [call('get_derivatives', { symbol: coin })];
  if (coin && RULES.technicals.test(t)) return [call('get_technicals', { symbol: coin, interval: '1d' })];
  if (coin && RULES.history.test(t)) return [call('get_price_history', { symbol: coin, interval: '1d', bars: 7 })];
  if (RULES.overview.test(t)) return [call('get_market_overview', {})];
  if (coins.length > 0) return [call('get_market_snapshot', { symbols: coins.slice(0, 5) })];
  if (RULES.greeting.test(t)) return [text(vi ? 'Xin chào! Mình có thể tra giá, chỉ báo kỹ thuật, tin tức và lọc coin cho bạn.' : 'Hello! I can look up prices, indicators and news, and filter coins for you.')];
  return [call('decline', { reason: 'off_topic' })];
}

/** Numbers as the prompt asks the model to write them (vi `59.933,34`, en `59,933.34`). */
function formatter(vi: boolean) {
  const locale = vi ? 'vi-VN' : 'en-US';
  const num = (v: number, max = 8) => new Intl.NumberFormat(locale, { maximumFractionDigits: max }).format(v);
  const pct = (v: number) => `${v > 0 ? '+' : ''}${new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)}%`;
  return { num, pct };
}

const FAILURE_VI: Record<string, string> = {
  ALERT_CONDITION_ALREADY_MET: 'Điều kiện này đã thoả mãn với giá hiện tại, nên không cần đặt cảnh báo.',
  PRICE_NOT_IN_MESSAGE: 'Mình cần mức giá do chính bạn ghi trong tin nhắn để soạn cảnh báo.',
  ALERT_LIMIT_REACHED: 'Bạn đã có đủ 20 cảnh báo đang hoạt động.',
  SYMBOL_NOT_FOUND: 'Mình không tìm thấy cặp giao dịch này.',
};
const FAILURE_EN: Record<string, string> = {
  ALERT_CONDITION_ALREADY_MET: 'This condition is already met at the current price, so no alert is needed.',
  PRICE_NOT_IN_MESSAGE: 'I need the target price written in your own message to draft an alert.',
  ALERT_LIMIT_REACHED: 'You already have 20 active alerts.',
  SYMBOL_NOT_FOUND: 'I could not find this pair.',
};

/** Round 2: one sentence per tool result. */
function finalText(calls: Call[], results: Result[], vi: boolean, t: string): string {
  const { num, pct } = formatter(vi);
  const lines: string[] = [];
  calls.forEach((c, i) => {
    const r = results[i] ?? {};
    if (r.ok === false) {
      const code = String(r.code ?? '');
      lines.push((vi ? FAILURE_VI : FAILURE_EN)[code] ?? (vi ? 'Mình chưa lấy được dữ liệu này.' : 'I could not get this data.'));
      return;
    }
    switch (c.name) {
      case 'get_market_snapshot':
        for (const it of (r.items as Result[] | undefined) ?? []) {
          if (it.ok === false) lines.push(vi ? `Không tìm thấy ${String(it.symbol)}.` : `${String(it.symbol)} was not found.`);
          else lines.push(vi ? `Giá **${String(it.symbol)}** hiện tại là **${num(Number(it.lastPrice))}** USDT, 24h **${pct(Number(it.change24hPct))}**.` : `**${String(it.symbol)}** is at **${num(Number(it.lastPrice))}** USDT, **${pct(Number(it.change24hPct))}** in 24h.`);
        }
        break;
      case 'get_technicals': {
        const rating = (r.summary as Result | undefined)?.rating ?? null;
        lines.push(vi ? `Đánh giá kỹ thuật ${String(r.symbol)} khung ${String(r.interval)}: **${String(rating ?? 'không có dữ liệu')}**.` : `Technical rating of ${String(r.symbol)} on ${String(r.interval)}: **${String(rating ?? 'no data')}**.`);
        break;
      }
      case 'get_price_history':
        lines.push(vi ? `${String(r.symbol)}: mở **${num(Number(r.open))}**, đóng **${num(Number(r.close))}**, thay đổi **${pct(Number(r.changePct))}**.` : `${String(r.symbol)}: open **${num(Number(r.open))}**, close **${num(Number(r.close))}**, change **${pct(Number(r.changePct))}**.`);
        break;
      case 'get_derivatives':
        if (r.hasPerp === false) lines.push(vi ? `${String(r.symbol)} không có hợp đồng vĩnh cửu.` : `${String(r.symbol)} has no perpetual contract.`);
        else lines.push(vi ? `Funding của ${String(r.symbol)}: **${r.fundingRate === null ? '—' : num(Number(r.fundingRate) * 100, 4)}%**.` : `Funding of ${String(r.symbol)}: **${r.fundingRate === null ? '—' : num(Number(r.fundingRate) * 100, 4)}%**.`);
        break;
      case 'get_market_overview': {
        const fg = r.fearGreed as Result | null;
        const top = ((r.gainers as Result[] | undefined) ?? [])[0];
        if (fg) lines.push(vi ? `Chỉ số Sợ hãi & Tham lam: **${num(Number(fg.value))}**.` : `Fear & Greed index: **${num(Number(fg.value))}**.`);
        if (top) lines.push(vi ? `Tăng mạnh nhất 24h: **${String(top.symbol)}** **${pct(Number(top.change24hPct))}**.` : `Top gainer in 24h: **${String(top.symbol)}** **${pct(Number(top.change24hPct))}**.`);
        break;
      }
      case 'search_news': {
        const first = ((r.articles as Result[] | undefined) ?? [])[0];
        if (!first) lines.push(vi ? 'Mình không tìm thấy tin liên quan.' : 'I found no related news.');
        else lines.push(`${vi ? 'Tin mới' : 'Latest news'}: ${String(first.title)} [[news:${String(first.id)}]]`);
        break;
      }
      case 'screen_coins':
        lines.push(vi ? `Có **${num(Number(r.total))}** coin khớp bộ lọc.` : `**${num(Number(r.total))}** coins match the filter.`);
        break;
      case 'draft_alert':
        lines.push(
          vi
            ? `Mình đã soạn cảnh báo ${String(r.symbol)} ${r.condition === 'BELOW' ? 'xuống dưới' : 'lên trên'} **${num(Number(r.targetPrice))}**. Bấm **Tạo** để xác nhận.`
            : `I drafted an alert for ${String(r.symbol)} ${r.condition === 'BELOW' ? 'below' : 'above'} **${num(Number(r.targetPrice))}**. Press **Create** to confirm.`,
        );
        break;
      case 'decline':
        lines.push(
          String(c.args.reason) === 'investment_advice'
            ? vi ? 'Mình không thể đưa ra lời khuyên đầu tư. Mình có thể tra giá, chỉ báo và tin tức để bạn tự đánh giá.' : 'I cannot give investment advice. I can look up prices, indicators and news for you.'
            : vi ? 'Mình chỉ có thể trả lời về thị trường tiền mã hóa trên Crypto Alert.' : 'I can only answer questions about the crypto market on Crypto Alert.',
        );
        break;
    }
  });
  let out = lines.join('\n\n');
  if (t.includes('[[bad-citation]]')) out += ` [[news:${MOCK_BAD_CITATION_ID}]]`;
  if (t.includes('[[html]]')) out += ' <img src=x onerror=alert(1)>';
  return out;
}

/** The mock's answer to one round. */
export function mockChatParts(req: ChatRequest): ChatPart[] {
  const t = latestUserText(req.contents);
  const vi = !req.system.includes('Answer in English');
  const last = req.contents.at(-1);
  const responses = last?.role === 'user' ? last.parts.filter((p): p is FunctionResponsePart => 'functionResponse' in p) : [];
  if (responses.length === 0 || t.includes('[[loop]]')) return firstRound(t, vi);
  const model = req.contents.at(-2);
  const calls = (model?.parts ?? []).filter(isFunctionCall).map((p) => ({ name: p.functionCall.name, args: p.functionCall.args ?? {} }));
  return [text(finalText(calls, responses.map((r) => r.functionResponse.response), vi, t))];
}
