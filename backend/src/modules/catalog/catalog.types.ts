/** Normalised CoinGecko data (all numbers nullable: CoinGecko leaves gaps). */
export type GlobalData = {
  totalMarketCapUsd: number;
  marketCapChange24hPct: number;
  totalVolumeUsd: number;
  btcDominance: number;
  ethDominance: number;
};

export type MarketCoin = {
  id: string;
  symbol: string;
  name: string;
  rank: number | null;
  priceUsd: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  volume24hUsd: number | null;
  circulatingSupply: number | null;
  totalSupply: number | null;
  maxSupply: number | null;
  athUsd: number | null;
  change24hPct: number | null;
  change7dPct: number | null;
  change30dPct: number | null;
  change1yPct: number | null;
  sparkline7d: number[];
};

export type CategorySummary = { id: string; marketCapUsd: number | null; marketCapChange24hPct: number | null };
export type TrendingItem = { id: string; name: string; symbol: string; rank: number | null };

/** Project info of one coin (`/coins/{id}`), description already plain text (Phase 7c). */
export type CoinProfileData = {
  description: string | null;
  /** Vietnamese `description.vi` (plain text, same rules); null when CoinGecko has none (Phase 7c2, O1). */
  descriptionVi: string | null;
  homepageUrl: string | null;
  sourceCodeUrl: string | null;
  explorerUrl: string | null;
  whitepaperUrl: string | null;
  hashingAlgorithm: string | null;
  /** `YYYY-MM-DD` */
  genesisDate: string | null;
};
export type MarketCapPoint = { t: number; marketCapUsd: number };

/** The only place that knows CoinGecko (CLAUDE.md rule 7). Real and mock implementations. */
export interface CatalogProvider {
  readonly name: 'coingecko' | 'mock';
  getGlobal(): Promise<GlobalData>;
  /** Page 1 = ranks 1–250, page 2 = 251–500. */
  getMarkets(page: 1 | 2): Promise<MarketCoin[]>;
  getCategoriesSummary(): Promise<CategorySummary[]>;
  /** CoinGecko coin ids of a CoinGecko category (top 250 by market cap). */
  getCategoryMembers(categoryId: string): Promise<string[]>;
  getTrending(): Promise<TrendingItem[]>;
  /** Project info of one coin; null when CoinGecko has no such coin. One call. */
  getCoinProfile(id: string): Promise<CoinProfileData | null>;
  /** Market-cap series in USD for the last `days` days (daily points beyond 90 days, hourly below). One call. */
  getMarketCapChart(id: string, days: number): Promise<MarketCapPoint[]>;
}

export const CATALOG_PROVIDER = Symbol('CATALOG_PROVIDER');

/** Our category keys → CoinGecko category ids. Order matters: a coin's primary category = first match. */
export const CATEGORY_KEYS = ['layer-1', 'layer-2', 'defi', 'meme', 'ai', 'gaming', 'depin', 'privacy', 'rwa', 'exchange', 'stablecoin'] as const;
export type CategoryKey = (typeof CATEGORY_KEYS)[number];

export const COINGECKO_CATEGORY_IDS: Record<CategoryKey, string> = {
  'layer-1': 'layer-1',
  'layer-2': 'layer-2',
  defi: 'decentralized-finance-defi',
  meme: 'meme-token',
  ai: 'artificial-intelligence',
  gaming: 'gaming',
  depin: 'depin',
  privacy: 'privacy-coins',
  rwa: 'real-world-assets-rwa',
  exchange: 'exchange-based-tokens',
  stablecoin: 'stablecoins',
};
