/**
 * Explicit Binance base asset → CoinGecko coin id; wins over the automatic rule (docs/DATA-SOURCES.md §1.3:
 * among coins with the same symbol the lowest market_cap_rank wins). Only needed where tickers are ambiguous.
 */
export const SYMBOL_OVERRIDES: Record<string, string> = {
  BTC: 'bitcoin',
  ETH: 'ethereum',
  BNB: 'binancecoin',
  XRP: 'ripple',
  SOL: 'solana',
  DOGE: 'dogecoin',
  ADA: 'cardano',
  LINK: 'chainlink',
  TRX: 'tron',
  AVAX: 'avalanche-2',
  DOT: 'polkadot',
  LTC: 'litecoin',
};
