import { NEWS_FEEDS } from '../../news.types';
import { parseFeed } from './rss.parser';
import { FEED_MAX_BYTES, RssNewsProvider } from './rss.provider';

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel>
  <title>Channel title</title><link>https://x.test</link><description>Channel</description>
  <item><title><![CDATA[Fees & "rewards" <halve>]]></title><link>https://x.test/1?a=1&amp;utm_source=rss</link><pubDate>Thu, 03 Dec 2026 08:56:27 +0000</pubDate>
    <description><![CDATA[<p>Text &amp; more</p>]]></description><content:encoded><![CDATA[<p>THE FULL ARTICLE</p>]]></content:encoded></item>
  <item><title>Price &#8217;26 &amp; more</title><link><![CDATA[https://x.test/2]]></link><description>&lt;p&gt;Escaped&lt;/p&gt;</description><dc:date>2026-12-03T01:00:00Z</dc:date></item>
  <item><title>No date, no summary</title><link>https://x.test/3</link></item>
  <item><title>0123</title><link>https://x.test/4</link><description/></item>
</channel></rss>`;
const ATOM = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>F</title><link href="https://x.test"/>
  <entry><title type="html">Atom &lt;b&gt;one&lt;/b&gt;</title><link rel="self" href="https://x.test/self"/><link rel="alternate" href="https://x.test/a1"/>
    <published>2026-12-03T02:00:00Z</published><updated>2026-12-03T03:00:00Z</updated><summary type="html">Sum</summary><content type="html">THE FULL ARTICLE</content></entry>
  <entry><title>Atom two</title><link href="https://x.test/a2"/><updated>2026-12-03T04:00:00Z</updated></entry></feed>`;

describe('parseFeed', () => {
  it('RSS 2.0: CDATA, entities, dc:date, missing fields; the full text when the feed carries it', () => {
    const items = parseFeed(RSS);
    expect(items).toHaveLength(4);
    expect(items[0]).toEqual({ title: 'Fees & "rewards" <halve>', link: 'https://x.test/1?a=1&utm_source=rss', summary: '<p>Text &amp; more</p>', publishedAt: 'Thu, 03 Dec 2026 08:56:27 +0000', content: '<p>THE FULL ARTICLE</p>' });
    expect(items[1]).toMatchObject({ link: 'https://x.test/2', summary: '<p>Escaped</p>', publishedAt: '2026-12-03T01:00:00Z' });
    expect(items[2]).toEqual({ title: 'No date, no summary', link: 'https://x.test/3', summary: '', publishedAt: null });
    expect(items[3].title).toBe('0123'); // never turned into a number
    for (const i of items.slice(1)) expect(i).not.toHaveProperty('content');
  });
  it('Atom: alternate link, published before updated, content', () => {
    expect(parseFeed(ATOM)).toEqual([
      { title: 'Atom <b>one</b>', link: 'https://x.test/a1', summary: 'Sum', publishedAt: '2026-12-03T02:00:00Z', content: 'THE FULL ARTICLE' },
      { title: 'Atom two', link: 'https://x.test/a2', summary: '', publishedAt: '2026-12-03T04:00:00Z' },
    ]);
  });
  it('one item and no item', () => {
    expect(parseFeed('<rss><channel><item><title>A</title><link>https://x.test</link></item></channel></rss>')).toHaveLength(1);
    expect(parseFeed('<rss><channel><title>Empty</title></channel></rss>')).toEqual([]);
  });
  it.each(['<html><body>Blocked</body></html>', '', 'not xml', '{"a":1}'])('not a feed: %s', (body) => expect(() => parseFeed(body)).toThrow('INVALID_RESPONSE'));
});

describe('RssNewsProvider', () => {
  const feed = NEWS_FEEDS[0];
  const setup = (answer: () => Response | Promise<Response>, url = 'https://app.test') => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (u: string, init: RequestInit) => {
      calls.push({ url: u, init });
      return answer();
    }) as unknown as typeof fetch;
    return { calls, provider: new RssNewsProvider(url, fake) };
  };

  it('only fixed https feeds with unique ids', () => {
    expect(new Set(NEWS_FEEDS.map((f) => f.id)).size).toBe(NEWS_FEEDS.length);
    for (const f of NEWS_FEEDS) expect(f.url).toMatch(/^https:\/\//);
  });
  it('asks with our user agent and a timeout, returns the items and the cache headers', async () => {
    const { calls, provider } = setup(() => new Response(RSS, { headers: { etag: '"v1"', 'last-modified': 'Thu, 03 Dec 2026 09:00:00 GMT' } }));
    const r = await provider.fetchFeed(feed, null);
    expect(r).toMatchObject({ notModified: false, validators: { etag: '"v1"', lastModified: 'Thu, 03 Dec 2026 09:00:00 GMT' } });
    expect(calls[0].url).toBe(feed.url);
    expect(calls[0].init.signal).toBeInstanceOf(AbortSignal);
    const h = calls[0].init.headers as Record<string, string>;
    expect(h['user-agent']).toMatch(/^CryptoAlert\/\S+ \(\+https:\/\/app\.test\)$/);
    expect(h).not.toHaveProperty('if-none-match');
  });
  it('no public address → no empty brackets; conditional request → 304 = not modified', async () => {
    const { calls, provider } = setup(() => new Response(null, { status: 304 }), '');
    await expect(provider.fetchFeed(feed, { etag: '"v1"', lastModified: 'D' })).resolves.toEqual({ notModified: true });
    expect(calls[0].init.headers).toMatchObject({ 'if-none-match': '"v1"', 'if-modified-since': 'D', 'user-agent': expect.stringMatching(/^CryptoAlert\/\S+$/) });
  });
  it.each([
    ['HTTP_403', () => new Response('no', { status: 403 })],
    ['INVALID_RESPONSE', () => new Response('<html></html>')],
    ['TOO_LARGE', () => new Response('x'.repeat(FEED_MAX_BYTES + 1))],
    ['TIMEOUT', () => Promise.reject(Object.assign(new Error('t'), { name: 'TimeoutError' }))],
    ['NETWORK', () => Promise.reject(new TypeError('fetch failed'))],
  ])('%s', async (code, answer) => {
    await expect(setup(answer).provider.fetchFeed(feed, null)).rejects.toMatchObject({ code });
  });
});
