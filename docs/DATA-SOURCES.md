# DATA-SOURCES — Crypto Alert

> External data sources (Phase 7b onward). Source of truth for limits and terms: `reviews/phase-7b-market-data.decision.md` §2 (facts checked 2026-11-28). The browser never calls any of these: only the backend does, through a provider interface (real + mock), and writes to the DB; request handlers read the DB / memory only.

## 0. Common rules
| Rule | Value |
|---|---|
| Status values | `ok` · `stale` (HTTP error but a cache exists, cache is still served) · `unavailable` (error and no cache → `SOURCE_UNAVAILABLE`) · `unconfigured` (missing key) · `budget_exhausted` (CoinGecko daily budget reached) |
| Last error code | Kept for `/health` → `sources.<name>.lastErrorCode`: `HTTP_<status>` (e.g. `HTTP_451`, `HTTP_429`, `HTTP_503`), `TIMEOUT`, `NETWORK`, `INVALID_RESPONSE` |
| Boot | Each job runs once at boot only if its data is older than its interval (a redeploy does not re-spend the quota) |
| Tests / CI | Mock providers only (`CATALOG_PROVIDER`, `DERIVATIVES_PROVIDER`, `SENTIMENT_PROVIDER` = `mock`), `JOBS_ENABLED=false`; tests run a job with `POST /test/jobs/run` |
| Check usage | CoinGecko developer dashboard; `GET /api/v1/health` → `sources` (`callsToday`, `dailyBudget`) and the `/status` page |

## 1. CoinGecko (Demo API) — source `catalog`
| Item | Value |
|---|---|
| Base URL | `https://api.coingecko.com/api/v3` (`COINGECKO_BASE_URL`) |
| Auth | header `x-cg-demo-api-key: <COINGECKO_API_KEY>` (never logged or committed). Empty key → status `unconfigured` + one warning log, no calls |
| Endpoints | `/global` · `/coins/markets` (rank, cap, volume, supply, ATH, % 24h/7d/30d/1y, 7d sparkline) · `/coins/categories` (stablecoin cap) · `/coins/markets?category=…` (category membership) · `/search/trending` |
| Limits | 10,000 calls/month, ~30–100 calls/min, history ≤ 365 days, **attribution required**. `/global/market_cap_chart` is paid-only → our own history from snapshots (ADR-17) |
| Budget guard | Every call passes `CallBudgetService` (`source_call_counters`, per UTC day). At `COINGECKO_DAILY_CALL_BUDGET` (default 300) no more calls that day, status `budget_exhausted`, cached data keeps being served |
| Cache tables | `coin_catalog`, `market_snapshots` (one row per `/global` refresh, kept forever) |
| Failure | HTTP error / timeout → `stale` (cache) or `unavailable`; missing key → `unconfigured` |
| Mock fixtures | `backend/src/modules/catalog/providers/mock/fixtures/` (global, markets ≥ 60 coins, categories, trending, `market-snapshots`) |
| Attribution (footer, translated) | "Market cap and coin data: CoinGecko" (vi: "Vốn hóa và thông tin coin: CoinGecko") |

### 1.1 Jobs and call budget
| Job name (`/test/jobs/run`) | Schedule | Calls/day |
|---|---|---|
| `catalog-global` (also writes one snapshot) | 30 min | 48 |
| `catalog-markets-1` (`/coins/markets` page 1, 250 coins) | 15 min | 96 |
| `catalog-markets-2` (page 2, ranks 251–500) | 60 min | 24 |
| `catalog-categories` (`/coins/categories`) | 60 min | 24 |
| `catalog-trending` | 60 min | 24 |
| `catalog-category-members` (≤ 11 categories) | 24 h | ≤ 11 |
| **Total** | | **≈ 227/day ≈ 6.8k/month** (limit 10k) |

### 1.2 Category keys
Ours → CoinGecko category id (the builder verifies each id once with `/coins/categories/list` and records it here): `layer-1`, `layer-2`, `defi`, `meme`, `ai`, `gaming`, `depin`, `privacy`, `rwa`, `exchange`, `stablecoin`. A coin's primary category = first match in this order. _(ids filled in when the provider is built)_

### 1.3 Symbol mapping (Binance base asset → CoinGecko coin)
Among CoinGecko coins of pages 1–2 whose `symbol` equals the base asset (case-insensitive) pick the one with the lowest `market_cap_rank`; explicit overrides in `backend/src/modules/catalog/symbol-overrides.ts` win. Unmapped pairs have `null` market fields ("—" in the UI). Futures symbols match spot symbols exactly; others (e.g. `1000PEPEUSDT`) are ignored.

### 1.4 Price precedence
Any row/tile that has a Binance USDT pair shows the **Binance** last price and 24h change (live via `tickers:update`); CoinGecko price/24h change only for coins without a pair (e.g. USDT, USDC). Market cap, 7d/30d/1y %, supply and the 7d sparkline always come from CoinGecko.

## 2. Binance USDⓈ-M Futures — source `derivatives`
| Item | Value |
|---|---|
| REST / WS | `https://fapi.binance.com` (`BINANCE_FUTURES_REST_BASE_URL`) · `wss://fstream.binance.com` (`BINANCE_FUTURES_WS_BASE_URL`); public, no key |
| Endpoints | `/fapi/v1/premiumIndex` (funding) · `/fapi/v1/ticker/24hr` · `/fapi/v1/openInterest` (top 100 perps by futures quote volume) · `/futures/data/globalLongShortAccountRatio` (BTCUSDT + ETHUSDT, period 5m) · stream `!forceOrder@arr` (liquidations) |
| Limits | Weight 2400/min. **Unknown whether Binance blocks Railway Singapore IPs for fapi** (it blocks US). The liquidation stream pushes at most one order per symbol per second → totals are a **sample** (labelled "sampled" in the UI) |
| Cache | Funding / tickers / OI / long-short in memory (refreshed by jobs); liquidations in `liquidation_buckets` (hourly, rows > 35 days deleted daily) |
| Failure | `HTTP_451` / `HTTP_403` → status `unavailable`/`stale`; the app shows "temporarily unavailable" for the derivatives parts (accepted degradation) |
| Mock fixtures | `backend/src/modules/derivatives/providers/mock/fixtures/` |
| Attribution | "Derivatives data: Binance Futures" |

| Job name | Schedule |
|---|---|
| `derivatives-funding` | 5 min |
| `derivatives-tickers` (24h tickers + OI + long/short) | 15 min |
| liquidation stream | continuous (one WS connection, existing backoff helper) |
| `liquidations-cleanup` | 24 h |

## 3. alternative.me Fear & Greed — source `sentiment`
| Item | Value |
|---|---|
| URL | `https://api.alternative.me/fng/?limit=60` (free, no key); **attribution required** |
| Cache | `fear_greed_daily` |
| Schedule | job `sentiment-fear-greed`, 60 min |
| Classes | 0–24 Extreme fear · 25–46 Fear · 47–54 Neutral · 55–75 Greed · 76–100 Extreme greed (SPEC §4) |
| Mock fixtures | `backend/src/modules/sentiment/providers/mock/fixtures/` (60 days) |
| Attribution | "Fear & Greed Index: alternative.me" |

## 4. Binance spot (existing `MarketDataProvider`)
Live prices / 24h change (source of truth for every pair price shown) and 1d klines for the indicators. Job `screener-indicators`: 60 min, all TRADING USDT pairs, concurrency 2, ≥ 100 ms between calls; results in `indicator_snapshots` (SPEC §4.2).
