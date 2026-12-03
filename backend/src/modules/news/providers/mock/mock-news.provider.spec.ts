import { mockEmbedding } from '../../../ai/mock-llm.provider';
import { MockSourceControl } from '../../../sources/mock-source-control';
import { cleanItem } from '../../news-item';
import { loadNewsFixtures, MockNewsProvider } from './mock-news.provider';

const cosine = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);

describe('mock news feeds', () => {
  const now = new Date();
  const items = Object.values(loadNewsFixtures()).flat();
  const clean = items.map((i) => cleanItem({ ...i, publishedAt: new Date(now.getTime() - i.minutesAgo * 60_000).toISOString() }, now)!);

  it('3 feeds with 16 items each; every item is stored (unique links, headlines and times, all younger than 30 days)', () => {
    expect(Object.entries(loadNewsFixtures()).map(([id, l]) => [id, l.length])).toEqual([['coindesk', 16], ['decrypt', 16], ['theblock', 16]]);
    expect(clean.every((c) => c !== null)).toBe(true);
    for (const key of ['url', 'titleNormHash'] as const) expect(new Set(clean.map((c) => c[key])).size).toBe(48);
    expect(new Set(items.map((i) => i.minutesAgo)).size).toBe(48);
    expect(clean.filter((c) => /\bbitcoin\b/i.test(`${c.title} ${c.sourceSummary}`)).length).toBeGreaterThan(20); // a second page of BTC news exists
  });

  /** The order asserted by AC-NEWS-02 (search) and AC-NEWS-03 (related). */
  const nearest = (text: string, n: number, except?: string) => {
    const q = mockEmbedding(text);
    const ranked = clean.filter((c) => c.title !== except).map((c) => ({ title: c.title, s: cosine(q, mockEmbedding(`${c.title}\n${c.sourceSummary}`)) }));
    ranked.sort((a, b) => b.s - a.s);
    for (let i = 0; i < n; i++) expect(ranked[i].s - ranked[i + 1].s).toBeGreaterThan(0.005); // no ties
    return ranked.slice(0, n).map((r) => r.title);
  };
  const FIREDANCER = [
    'Solana Firedancer validator client goes live on mainnet',
    'Second Solana validator client Firedancer passes its first week on mainnet',
    'Solana validators vote on faster blocks for the Firedancer client',
    'Firedancer client wins a share of Solana block production',
    'Solana funds prepare staking rewards for investors',
  ];
  it('has a known search order', () => expect(nearest('solana firedancer validator client', 5)).toEqual(FIREDANCER));
  it('has a known related order', () => {
    const ref = clean.find((c) => c.title === FIREDANCER[0])!;
    expect(nearest(`${ref.title}\n${ref.sourceSummary}`, 5, ref.title)).toEqual([...FIREDANCER.slice(1), 'BNB Chain halves its block time again']);
  });

  it('setFeed replaces one feed or makes it fail; reset restores the fixtures', async () => {
    const control = new MockSourceControl();
    const p = new MockNewsProvider(control);
    const [a, b] = p.feeds;
    expect(p.setFeed('nope', [], null)).toBe(false);
    p.setFeed(a.id, [], 'HTTP_503');
    await expect(p.fetchFeed(a)).rejects.toMatchObject({ code: 'HTTP_503' });
    await expect(p.fetchFeed(b)).resolves.toMatchObject({ notModified: false });
    p.reset();
    expect(((await p.fetchFeed(a)) as { items: unknown[] }).items).toHaveLength(16);
    control.setFailing('news', true);
    await expect(p.fetchFeed(b)).rejects.toMatchObject({ code: 'HTTP_503' });
  });
});
