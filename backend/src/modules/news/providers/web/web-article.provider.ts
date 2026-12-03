import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { MinIntervalQueue } from '../../../ai/min-interval-queue';
import { readBody } from '../../../sources/read-body';
import { errorCode, SourceError } from '../../../sources/source.types';
import type { ArticlePage, ArticlePageProvider } from '../../article-page.types';
import { isPublicAddress } from './public-address';

export const PAGE_TIMEOUT_MS = 10_000;
export const PAGE_MAX_BYTES = 2_000_000;
export const PAGE_MAX_REDIRECTS = 3;
export const HOST_INTERVAL_MS = 1_000;

type Lookup = (host: string) => Promise<{ address: string }[]>;
const resolveAll: Lookup = (host) => dnsLookup(host, { all: true });

/** Says openly that a bot is asking; the address is our public site, never a person. A publisher that refuses bots is respected. */
export const articleUserAgent = (publicUrl: string): string => `CryptoAlertBot/1.0${publicUrl ? ` (+${publicUrl})` : ''}`;

/**
 * Article pages over https (decision 7d §13.1): one request per second and host, 10 s in total, ≤ 2 MB, ≤ 3 redirects. Every address,
 * also of a redirect, must belong to the publisher and resolve to public IPs only, so a feed cannot point this server at itself or its network.
 */
export class WebArticleProvider implements ArticlePageProvider {
  readonly name = 'web' as const;
  private readonly agent: string;
  private readonly queues = new Map<string, MinIntervalQueue>();

  constructor(
    publicUrl: string,
    private readonly fetchFn: typeof fetch = fetch,
    private readonly lookup: Lookup = resolveAll,
    private readonly createQueue: () => MinIntervalQueue = () => new MinIntervalQueue(HOST_INTERVAL_MS),
  ) {
    this.agent = articleUserAgent(publicUrl);
  }

  async fetchPage(url: string, site: string): Promise<ArticlePage> {
    const deadline: { signal?: AbortSignal } = {};
    try {
      let current = url;
      for (let hop = 0; hop <= PAGE_MAX_REDIRECTS; hop++) {
        const res = await this.request(current, site, deadline);
        const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
        if (location === null) return { url: current, html: await this.html(res) };
        await res.body?.cancel();
        current = new URL(location, current).href;
      }
      throw new SourceError('TOO_MANY_REDIRECTS');
    } catch (e) {
      throw new SourceError(errorCode(e));
    }
  }

  private async request(url: string, site: string, deadline: { signal?: AbortSignal }): Promise<Response> {
    const { protocol, hostname, port, username, password } = new URL(url);
    if (protocol !== 'https:' || port !== '' || username || password) throw new SourceError('REFUSED_URL');
    const host = hostname.replace(/^\[|\]$/g, '');
    // The addresses first: an internal one is refused whatever its name is.
    const addresses = isIP(host) ? [{ address: host }] : await this.lookup(host);
    if (addresses.length === 0 || !addresses.every((a) => isPublicAddress(a.address))) throw new SourceError('REFUSED_ADDRESS');
    if (host !== site && !host.endsWith(`.${site}`)) throw new SourceError('FOREIGN_HOST');
    let queue = this.queues.get(host);
    if (!queue) this.queues.set(host, (queue = this.createQueue()));
    return queue.run(() => {
      deadline.signal ??= AbortSignal.timeout(PAGE_TIMEOUT_MS); // waiting for the first turn is not the publisher's time
      return this.fetchFn(url, { redirect: 'manual', headers: { 'user-agent': this.agent, accept: 'text/html,application/xhtml+xml' }, signal: deadline.signal });
    });
  }

  private async html(res: Response): Promise<string> {
    const refuse = async (code: string): Promise<never> => {
      await res.body?.cancel();
      throw new SourceError(code);
    };
    if (!res.ok) return refuse(`HTTP_${res.status}`);
    if (!/^(?:text\/html|application\/xhtml\+xml)\b/i.test(res.headers.get('content-type') ?? '')) return refuse('NOT_HTML');
    return readBody(res, PAGE_MAX_BYTES);
  }
}
