import { SourceError } from '../../../sources/source.types';
import type { CategorySummary, CoinProfileData, GlobalData, MarketCapPoint, MarketCoin, TrendingItem } from '../../catalog.types';

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
const obj = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** Keeps the 7-day sparkline small: at most `max` evenly spaced points. */
export function downsample(values: number[], max = 84): number[] {
  if (values.length <= max) return values;
  const step = (values.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => values[Math.round(i * step)]);
}

/** `GET /global` */
export function parseGlobal(body: unknown): GlobalData {
  const d = obj(obj(body)?.data);
  const cap = num(obj(d?.total_market_cap)?.usd);
  const vol = num(obj(d?.total_volume)?.usd);
  const pct = obj(d?.market_cap_percentage);
  const btc = num(pct?.btc);
  const eth = num(pct?.eth);
  const change = num(d?.market_cap_change_percentage_24h_usd);
  if (cap === null || vol === null || btc === null || eth === null || change === null) throw new SourceError('INVALID_RESPONSE');
  return { totalMarketCapUsd: cap, totalVolumeUsd: vol, btcDominance: btc, ethDominance: eth, marketCapChange24hPct: change };
}

/** `GET /coins/markets?…&sparkline=true&price_change_percentage=24h,7d,30d,1y`; items without id/symbol/name are dropped. */
export function parseMarkets(body: unknown): MarketCoin[] {
  if (!Array.isArray(body)) throw new SourceError('INVALID_RESPONSE');
  const out: MarketCoin[] = [];
  for (const raw of body) {
    const c = obj(raw);
    const id = str(c?.id);
    const symbol = str(c?.symbol);
    const name = str(c?.name);
    if (!c || !id || !symbol || !name) continue;
    const spark = obj(c.sparkline_in_7d)?.price;
    const rank = num(c.market_cap_rank);
    out.push({
      id,
      symbol,
      name,
      rank: rank !== null && Number.isInteger(rank) && rank > 0 ? rank : null,
      priceUsd: num(c.current_price),
      marketCapUsd: num(c.market_cap),
      fdvUsd: num(c.fully_diluted_valuation),
      volume24hUsd: num(c.total_volume),
      circulatingSupply: num(c.circulating_supply),
      totalSupply: num(c.total_supply),
      maxSupply: num(c.max_supply),
      athUsd: num(c.ath),
      change24hPct: num(c.price_change_percentage_24h_in_currency) ?? num(c.price_change_percentage_24h),
      change7dPct: num(c.price_change_percentage_7d_in_currency),
      change30dPct: num(c.price_change_percentage_30d_in_currency),
      change1yPct: num(c.price_change_percentage_1y_in_currency),
      sparkline7d: Array.isArray(spark) ? downsample(spark.filter((v): v is number => num(v) !== null)) : [],
    });
  }
  return out;
}

/** `GET /coins/categories` */
export function parseCategories(body: unknown): CategorySummary[] {
  if (!Array.isArray(body)) throw new SourceError('INVALID_RESPONSE');
  const out: CategorySummary[] = [];
  for (const raw of body) {
    const c = obj(raw);
    const id = str(c?.id);
    if (c && id) out.push({ id, marketCapUsd: num(c.market_cap), marketCapChange24hPct: num(c.market_cap_change_24h) });
  }
  return out;
}

/** `GET /search/trending` → `{ coins: [{ item: { id, name, symbol, market_cap_rank } }] }` */
export function parseTrending(body: unknown): TrendingItem[] {
  const coins = obj(body)?.coins;
  if (!Array.isArray(coins)) throw new SourceError('INVALID_RESPONSE');
  const out: TrendingItem[] = [];
  for (const raw of coins) {
    const item = obj(obj(raw)?.item);
    const id = str(item?.id);
    const name = str(item?.name);
    const symbol = str(item?.symbol);
    if (item && id && name && symbol) out.push({ id, name, symbol, rank: num(item.market_cap_rank) });
  }
  return out;
}

export const MAX_DESCRIPTION_CHARS = 3000;
const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&nbsp;': ' ' };

/** CoinGecko descriptions contain HTML: tags are removed, entities decoded, the result is plain text (≤ 3000 chars). It is only ever rendered as text. */
export function htmlToPlainText(html: string): string {
  const text = html
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*br\s*\/?\s*>/gi, '\n')
    .replace(/<\s*\/\s*p\s*>/gi, '\n\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (m) => ENTITIES[m] ?? m)
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text.length > MAX_DESCRIPTION_CHARS ? `${text.slice(0, MAX_DESCRIPTION_CHARS - 1).trimEnd()}…` : text;
}

/** Only http(s) links are kept (a `javascript:` URL from upstream never reaches the page). */
const url = (v: unknown): string | null => {
  const s = str(Array.isArray(v) ? v.find((x) => typeof x === 'string' && x.length > 0) : v);
  if (!s || s.length > 500) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:' ? s : null;
  } catch {
    return null;
  }
};

/** `GET /coins/{id}?localization=true&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false` */
export function parseCoinProfile(body: unknown): CoinProfileData {
  const c = obj(body);
  if (!c || !str(c.id)) throw new SourceError('INVALID_RESPONSE');
  const links = obj(c.links);
  const plainOf = (v: unknown): string | null => {
    const text = typeof v === 'string' && v.trim().length > 0 ? htmlToPlainText(v) : '';
    return text.length > 0 ? text : null;
  };
  const descriptions = obj(c.description);
  const genesis = str(c.genesis_date);
  return {
    description: plainOf(descriptions?.en),
    descriptionVi: plainOf(descriptions?.vi),
    homepageUrl: url(links?.homepage),
    sourceCodeUrl: url(obj(links?.repos_url)?.github),
    explorerUrl: url(links?.blockchain_site),
    whitepaperUrl: url(links?.whitepaper),
    hashingAlgorithm: str(c.hashing_algorithm),
    genesisDate: genesis && /^\d{4}-\d{2}-\d{2}$/.test(genesis) ? genesis : null,
  };
}

/** `GET /coins/{id}/market_chart?vs_currency=usd&days=…` → `{ market_caps: [[ms, usd], …] }` */
export function parseMarketCapChart(body: unknown): MarketCapPoint[] {
  const rows = obj(body)?.market_caps;
  if (!Array.isArray(rows)) throw new SourceError('INVALID_RESPONSE');
  const out: MarketCapPoint[] = [];
  for (const r of rows) {
    if (Array.isArray(r) && num(r[0]) !== null && num(r[1]) !== null && (r[1] as number) > 0) out.push({ t: r[0] as number, marketCapUsd: r[1] as number });
  }
  return out;
}
