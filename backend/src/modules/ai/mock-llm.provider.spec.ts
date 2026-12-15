import type { GenerateRequest } from './llm-provider.interface';
import { MOCK_PAYLOADS_MAX, mockEmbedding, MockLlmProvider, mockTranslateHtml } from './mock-llm.provider';

const enrich = (articles: object[]): GenerateRequest => ({ task: 'news-enrich', system: '', input: JSON.stringify(articles), schema: { type: 'string' }, maxOutputTokens: 1 });
const cosine = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);
const ARTICLE = { id: 7, title: 'Bitcoin surges as ETF approval nears', summary: 'BTC and Solana traded higher.' };

describe('MockLlmProvider', () => {
  it('derives the same news card from the same text', async () => {
    const card = { id: 7, titleVi: `[vi] ${ARTICLE.title}`, summaryVi: `[vi] ${ARTICLE.summary}`, summaryEn: `[en] ${ARTICLE.summary}`, sentiment: 'POSITIVE', coins: ['BTC', 'SOL'] };
    const m = new MockLlmProvider();
    await expect(m.generateJson(enrich([ARTICLE]))).resolves.toEqual({ items: [card] });
    await expect(m.generateJson(enrich([ARTICLE]))).resolves.toEqual({ items: [card] });
    expect(m.calls().counts).toEqual({ 'news-enrich': 2, 'coin-translate': 0, moderate: 0, 'news-translate': 0, assistant: 0, 'screener-nl': 0, embed: 0 });
  });

  it('an article with its text gets a longer summary and key points', async () => {
    const text = `${'Bitcoin rose again on Thursday morning. '.repeat(30)}The end.`;
    const { items } = await new MockLlmProvider().generateJson<{ items: { summaryVi: string; keyPointsVi: string[]; keyPointsEn: string[]; coins: string[] }[] }>(enrich([{ id: 1, title: 'T', text }]));
    expect(items[0].summaryVi.length).toBeGreaterThan(600);
    expect(items[0].keyPointsVi).toEqual(new Array(4).fill('[vi] Bitcoin rose again on Thursday morning.'));
    expect(items[0].keyPointsEn).toHaveLength(4);
    expect(items[0].coins).toEqual(['BTC']);
  });

  it('similarity grows with the shared words; vectors have length 1', () => {
    const q = mockEmbedding('alpha beta gamma delta');
    expect(q).toHaveLength(768);
    expect(cosine(q, q)).toBeCloseTo(1, 10);
    const near = cosine(q, mockEmbedding('alpha beta gamma omega'));
    const far = cosine(q, mockEmbedding('alpha sigma kappa omega'));
    expect(near).toBeGreaterThan(far);
    expect(mockEmbedding('').some((x) => x !== 0)).toBe(true);
  });

  it('fails the requested number of times, then works; keeps the last payloads; reset clears everything', async () => {
    const m = new MockLlmProvider();
    m.failNext('news-enrich', 1, 'invalid-json');
    await expect(m.generateJson(enrich([ARTICLE]))).rejects.toMatchObject({ code: 'INVALID_JSON' });
    m.failNext('news-enrich', 1, 'cut-off');
    await expect(m.generateJson(enrich([ARTICLE]))).rejects.toMatchObject({ code: 'CUT_OFF' });
    m.failNext('embed', 1, 'rate-limit');
    await expect(m.embed(['x'], 'query')).rejects.toMatchObject({ code: 'HTTP_429' });
    await expect(m.embed(['x y'], 'query')).resolves.toHaveLength(1);
    for (let i = 0; i < MOCK_PAYLOADS_MAX; i++) await m.embed([`text ${i}`], 'query');
    expect(m.calls().payloads).toHaveLength(MOCK_PAYLOADS_MAX);
    expect(m.calls().payloads.at(-1)).toEqual({ task: 'embed', input: `text ${MOCK_PAYLOADS_MAX - 1}` });
    m.setEnabled(false);
    m.reset();
    expect(m.isEnabled()).toBe(true);
    expect(m.calls()).toEqual({ counts: { 'news-enrich': 0, 'coin-translate': 0, moderate: 0, 'news-translate': 0, assistant: 0, 'screener-nl': 0, embed: 0 }, payloads: [] });
  });

  it('the unsafe modes answer with an unknown coin, an over-long summary and HTML', async () => {
    const m = new MockLlmProvider();
    const one = async (mode: 'unknown-coin' | 'too-long' | 'html') => {
      m.failNext('news-enrich', 1, mode);
      return (await m.generateJson<{ items: { summaryVi: string; coins: string[] }[] }>(enrich([ARTICLE]))).items[0];
    };
    expect((await one('unknown-coin')).coins[0]).toBe('FAKECOIN');
    expect((await one('too-long')).summaryVi.length).toBeGreaterThan(400);
    expect((await one('html')).summaryVi).toContain('<script>');
  });

  it('news-translate: "[vi] " before every text node, tags and addresses unchanged; the failure modes break exactly one rule', async () => {
    const html = '<h2>Title</h2>\n<p>One <a href="https://x.test/a?b=1&amp;c=2" target="_blank">link</a> here.</p><figure><img src="https://x.test/i.png" alt="" /></figure>';
    const m = new MockLlmProvider();
    const req: GenerateRequest = { task: 'news-translate', system: '', input: JSON.stringify({ html }), schema: { type: 'string' }, maxOutputTokens: 1 };
    const expected = '<h2>[vi] Title</h2>\n<p>[vi] One <a href="https://x.test/a?b=1&amp;c=2" target="_blank">[vi] link</a> [vi] here.</p><figure><img src="https://x.test/i.png" alt="" /></figure>';
    await expect(m.generateJson(req)).resolves.toEqual({ html: expected });
    await expect(m.generateJson(req)).resolves.toEqual({ html: expected });
    expect(m.calls().counts['news-translate']).toBe(2);
    expect(mockTranslateHtml(html, 'html')).toBe(`<b>[vi]</b>${expected}`);
    expect(mockTranslateHtml(html, 'link')).toContain('href="https://x.test/a?b=1&amp;c=2-changed"');
    expect(mockTranslateHtml(html, 'too-long')).not.toContain('<');
  });
});
