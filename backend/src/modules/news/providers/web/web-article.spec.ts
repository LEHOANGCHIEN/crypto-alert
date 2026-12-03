import { MinIntervalQueue } from '../../../ai/min-interval-queue';
import { isTransient, siteOf } from '../../article-page.types';
import { isPublicAddress } from './public-address';
import { articleUserAgent, HOST_INTERVAL_MS, PAGE_MAX_BYTES, WebArticleProvider } from './web-article.provider';

const INTERNAL = ['127.0.0.1', '127.8.8.8', '10.0.0.1', '10.255.1.2', '192.168.1.1', '169.254.169.254', '172.16.0.1', '172.31.255.255', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '::1', '::', 'fc00::1', 'fd12:3456::1', 'fe80::1', 'fe80::1%eth0', 'ff02::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', '::ffff:a9fe:a9fe', '64:ff9b::7f00:1', '2002:7f00:1::', '2001:db8::1'];
const PUBLIC = ['93.184.216.34', '1.1.1.1', '172.32.0.1', '192.169.0.1', '2606:4700:4700::1111'];

describe('isPublicAddress', () => {
  it.each(INTERNAL)('refuses %s', (ip) => expect(isPublicAddress(ip)).toBe(false));
  it.each(PUBLIC)('accepts %s', (ip) => expect(isPublicAddress(ip)).toBe(true));
  it.each(['', 'localhost', '1.2.3', 'x::1'])('refuses what is not an address: "%s"', (ip) => expect(isPublicAddress(ip)).toBe(false));
});

