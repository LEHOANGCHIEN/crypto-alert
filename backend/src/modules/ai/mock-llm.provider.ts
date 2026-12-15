import { SourceError } from '../sources/source.types';
import { CUT_OFF, INVALID_RESPONSE, parseAnswerJson, parseLlmJson } from './llm-json';
import { EMBEDDING_DIMENSIONS, type AiTask, type ChatAnswer, type ChatRequest, type EmbedKind, type GenerateRequest, type GenerateTask, type LlmProvider } from './llm-provider.interface';
import { mockChatParts } from './mock-chat';

export const MOCK_FAIL_MODES = ['invalid-json', 'error', 'rate-limit', 'unknown-coin', 'too-long', 'html', 'link', 'cut-off'] as const;
export type MockFailMode = (typeof MOCK_FAIL_MODES)[number];
export type MockCallKind = AiTask | 'embed';
export const MOCK_PAYLOADS_MAX = 50;

/** Coins the mock recognises in a text (the pairs of the market mock, ARCHITECTURE §8). */
const COINS: readonly [ticker: string, pattern: RegExp][] = [
  ['BTC', /\b(btc|bitcoin)\b/i],
  ['ETH', /\b(eth|ethereum)\b/i],
  ['BNB', /\bbnb\b/i],
  ['SOL', /\b(sol|solana)\b/i],
  ['XRP', /\b(xrp|ripple)\b/i],
  ['DOGE', /\b(doge|dogecoin)\b/i],
  ['ADA', /\b(ada|cardano)\b/i],
  ['LINK', /\b(link|chainlink)\b/i],
];
const NEGATIVE = /\b(hack|hacked|exploit|lawsuit|crash|plunge|plunges|falls|outage|fraud|losses)\b/i;
const POSITIVE = /\b(surge|surges|record|rally|gains|approval|approved|adoption|upgrade|growth)\b/i;

type Article = { id: number; title: string; summary?: string; text?: string };

const cut = (text: string, max: number): string => text.slice(0, max);

/** The first four sentences of an article. */
const keyPoints = (text: string): string[] => text.split(/(?<=[.!?])\s+/).filter((s) => s.length > 20).slice(0, 4).map((s) => cut(s.replace(/\s+/g, ' '), 150)); // prettier-ignore

/** `[[no-diacritics]]` in a title makes the mock answer in Vietnamese without diacritics, as the real model sometimes does (vi-diacritics §2). */
export const MOCK_NO_DIACRITICS = '[[no-diacritics]]';
const NO_DIACRITICS_VI = 'Nha phat trien Bitcoin co ke hoach du phong cho may tinh luong tu';

function enrich(a: Article, mode: MockFailMode | null): Record<string, unknown> {
  if (a.title.includes(MOCK_NO_DIACRITICS)) {
    return {
      id: a.id,
      titleVi: NO_DIACRITICS_VI,
      summaryVi: `${NO_DIACRITICS_VI}. Bai viet nay duoc viet bang tieng Viet khong dau.`,
      summaryEn: `[en] ${cut(a.text ?? (a.summary || a.title), 120)}`,
      ...(a.text ? { keyPointsVi: new Array(3).fill(NO_DIACRITICS_VI), keyPointsEn: new Array(3).fill('[en] Key point.') } : {}),
      sentiment: 'NEUTRAL',
      coins: [],
    };
  }
  const text = `${a.title} ${a.text ?? a.summary}`;
  const coins = COINS.filter(([, re]) => re.test(text)).map(([ticker]) => ticker).slice(0, 5);
  const gist = cut(a.text ?? (a.summary || a.title), 120);
  const html = '<b>Bold</b> <script>window.hacked=1</script><img src=x onerror="window.hacked=1">';
  return {
    id: a.id,
    titleVi: `[vi] ${cut(a.title, 180)}`,
    summaryVi: mode === 'too-long' ? 'x'.repeat(a.text ? 2_500 : 500) : mode === 'html' ? `[vi] ${html}` : `[vi] ${a.text ? cut(a.text.replace(/\s+/g, ' '), 700) : gist}`,
    summaryEn: mode === 'html' ? `[en] ${html}` : `[en] ${gist}`,
    ...(a.text ? { keyPointsVi: keyPoints(a.text).map((p) => `[vi] ${p}`), keyPointsEn: keyPoints(a.text).map((p) => `[en] ${p}`) } : {}),
    sentiment: NEGATIVE.test(text) ? 'NEGATIVE' : POSITIVE.test(text) ? 'POSITIVE' : 'NEUTRAL',
    coins: mode === 'unknown-coin' ? ['FAKECOIN', ...coins].slice(0, 5) : coins,
  };
}

/** `[[block]]` → block/spam, `[[review]]` → review/other, else allow; any failure mode gives an unusable verdict. */
function moderate(item: { id: number; text: string }, mode: MockFailMode | null): Record<string, unknown> {
  if (mode !== null) return { id: item.id, verdict: 'maybe', categories: [] };
  if (item.text.includes('[[block]]')) return { id: item.id, verdict: 'block', categories: ['spam'] };
  if (item.text.includes('[[review]]')) return { id: item.id, verdict: 'review', categories: ['other'] };
  return { id: item.id, verdict: 'allow', categories: [] };
}

