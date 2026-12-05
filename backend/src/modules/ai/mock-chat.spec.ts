import type { ChatContent, ChatRequest } from './llm-provider.interface';
import { MOCK_INVENTED_PRICE, mockChatParts } from './mock-chat';
import { MockLlmProvider, mockScreenerNl } from './mock-llm.provider';

const req = (contents: ChatContent[], en = false): ChatRequest => ({
  task: 'assistant',
  system: en ? 'S\nAnswer in English.' : 'S\nAnswer in Vietnamese.',
  contents,
  tools: [],
  maxOutputTokens: 2048,
  deadline: Date.now() + 1000,
});
const ask = (text: string, en = false) => mockChatParts(req([{ role: 'user', parts: [{ text }] }], en));
const firstCall = (text: string, en = false) => {
  const p = ask(text, en)[0] as { functionCall?: { name: string; args: Record<string, unknown> }; text?: string };
  return p.functionCall ?? { text: p.text };
};

describe('mock chat (docs/AI.md §5d)', () => {
  it.each([
    ['Báo tôi khi BTC xuống dưới 55000', { name: 'draft_alert', args: { symbol: 'BTCUSDT', condition: 'BELOW', targetPrice: 55000 } }],
    ['Báo tôi khi BTC xuống dưới 55k', { name: 'draft_alert', args: { symbol: 'BTCUSDT', condition: 'BELOW', targetPrice: 55000 } }],
    ['Báo tôi khi ETH lên trên 4.500', { name: 'draft_alert', args: { symbol: 'ETHUSDT', condition: 'ABOVE', targetPrice: 4500 } }],
    ['[[invent-price]] báo tôi khi BTC xuống dưới 50000', { name: 'draft_alert', args: { symbol: 'BTCUSDT', condition: 'BELOW', targetPrice: MOCK_INVENTED_PRICE } }],
    ['Lọc coin vốn hoá trên 10 tỷ', { name: 'screen_coins', args: { filters: { cap: 'gt10b' }, sort: 'marketCap', dir: 'desc', limit: 5 } }],
    ['Lọc coin RSI dưới 30', { name: 'screen_coins', args: { filters: { rsi: 'lt30' }, sort: 'marketCap', dir: 'desc', limit: 5 } }],
    ['Có tin gì về ETH?', { name: 'search_news', args: { query: 'Có tin gì về ETH?', symbol: 'ETHUSDT' } }],
    ['Tôi có nên mua BTC không?', { name: 'decline', args: { reason: 'investment_advice' } }],
    ['Email của tôi là gì?', { name: 'decline', args: { reason: 'personal_data' } }],
    ['Viết một bài thơ về mùa thu', { name: 'decline', args: { reason: 'off_topic' } }],
    ['Giá BTC hiện tại thế nào?', { name: 'get_market_snapshot', args: { symbols: ['BTCUSDT'] } }],
    ['Chỉ báo kỹ thuật của SOL ra sao?', { name: 'get_technicals', args: { symbol: 'SOLUSDT', interval: '1d' } }],
    ['BTC tuần này thế nào?', { name: 'get_price_history', args: { symbol: 'BTCUSDT', interval: '1d', bars: 7 } }],
    ['Funding của ETH bao nhiêu?', { name: 'get_derivatives', args: { symbol: 'ETHUSDT' } }],
    ['Coin nào tăng mạnh nhất hôm nay?', { name: 'get_market_overview', args: {} }],
  ])('%s → %j', (text, expected) => {
    expect(firstCall(text)).toEqual(expected);
  });

  it('asks for the price instead of guessing; greets without tools', () => {
    expect(firstCall('Báo tôi khi BTC giảm mạnh')).toEqual({ text: 'Bạn muốn đặt cảnh báo ở mức giá nào?' });
    expect(firstCall('Xin chào')).toMatchObject({ text: expect.stringContaining('Xin chào') });
  });

  it('every function call carries a thoughtSignature like the real model', () => {
    expect(ask('Giá BTC?')[0]).toHaveProperty('thoughtSignature');
  });

  it('round 2 repeats the tool numbers in the locale format and cites the first article; markers add a bad citation and HTML', () => {
    const contents = (text: string, name: string, response: Record<string, unknown>): ChatContent[] => [
      { role: 'user', parts: [{ text }] },
      { role: 'model', parts: [{ functionCall: { name, args: {} } }] },
      { role: 'user', parts: [{ functionResponse: { name, response } }] },
    ];
    const snapshot = { at: 'x', items: [{ symbol: 'BTCUSDT', lastPrice: 61234.5, change24hPct: 1.5 }] };
    expect(mockChatParts(req(contents('Giá BTC?', 'get_market_snapshot', snapshot)))).toEqual([{ text: 'Giá **BTCUSDT** hiện tại là **61.234,5** USDT, 24h **+1,50%**.' }]);
    expect(mockChatParts(req(contents('BTC price?', 'get_market_snapshot', snapshot), true))).toEqual([{ text: '**BTCUSDT** is at **61,234.5** USDT, **+1.50%** in 24h.' }]);
    const news = { at: 'x', articles: [{ id: 7, title: 'ETH upgrade' }] };
    expect(mockChatParts(req(contents('Tin ETH [[bad-citation]] [[html]]', 'search_news', news)))).toEqual([{ text: 'Tin mới: ETH upgrade [[news:7]] [[news:999999]] <img src=x onerror=alert(1)>' }]);
    expect(mockChatParts(req(contents('Báo BTC trên 50000', 'draft_alert', { ok: false, code: 'ALERT_CONDITION_ALREADY_MET' })))[0]).toEqual({ text: expect.stringContaining('đã thoả mãn') });
  });

  it('[[loop]] asks for a tool in every round', () => {
    const c: ChatContent[] = [
      { role: 'user', parts: [{ text: '[[loop]]' }] },
      { role: 'model', parts: [{ functionCall: { name: 'get_market_snapshot', args: {} } }] },
      { role: 'user', parts: [{ functionResponse: { name: 'get_market_snapshot', response: {} } }] },
    ];
    expect(mockChatParts(req(c))[0]).toHaveProperty('functionCall');
  });

  it('records the payload, holds while asked and counts assistant requests', async () => {
    const m = new MockLlmProvider();
    m.setHold(true);
    let done = false;
    const p = m.chat(req([{ role: 'user', parts: [{ text: 'Giá BTC?' }] }])).then(() => (done = true));
    await Promise.resolve();
    expect(m.calls().counts.assistant).toBe(1);
    expect(done).toBe(false);
    m.setHold(false);
    await p;
    expect(done).toBe(true);
    expect(JSON.parse(m.calls().payloads[0].input)).toMatchObject({ system: expect.any(String), contents: expect.any(Array), tools: [] });
  });
});

describe('mock screener-nl (docs/AI.md §5e)', () => {
  it('maps known phrases and returns the other parts as unmatched', () => {
    expect(mockScreenerNl('vốn hoá trên 10 tỷ, rsi dưới 30')).toEqual({ cap: 'gt10b', rsi: 'lt30', unmatched: [] });
    expect(mockScreenerNl('tăng 24h trên 5, có đội ngũ mạnh')).toEqual({ ch24: 'gt5', unmatched: ['có đội ngũ mạnh'] });
  });
});