describe('WebArticleProvider', () => {
  const HTML = { headers: { 'content-type': 'text/html; charset=utf-8' } };
  const ok = () => new Response('<p>Page</p>', HTML);
  const to = (location: string, status = 302) => () => new Response(null, { status, headers: { location } });
  const setup = (answers: Record<string, () => Response | Promise<Response>>, dns: Record<string, string[]> = {}, publicUrl = 'https://app.test') => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return answers[url]();
    }) as unknown as typeof fetch;
    const lookup = async (host: string) => (dns[host] ?? ['93.184.216.34']).map((address) => ({ address }));
    return { calls, provider: new WebArticleProvider(publicUrl, fake, lookup, () => new MinIntervalQueue(0)) };
  };
  const A = 'https://www.x.test/a';

  it('asks once as a named bot, without following redirects by itself', async () => {
    const { calls, provider } = setup({ [A]: ok });
    await expect(provider.fetchPage(A, 'x.test')).resolves.toEqual({ url: A, html: '<p>Page</p>' });
    expect(calls).toHaveLength(1);
    expect(calls[0].init).toMatchObject({ redirect: 'manual', headers: { 'user-agent': 'CryptoAlertBot/1.0 (+https://app.test)' } });
    expect(calls[0].init.signal).toBeInstanceOf(AbortSignal);
    expect(articleUserAgent('')).toBe('CryptoAlertBot/1.0');
  });

  it('follows three redirects inside the site, not four; the final address is returned', async () => {
    const chain = { [A]: to('/b'), 'https://www.x.test/b': to('https://x.test/c', 301), 'https://x.test/c': to('//news.x.test/d', 308) };
    const three = setup({ ...chain, 'https://news.x.test/d': ok });
    await expect(three.provider.fetchPage(A, 'x.test')).resolves.toMatchObject({ url: 'https://news.x.test/d' });
    const four = setup({ ...chain, 'https://news.x.test/d': to('/e') });
    await expect(four.provider.fetchPage(A, 'x.test')).rejects.toMatchObject({ code: 'TOO_MANY_REDIRECTS' });
    expect(four.calls).toHaveLength(4);
  });

  it.each([
    ['REFUSED_URL', 'http://www.x.test/a'],
    ['REFUSED_URL', 'https://www.x.test:8443/a'],
    ['REFUSED_URL', 'https://user:pw@www.x.test/a'],
    ['REFUSED_URL', 'file:///etc/passwd'],
    ['FOREIGN_HOST', 'https://other.test/a'],
    ['FOREIGN_HOST', 'https://evilx.test/a'],
    ['FOREIGN_HOST', 'https://x.test.evil.test/a'],
    ['REFUSED_ADDRESS', 'https://127.0.0.1/a'],
    ['REFUSED_ADDRESS', 'https://2130706433/a'], // 127.0.0.1 as one number
    ['REFUSED_ADDRESS', 'https://10.1.2.3/a'],
    ['REFUSED_ADDRESS', 'https://192.168.0.10/a'],
    ['REFUSED_ADDRESS', 'https://169.254.169.254/latest/meta-data'],
    ['REFUSED_ADDRESS', 'https://[::1]/a'],
    ['REFUSED_ADDRESS', 'https://[fd00::1]/a'],
  ])('%s: %s, as the first address and as a redirect; it is never asked', async (code, url) => {
    const first = setup({});
    await expect(first.provider.fetchPage(url, 'x.test')).rejects.toMatchObject({ code });
    expect(first.calls).toHaveLength(0);
    const redirected = setup({ [A]: to(url) });
    await expect(redirected.provider.fetchPage(A, 'x.test')).rejects.toMatchObject({ code });
    expect(redirected.calls).toHaveLength(1);
    expect(isTransient(code)).toBe(false); // → unavailable, no second try
  });

  it.each(['127.0.0.1', '10.0.0.5', '192.168.1.5', '169.254.169.254', '::1'])('a name of the publisher that resolves to %s is refused', async (ip) => {
    const first = setup({}, { 'www.x.test': ['93.184.216.34', ip] }); // one bad address is enough
    await expect(first.provider.fetchPage(A, 'x.test')).rejects.toMatchObject({ code: 'REFUSED_ADDRESS' });
    expect(first.calls).toHaveLength(0);
    const redirected = setup({ [A]: to('https://internal.x.test/') }, { 'internal.x.test': [ip] });
    await expect(redirected.provider.fetchPage(A, 'x.test')).rejects.toMatchObject({ code: 'REFUSED_ADDRESS' });
    expect(redirected.calls).toHaveLength(1);
  });

  it.each([
    ['HTTP_403', false, () => new Response('no', { status: 403 })],
    ['HTTP_429', false, () => new Response('no', { status: 429 })],
    ['HTTP_404', true, () => new Response('no', { status: 404 })],
    ['HTTP_503', true, () => new Response('no', { status: 503 })],
    ['NOT_HTML', false, () => new Response('%PDF', { headers: { 'content-type': 'application/pdf' } })],
    ['TOO_LARGE', false, () => new Response('x'.repeat(PAGE_MAX_BYTES + 1), HTML)],
    ['TIMEOUT', true, () => Promise.reject(Object.assign(new Error('t'), { name: 'TimeoutError' }))],
    ['NETWORK', true, () => Promise.reject(new TypeError('fetch failed'))],
  ])('%s (second try: %s)', async (code, transient, answer) => {
    await expect(setup({ [A]: answer }).provider.fetchPage(A, 'x.test')).rejects.toMatchObject({ code });
    expect(isTransient(code)).toBe(transient);
  });

  it('a name that is public when checked and internal when connecting is refused (DNS rebinding)', async () => {
    const answers = ['93.184.216.34', '127.0.0.1'];
    const lookup = jest.fn(async () => [{ address: answers.shift() as string }]);
    const provider = new WebArticleProvider('', undefined, lookup); // the real https request
    await expect(provider.fetchPage(A, 'x.test')).rejects.toMatchObject({ code: 'REFUSED_ADDRESS' });
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it('a name that does not resolve is a network failure', async () => {
    const provider = new WebArticleProvider('', fetch, () => Promise.reject(Object.assign(new Error('x'), { code: 'ENOTFOUND' })));
    await expect(provider.fetchPage(A, 'x.test')).rejects.toMatchObject({ code: 'NETWORK' });
  });

  it('one queue per host, at most one request per second in it', async () => {
    const created: MinIntervalQueue[] = [];
    const waits: number[] = [];
    let now = 0;
    const provider = new WebArticleProvider(
      '',
      (async () => ok()) as unknown as typeof fetch,
      async () => [{ address: '93.184.216.34' }],
      () => {
        const queue = new MinIntervalQueue(HOST_INTERVAL_MS, () => now, async (ms) => {
          waits.push(ms);
          now += ms;
        });
        created.push(queue);
        return queue;
      },
    );
    for (const url of [A, 'https://www.x.test/b', 'https://x.test/c']) await provider.fetchPage(url, 'x.test');
    expect(created).toHaveLength(2);
    expect(waits).toEqual([1_000]);
  });

  it('siteOf', () => {
    expect(siteOf('https://www.coindesk.com/arc/outboundfeeds/rss/')).toBe('coindesk.com');
    expect(siteOf('https://decrypt.co/feed')).toBe('decrypt.co');
  });
});