const noCalls = (): Record<MockCallKind, number> => ({ 'news-enrich': 0, 'coin-translate': 0, moderate: 0, 'news-translate': 0, assistant: 0, 'screener-nl': 0, embed: 0 });

/** `screener-nl` keyword table (docs/AI.md §5e): each part of the text that matches no row is returned in `unmatched`. */
const SCREENER_WORDS: readonly [pattern: RegExp, set: Record<string, unknown>][] = [
  [/vốn hoá trên 10 tỷ|vốn hóa trên 10 tỷ|market cap (above|over) 10 ?b(illion)?/iu, { cap: 'gt10b' }],
  [/vốn hoá (từ )?1 (đến|-) ?10 tỷ|vốn hóa (từ )?1 (đến|-) ?10 tỷ|market cap (between )?1 (and|-|to) ?10 ?b(illion)?/iu, { cap: '1b-10b' }],
  [/vốn hoá dưới 1 tỷ|vốn hóa dưới 1 tỷ|market cap (below|under) 1 ?b(illion)?/iu, { cap: 'lt1b' }],
  [/vốn hoá dưới 100 triệu|vốn hóa dưới 100 triệu|market cap (below|under) 100 ?m(illion)?/iu, { cap: 'lt100m' }],
  [/rsi dưới 30|rsi (below|under) 30|quá bán|oversold/iu, { rsi: 'lt30' }],
  [/rsi trên 70|rsi (above|over) 70|quá mua|overbought/iu, { rsi: 'gt70' }],
  [/tăng 24h trên 10|24h (above|over) \+?10/iu, { ch24: 'gt10' }],
  [/tăng 24h trên 5|24h (above|over) \+?5/iu, { ch24: 'gt5' }],
  [/giảm (trong )?24h|down (in )?24h/iu, { ch24: 'lt0' }],
  [/tăng 7 ngày trên 10|7d (above|over) \+?10/iu, { ch7d: 'gt10' }],
  [/khối lượng trên 100 triệu|volume (above|over) 100 ?m(illion)?/iu, { vol: 'gt100m' }],
  [/khối lượng trên 10 triệu|volume (above|over) 10 ?m(illion)?/iu, { vol: 'gt10m' }],
  [/giá dưới 1 (đô|usd|usdt)|price (below|under) 1 ?(usd|usdt)?/iu, { price: 'lt1' }],
  [/funding âm|negative funding/iu, { funding: 'lt0' }],
  [/gần đỉnh 52 tuần|near (the )?52.week high/iu, { near: 'high' }],
  [/gần đáy 52 tuần|near (the )?52.week low/iu, { near: 'low' }],
  [/mua mạnh|strong buy/iu, { rating: ['STRONG_BUY'] }],
  [/tăng mạnh nhất|biggest gainers?/iu, { sort: 'change24h', dir: 'desc' }],
];

export function mockScreenerNl(text: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const unmatched: string[] = [];
  for (const part of text.split(/,|;|\s+và\s+|\s+and\s+/iu).map((p) => p.trim()).filter(Boolean)) {
    const hits = SCREENER_WORDS.filter(([re]) => re.test(part));
    if (hits.length === 0) unmatched.push(part.slice(0, 80));
    for (const [, set] of hits) Object.assign(out, set);
  }
  return { ...out, unmatched: unmatched.slice(0, 5) };
}

/**
 * `news-translate`: a title becomes "[vi] " + title; "[vi] " before every text node that is not only white space; tags and attributes unchanged. `html` adds a tag,
 * `link` changes the first address, `too-long` drops every tag: answers that must not be stored.
 */
export function mockTranslateHtml(html: string, mode: MockFailMode | null): string {
  const mark = html.includes(MOCK_NO_DIACRITICS) ? `${NO_DIACRITICS_VI}: ` : '[vi] '; // [[no-diacritics]]: every text node gets a Vietnamese prefix without diacritics
  const translated = html.split(/(<[^>]*>)/).map((part) => (part.startsWith('<') || part.trim() === '' ? part : part.replace(/^(\s*)/, `$1${mark}`))).join('');
  if (mode === 'html') return `<b>[vi]</b>${translated}`;
  if (mode === 'link') return translated.replace(/href="([^"]*)"/, 'href="$1-changed"');
  if (mode === 'too-long') return translated.replace(/<[^>]*>/g, '');
  return translated;
}

/** FNV-1a: a fixed position in the 768 dimensions for every word. */
function slot(word: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < word.length; i++) h = Math.imul(h ^ word.charCodeAt(i), 0x01000193) >>> 0;
  return h % EMBEDDING_DIMENSIONS;
}

/**
 * A unit vector with one equal entry per distinct word (≥ 3 letters or digits), so the cosine similarity of two texts grows with
 * the words they share. The fixtures use this to have a known related / search order.
 */
export function mockEmbedding(text: string): number[] {
  const words = new Set(text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? ['empty']);
  const v = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  for (const w of words) v[slot(w)] = 1;
  const length = Math.sqrt(v.reduce((s, x) => s + x, 0));
  return v.map((x) => x / length);
}

/** Deterministic LLM without any network (`LLM_PROVIDER=mock`, API.md §3.8): records every call for `GET /test/ai/calls`. */
export class MockLlmProvider implements LlmProvider {
  readonly name = 'mock' as const;
  private enabled = true;
  private counts = noCalls();
  private sent: { task: MockCallKind; input: string }[] = [];
  private failures = new Map<MockCallKind, { left: number; mode: MockFailMode }>();
  /** `POST /test/ai/hold`: while set, `chat` waits after recording the call (a message stays "in progress" without sleeps). */
  private hold: { promise: Promise<void>; release: () => void } | null = null;

  isEnabled(): boolean {
    return this.enabled;
  }

  async generateJson<T>(req: GenerateRequest): Promise<T> {
    this.record(req.task, req.input, 1);
    const mode = this.nextFailure(req.task);
    this.throwIfOutage(mode);
    if (mode === 'invalid-json') return parseAnswerJson<T>('{"items": [');
    if (mode === 'cut-off') throw new SourceError(CUT_OFF); // what Gemini's finishReason MAX_TOKENS becomes
    return parseLlmJson<T>(JSON.stringify(this.answer(req.task, JSON.parse(req.input), mode)));
  }

  /** Records `{ system, contents, tools }` exactly as the real provider would send them (AC-ASST-02 checks the payload). */
  async chat(req: ChatRequest): Promise<ChatAnswer> {
    this.record('assistant', JSON.stringify({ system: req.system, contents: req.contents, tools: req.tools }), 1);
    if (this.hold) await this.hold.promise;
    const mode = this.nextFailure('assistant');
    this.throwIfOutage(mode);
    if (mode === 'cut-off') throw new SourceError(CUT_OFF);
    if (mode !== null) throw new SourceError(INVALID_RESPONSE);
    return { parts: mockChatParts(req), finishReason: 'STOP', usage: { promptTokens: 100, outputTokens: 20 } };
  }

  setHold(hold: boolean): void {
    if (hold && !this.hold) {
      let release!: () => void;
      const promise = new Promise<void>((r) => (release = r));
      this.hold = { promise, release };
    } else if (!hold && this.hold) {
      this.hold.release();
      this.hold = null;
    }
  }

  private answer(task: GenerateTask, input: unknown, mode: MockFailMode | null): unknown {
    switch (task) {
      case 'screener-nl':
        return mockScreenerNl((input as { text: string }).text);
      case 'news-enrich':
        return { items: (input as Article[]).map((a) => enrich(a, mode)) };
      case 'moderate':
        return { items: (input as { id: number; text: string }[]).map((i) => moderate(i, mode)) };
      case 'coin-translate':
        return this.translate(input as { text: string }, mode);
      case 'news-translate': {
        const { title, html } = input as { title?: string; html: string };
        const noMarks = title?.includes(MOCK_NO_DIACRITICS) || html.includes(MOCK_NO_DIACRITICS);
        return { ...(title === undefined ? {} : { title: noMarks ? NO_DIACRITICS_VI : `[vi] ${title}` }), html: mockTranslateHtml(html, mode) };
      }
    }
  }

  async embed(texts: string[], _kind: EmbedKind): Promise<number[][]> {
    this.record('embed', texts.join('\n\n'), texts.length);
    const mode = this.nextFailure('embed');
    this.throwIfOutage(mode);
    if (mode !== null) throw new SourceError(INVALID_RESPONSE);
    return texts.map(mockEmbedding);
  }

  /** Generation counts are requests; `embed` counts texts. */
  calls(): { counts: Record<MockCallKind, number>; payloads: { task: MockCallKind; input: string }[] } {
    return { counts: { ...this.counts }, payloads: this.sent.map((p) => ({ ...p })) };
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  failNext(task: MockCallKind, count: number, mode: MockFailMode): void {
    this.failures.set(task, { left: count, mode });
  }

  /** `POST /test/reset`: on, nothing recorded, no queued failure. */
  reset(): void {
    this.enabled = true;
    this.counts = noCalls();
    this.sent = [];
    this.failures.clear();
    this.setHold(false);
  }

  private translate({ text }: { text: string }, mode: MockFailMode | null): { text: string } {
    if (mode === 'too-long') return { text: 'x'.repeat(text.length * 2 + 100) };
    if (mode === 'html') return { text: `[vi] <b>${text}</b>` };
    return { text: `[vi] ${text}` };
  }

  private record(task: MockCallKind, input: string, units: number): void {
    this.counts[task] += units;
    this.sent.push({ task, input });
    if (this.sent.length > MOCK_PAYLOADS_MAX) this.sent.shift();
  }

  private nextFailure(task: MockCallKind): MockFailMode | null {
    const f = this.failures.get(task);
    if (!f || f.left <= 0) return null;
    f.left -= 1;
    return f.mode;
  }

  private throwIfOutage(mode: MockFailMode | null): void {
    if (mode === 'error') throw new SourceError('HTTP_400');
    if (mode === 'rate-limit') throw new SourceError('HTTP_429');
  }
}
