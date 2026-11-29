# Decision — Phase 7b "Market data" (+ owner request: auth page layout)

Date: 2026-11-28 · Decided by: project coordinator (on behalf of the owner) · Owner approvals: Phase 7b scope (2026-11-28), auth layout change (2026-11-28).
Parent decision: `reviews/phase-7a-foundation.decision.md` (phase plan §2, data sources §4, shared rules). Where this file and an older doc/decision differ for Phase 7b, this file wins.

## 0. Why
Phase 7b brings real market-wide data (CoinGecko, Binance Futures, Fear & Greed) and the market pages of the approved mockups: home v2 (`docs/design/v2/01-home.png`), `/markets/crypto` (`02-markets-crypto.png`), `/screener` (`10-screener.png`), `/heatmap` (`11-heatmap.png`).
The owner also asked (coordination rule 5, direct owner request) to change `/login` and `/register` on wide screens: the brand panel and the form are too far apart (two 50 % columns); they must sit close together in the middle of the screen.

## 1. Scope of 7b
**Build:** data-source modules + scheduled jobs + cache tables (§4); new REST endpoints (§5); pages `/markets/crypto`, `/screener`, `/heatmap`; home v2 widgets; Markets mega-menu, Products menu, footer, search dialog and `/status` updates; auth layout (AC-UI-10 edit).
**Do NOT build (later phases):** news, ideas/community sections (home "Ý tưởng cộng đồng", "Tin nổi bật", "Xu hướng cộng đồng"; markets "Ý tưởng về crypto", "Tin crypto"), the AI bar of the screener and the "Hỏi trợ lý AI" button (7f), `/symbols/*` (7c; rows still link to `/coin/<SYMBOL>`), coin logos/images (keep letter avatars — the browser must not load anything from external hosts).
Mockup numbers are samples. Mockup items with no data source on our plan are changed as listed in §3.1 (e.g. market-cap chart ranges).

## 2. Data sources, budgets, limits (facts checked 2026-11-28)
| Source | Use | Limits / terms | Our refresh |
|---|---|---|---|
| CoinGecko Demo API `https://api.coingecko.com/api/v3`, header `x-cg-demo-api-key` | `/global` (total cap, volume, dominance, 24h cap change), `/coins/markets` (rank, cap, volume, supply, ATH, % 24h/7d/30d/1y, 7d sparkline), `/coins/categories` (stablecoin cap), `/coins/markets?category=…` (category membership), `/search/trending` | **10,000 calls/month**, ~30–100 calls/min, history ≤ 365 days, **attribution required**. `/global/market_cap_chart` is paid-only → **we build our own market history from snapshots** (§4.3). | `/global` 30 min · markets page 1 (250) 15 min · page 2 (251–500) 60 min · `/coins/categories` 60 min · trending 60 min · category membership 24 h (≤ 12 calls). ≈ 230 calls/day ≈ 7k/month. |
| Binance USDⓈ-M Futures public REST `https://fapi.binance.com` + WS `wss://fstream.binance.com` | funding (`/fapi/v1/premiumIndex`), 24h futures tickers (`/fapi/v1/ticker/24hr`), open interest (`/fapi/v1/openInterest`, top 100 perps by futures quote volume), long/short account ratio (`/futures/data/globalLongShortAccountRatio`, BTCUSDT + ETHUSDT, period 5m), liquidations (`!forceOrder@arr` stream) | Weight 2400/min. **Unknown whether Binance blocks Railway Singapore IPs for fapi** (it blocks US). The liquidation stream pushes at most one order per symbol per second → our liquidation totals are a **sample**, labelled as such. | funding 5 min · tickers + OI + long/short 15 min · liquidations continuous (hourly buckets in DB) |
| alternative.me Fear & Greed `https://api.alternative.me/fng/?limit=60` | current value, classification, history | free; attribution required | 60 min |
| Binance spot (existing provider) | live prices/24h change (source of truth for every pair price shown), 1d klines for indicators | existing rules | indicator job 60 min, all TRADING USDT pairs, concurrency 2, ≥ 100 ms between calls |

Rules:
1. **Daily CoinGecko budget guard:** every CoinGecko call goes through one counter persisted in DB (`source_call_counters`, per source per UTC day). When `COINGECKO_DAILY_CALL_BUDGET` (default 300) is reached, no more calls that UTC day; the source status becomes `budget_exhausted`; cached data keeps being served. Unit-tested.
2. **Symbol mapping** (Binance base asset → CoinGecko coin): among CoinGecko coins of pages 1–2 whose `symbol` equals the base asset (case-insensitive), pick the one with the best (lowest) `market_cap_rank`; explicit overrides in `backend/src/modules/catalog/symbol-overrides.ts` win. Unmapped pairs have `null` market fields ("—" in the UI). Futures symbols match spot symbols exactly; others (e.g. `1000PEPEUSDT`) are ignored. Documented in DATA-SOURCES.md.
3. **Prices:** any row/tile that has a Binance USDT pair shows the **Binance** last price and 24h change (live via `tickers:update`); CoinGecko price/24h change are used only for coins without a pair (e.g. USDT, USDC). Market cap, 7d/30d/1y %, supply, sparkline 7d always from CoinGecko.
4. **Persistence instead of memory** for everything from CoinGecko and for snapshots/indicators/liquidations, so a redeploy does not re-spend the quota or empty the pages. Each job, at boot, runs once only if its data is older than its interval.
5. **No key / failing source** never crashes the app: missing `COINGECKO_API_KEY` with `CATALOG_PROVIDER=coingecko` → status `unconfigured` + one warning log; HTTP errors → status `stale` (cache exists) or `unavailable` (no cache); the last error code (e.g. `HTTP_451`, `HTTP_429`, `TIMEOUT`) is kept for `/health`.
6. Tests/CI always use the mock providers (CLAUDE.md MUST 7). Jobs are off in e2e (`JOBS_ENABLED=false`); tests run a job on demand through a test endpoint.

## 3. Allowed doc edits (first commit of Phase 7b, item 0) — these and only these

### 3.1 docs/SPEC.md
1. AC-UI-10 → `| AC-UI-10 | Viewport 1440×900: under the header, `/login` and `/register` show one horizontally centered group (`auth-layout`, max width 1120 px; left and right free space differ by ≤ 2 px) containing the brand panel on the left (translated headline, three translated feature lines, decorative line; content ≤ 520 px wide) and the form on the right; horizontal gap between the brand content's right edge and the form's left edge 64–96 px; the brand content and the form are vertically centered in the area under the header (each center within ±40 px of that area's center). Viewport 1920×1080: same group, still centered, gap still 64–96 px (does not grow with the viewport). Form width 440 px; title 28 px; inputs 46 px high; primary button 48 px high and full form width. Viewport 390×844: brand panel hidden, form full width with 16 px side margins, no horizontal scroll. All existing AC-AUTH tests still pass unchanged. |`
2. New subsection **§4.2 Technical rating** after §4.1: computed on 1d klines (limit 365, last item = open candle, included). **MA group** (12 signals): SMA and EMA of periods 10, 20, 30, 50, 100, 200 — price (last close) > MA → +1, < MA → −1, equal → 0; an MA without enough candles is skipped. **Oscillator group** (3 signals): RSI(14) < 30 → +1, > 70 → −1, else 0; MACD(12,26,9) line > signal → +1, < → −1; Momentum(10) = close − close[10]: > 0 → +1, < 0 → −1. Group score = mean of its counted signals (−1…1). Overall = (MA score + oscillator score) / 2. Label from a score s: s ≤ −0.5 `STRONG_SELL`, −0.5 < s ≤ −0.1 `SELL`, −0.1 < s < 0.1 `NEUTRAL`, 0.1 ≤ s < 0.5 `BUY`, s ≥ 0.5 `STRONG_BUY`. Fewer than 50 candles → all ratings `null`. RSI/EMA/MACD formulas as §4.1. Translated labels: vi Bán mạnh / Bán / Trung lập / Mua / Mua mạnh.
3. §4 Domain rules — add rows: `| USD amounts (market cap, FDV, OI, liquidations) | the shared compact formatter used for 24h volume, followed by " USD" (as in the mockups) |` and `| Fear & Greed classes | 0–24 Extreme fear · 25–46 Fear · 47–54 Neutral · 55–75 Greed · 76–100 Extreme greed (translated) |`.
4. New section **F15 Markets, screener, heatmap** after F14, with the ACs of §6 below (AC-OVW-01…07, AC-SCR-01…04, AC-HEAT-01…02, AC-SRC-01…02).
5. §0 Project identity "Market" row → append "; market-wide data (market cap, dominance, derivatives, sentiment) from CoinGecko, Binance Futures and alternative.me (Phase 7b)".
No other SPEC change.

### 3.2 docs/API.md
- §1.2 error codes: add `SOURCE_UNAVAILABLE` (503) — "an external data source has no cached data yet". Frontend translation key per §5.
- §2 types: add `SourceStatus`, `GlobalMarket`, `GlobalHistoryPoint`, `CatalogCoin`, `TrendingCoin`, `FearGreed`, `DerivativesSummary`, `ScreenerRow`, `TechRating` (exact shapes in §5 of this file); extend `Health` with `sources` (§5).
- §3: new sections Catalog, Sentiment, Derivatives, Screener (§5). §3.8 test-support: add the endpoints of §5.3; the availability rule becomes "`ENABLE_TEST_ENDPOINTS=true` and every provider is `mock`".

### 3.3 docs/DATABASE.md
Add tables (Prisma models + one migration `phase7b_market_data`), conventions as existing:
- `coin_catalog` — `coingecko_id` PK, `symbol`, `name`, `binance_symbol` (nullable, unique), `market_cap_rank` (nullable int), `price_usd`, `market_cap_usd`, `fdv_usd`, `volume_24h_usd`, `circulating_supply`, `total_supply`, `max_supply`, `ath_usd`, `change_24h_pct`, `change_7d_pct`, `change_30d_pct`, `change_1y_pct` (all numeric nullable, `DECIMAL(38,12)` for money/supply, `DOUBLE PRECISION` for %), `sparkline_7d` (JSONB number[]), `categories` (text[] of our category keys), `updated_at`. Index on `market_cap_rank`.
- `market_snapshots` — `id` Int autoincrement PK (ADR-03: never BigInt), `taken_at` timestamptz unique, `total_market_cap_usd`, `total_volume_usd`, `btc_dominance`, `eth_dominance`, `stablecoin_market_cap_usd` (nullable), `market_cap_change_24h_pct`. Kept forever (~17.5k rows/year).
- `fear_greed_daily` — `day` date PK (UTC), `value` int 0–100, `classification` enum.
- `liquidation_buckets` — PK (`symbol`, `hour_start` timestamptz), `long_usd`, `short_usd` (a SELL force order = a long liquidated). Rows older than 35 days deleted by a daily job.
- `indicator_snapshots` — `symbol` PK, `computed_at`, `rsi14`, `sma50`, `sma200`, `ma_score`, `osc_score`, `rating` (nullable enum `TechRating`), `ma_rating`, `osc_rating`, `high_52w`, `low_52w`.
- `source_call_counters` — PK (`source`, `day` date), `calls` int.
Seed: no change (no sample data in real tables).

### 3.4 docs/ARCHITECTURE.md
1. §1/§2: modules `catalog`, `derivatives`, `sentiment`, `screener`, `jobs` move from "planned" to built (7b); one paragraph on the source-status registry + budget guard + "persist, don't refetch".
2. §3 new data flow **3.5 Market-wide data**: job → provider (real|mock) → DB cache → service → REST; live prices merged from `TickerStore`.
3. §7 folder structure: mark 7b modules built; frontend `features/markets`, `features/screener`, `features/heatmap`, `features/sentiment`, shared UI additions (§7.2 of this file).
4. §8 MockProvider: add the mock providers and fixtures (§7.3); test-support additions.
5. §10.1 env vars: add `CATALOG_PROVIDER` (`coingecko`|`mock`, default `coingecko`), `COINGECKO_API_KEY` (empty → unconfigured), `COINGECKO_BASE_URL` (`https://api.coingecko.com/api/v3`), `COINGECKO_DAILY_CALL_BUDGET` (`300`), `DERIVATIVES_PROVIDER` (`binance-futures`|`mock`), `BINANCE_FUTURES_REST_BASE_URL` (`https://fapi.binance.com`), `BINANCE_FUTURES_WS_BASE_URL` (`wss://fstream.binance.com`), `SENTIMENT_PROVIDER` (`alternative-me`|`mock`), `JOBS_ENABLED` (`true`; e2e `false`). Same rows in `.env.example`.
6. §11.1 rows for `/markets/crypto`, `/screener`, `/heatmap`, home v2; §11.2 add heatmap tokens `--color-heat-down-3/-2/-1`, `--color-heat-neutral`, `--color-heat-up-1/2/3` (dark and light; label text on every heat color ≥ 4.5:1 — extend the AC-SITE-05 style check in AC-HEAT-01).
7. §12 add `ADR-17 | 2026-11-28 · Market-wide data cached in Postgres, refreshed by @nestjs/schedule jobs; own market-cap history from 30-min snapshots | CoinGecko Demo has 10k calls/month and no global history endpoint | Market-cap chart starts at first deploy; ranges 1D/1W/1M/All`.

### 3.5 New file docs/DATA-SOURCES.md
One section per source of §2: base URL, endpoints used, auth, limits, our schedule and call budget, cache table, attribution text, failure behaviour (status values), mock fixture path; plus the symbol-mapping rule, the liquidation-sample caveat, and how to check usage (CoinGecko developer dashboard; `/health` → `sources`).

### 3.6 docs/PROGRESS.md, docs/TRACEABILITY.md, .env.example, CI
- PROGRESS: Phase 7b section with the checklist of §8; 7b "in progress".
- TRACEABILITY: the 15 new ACs (pending, 7b), AC-UI-10 row note "edited 7b (owner request)".
- `.env.example`: §3.4 item 5. CI workflow + Playwright `webServer` env: all providers `mock`, `JOBS_ENABLED=false`.

### 3.7 Not allowed
No change to other ACs or thresholds; no change to the existing market/realtime contracts; CLAUDE.md unchanged (7b already listed).

## 4. Backend design
### 4.1 Modules (`backend/src/modules/`)
- `sources/` — `SourceStatusRegistry` (per source: provider name, status `ok|stale|unavailable|unconfigured|budget_exhausted`, `lastSuccessAt`, `lastErrorCode`), `CallBudgetService` (DB counter). Exported, used by the three source modules and `health`.
- `catalog/` — `CatalogProvider` interface (`getGlobal`, `getMarkets(page)`, `getCategoriesSummary`, `getCategoryMembers(categoryId)`, `getTrending`) with `providers/coingecko` and `providers/mock` (fixtures); `CatalogService` (reads DB, merges live Binance price/24h via `TickerStore`); jobs; symbol mapping; snapshots.
  Category keys (ours → CoinGecko id, builder verifies each id once with `/coins/categories/list` and documents it): `layer-1`, `layer-2`, `defi`, `meme`, `ai`, `gaming`, `depin`, `privacy`, `rwa`, `exchange`, `stablecoin`. A coin's primary category = first match in this order.
- `derivatives/` — `DerivativesProvider` (`getPremiumIndex`, `getFuturesTickers`, `getOpenInterest(symbol)`, `getLongShortRatio(symbol)`, `subscribeLiquidations(cb)`) with `providers/binance-futures` (REST + one WS connection with the existing backoff helper) and `providers/mock`; in-memory funding/OI/ratio refreshed by jobs; liquidation buckets in DB.
- `sentiment/` — `SentimentProvider` (`getFearGreed(limit)`) with `providers/alternative-me` and `providers/mock`; rows in `fear_greed_daily`.
- `screener/` — indicator job (1d klines via `MarketDataProvider`, §4.2 SPEC, pure functions in `screener/indicators.ts` + `screener/rating.ts`, unit-tested against `technicalindicators` values for RSI/EMA/MACD on a fixture — `technicalindicators` is allowed as a **backend devDependency**, imported only in `*.spec.ts`) and `ScreenerService` building rows (§5.2) from TickerStore + catalog + indicators + derivatives; result cached in memory 30 s.
- `jobs/` — `@nestjs/schedule`; one class per job; disabled when `JOBS_ENABLED=false`; a job never runs twice at once; boot catch-up rule §2.4; snapshot job writes one `market_snapshots` row per `/global` refresh.
### 4.2 Health
`Health.sources = { catalog: SourceStatus & { callsToday: number; dailyBudget: number }, derivatives: SourceStatus, sentiment: SourceStatus }`. `Health.status` keeps its current meaning (db + market data only) so AC-OPS stays unchanged.

## 5. API (exact; add to API.md)
### 5.1 Types
```ts
type SourceStatus = { provider: string; status: 'ok'|'stale'|'unavailable'|'unconfigured'|'budget_exhausted'; lastSuccessAt: string|null; lastErrorCode: string|null };
type GlobalMarket = { totalMarketCapUsd: number; marketCapChange24hPct: number; totalVolumeUsd: number; volumeChange24hPct: number|null /* vs snapshot 23–25 h old, else null */; btcDominance: number; ethDominance: number; stablecoinMarketCapUsd: number|null; stablecoinChange24hPct: number|null; updatedAt: string };
type GlobalHistoryPoint = { t: number /* epoch ms */; totalMarketCapUsd: number; totalVolumeUsd: number; btcDominance: number; ethDominance: number; stablecoinMarketCapUsd: number|null };
// For coins with a Binance pair, priceUsd and change24hPct are filled from TickerStore at request time (§2.3); the frontend then overlays live ticks.
type CatalogCoin = { id: string; symbol: string; name: string; rank: number|null; binanceSymbol: string|null; priceUsd: number|null; change24hPct: number|null; change7dPct: number|null; marketCapUsd: number|null; volume24hUsd: number|null; sparkline7d: number[]; categories: string[] };
type TrendingCoin = { binanceSymbol: string; name: string; rank: number|null };
type FearGreed = { current: { value: number; classification: FearGreedClass; day: string }; yesterday: number|null; lastWeek: number|null; history: { day: string; value: number }[] /* ascending */ };
type FearGreedClass = 'EXTREME_FEAR'|'FEAR'|'NEUTRAL'|'GREED'|'EXTREME_GREED';
type DerivativesSummary = { openInterestUsd: number|null; contractsTracked: number; avgFundingRate: number|null /* fraction per 8h, mean of tracked perps */; liquidations24h: { longUsd: number; shortUsd: number; sampled: true } | null; longShortRatio: { BTCUSDT: number|null; ETHUSDT: number|null }; updatedAt: string|null };
type TechRating = 'STRONG_SELL'|'SELL'|'NEUTRAL'|'BUY'|'STRONG_BUY';
type ScreenerRow = { symbol: string; baseAsset: string; name: string|null; coingeckoId: string|null; category: string|null; lastPrice: number; change24hPct: number; quoteVolume: number; marketCapUsd: number|null; fdvUsd: number|null; circulatingSupply: number|null; maxSupply: number|null; change7dPct: number|null; change30dPct: number|null; change1yPct: number|null; high52w: number|null; low52w: number|null; rsi14: number|null; sma50: number|null; sma200: number|null; techRating: TechRating|null; maRating: TechRating|null; oscRating: TechRating|null; fundingRate: number|null; openInterestUsd: number|null; liquidations24hUsd: number|null };
```
### 5.2 Endpoints (all public, read DB/memory only — never call a source inside a request)
| Method & path | Query | Success | Errors |
|---|---|---|---|
| `GET /catalog/global` | — | `GlobalMarket` | `SOURCE_UNAVAILABLE` |
| `GET /catalog/global/history` | `range` = `1D`\|`1W`\|`1M`\|`ALL` (required) | `GlobalHistoryPoint[]` ascending; ≤ 400 points (bucket-average when more) | `VALIDATION_ERROR` |
| `GET /catalog/coins` | `limit` int 1–250 (default 100) | `CatalogCoin[]` by rank asc (coins with rank only) | `VALIDATION_ERROR`, `SOURCE_UNAVAILABLE` |
| `GET /catalog/trending` | — | `TrendingCoin[]` (≤ 6, only coins with a Binance pair) | `SOURCE_UNAVAILABLE` |
| `GET /sentiment/fear-greed` | `days` int 1–60 (default 30) | `FearGreed` | `VALIDATION_ERROR`, `SOURCE_UNAVAILABLE` |
| `GET /derivatives/summary` | — | `DerivativesSummary` | `SOURCE_UNAVAILABLE` |
| `GET /screener` | — | `{ rows: ScreenerRow[]; updatedAt: string }` one row per TRADING USDT pair (works even if every non-Binance source is down: their fields are `null`) | `MARKET_DATA_UNAVAILABLE` |
### 5.3 Test-support (mock only)
- `POST /test/sources/state` `{ source: 'catalog'|'derivatives'|'sentiment', failing: boolean, clearCache?: boolean }` → `{ ok: true }` — mock provider throws `HTTP_503` while failing; `clearCache` deletes that source's cached rows/memory.
- `POST /test/jobs/run` `{ job: string }` → `{ ok: true, status: SourceStatus }` — runs one job now and awaits it (job names listed in DATA-SOURCES.md).
- `POST /test/market/liquidation` `{ symbol, side: 'BUY'|'SELL', usd }` → `{ ok: true }` — pushes one mock force order.
- `/test/reset` additionally: resets source states/counters, loads catalog/sentiment/derivatives mock fixtures into their tables/memory, loads `market-snapshots` fixture (timestamps shifted so the last point is "now"; covers 35 days at 30 min), recomputes indicators for the mock symbols.

## 6. Acceptance criteria (add to SPEC as F15 — wording below is the SPEC text)
| ID | Steps → expected result |
|---|---|
| AC-OVW-01 | `/markets/crypto` (guest and user, per 02-markets-crypto.png): breadcrumb Markets / Crypto, small translated subtitle and `h1` "Overview" with a dropdown listing Crypto overview, Screener, Heatmap (links). Summary chips for BTCUSDT, ETHUSDT, BNBUSDT, XRPUSDT (missing pairs skipped): letter avatar, name, live price and 24h change (AC-MKT-04 colors); a mock tick on ETHUSDT updates its chip within 2 s; click → `/coin/<SYMBOL>`. Site footer present; 390×844 single column, no horizontal scroll. |
| AC-OVW-02 | Global card: total market cap (USD compact), its 24h change %, 24h volume and its change % (hidden when `volumeChange24hPct` is null); chart of `GET /catalog/global/history` with range pills 1D / 1W / 1M / All (default 1M; one request per selected range with that `range` value): line = market cap, bars = volume, crosshair tooltip with time (user timezone) + values. When the range has < 2 points: translated note "Collecting data since <first snapshot date>" (test: clear the catalog cache, run the catalog job once → 1 snapshot → note). On the mock fixture the shown values equal the API values. |
| AC-OVW-03 | Side cards: stablecoin market cap + 24h change; dominance bar with BTC %, ETH %, Others % (Others = 100 − BTC − ETH; segment widths proportional ±2 px); derivatives card "Binance Futures": open interest (USD), 24h liquidations (long + short USD, labelled as sampled), average funding rate (% per 8 h, 4 decimals, signed), BTC long/short ratio (2 decimals). A mock liquidation pushed with `/test/market/liquidation` appears in the 24h total after the card refetches (≤ 60 s, Playwright clock allowed). |
| AC-OVW-04 | Ranking table "Top by market cap": first 10 coins of `GET /catalog/coins` with #, avatar + name + symbol, price (Binance live when the coin has a pair, else CoinGecko USD), 24h %, 7d %, market cap, 24h volume, 7d sparkline (CoinGecko, colored by its own change). Rows with a Binance pair link to `/coin/<SYMBOL>`; rows without (e.g. USDT) are not links. Link "View all coins in the screener" → `/screener?sort=marketCap&dir=desc`. |
| AC-OVW-05 | Lists "Top gainers" and "Top losers": 5 USDT pairs each from tickers by 24h change (desc / asc), live; each → `/coin/<SYMBOL>`. "Collections" pills: one per screener preset of AC-SCR-03, each → `/screener?preset=<id>`. |
| AC-OVW-06 | "Market cap breakdown" chart with pills Total / Excluding BTC / Altcoins: series = total, total × (1 − btcDominance/100), total × (1 − (btcDominance + ethDominance)/100) from the 1M history. "Fear & Greed — 30 days" line chart from `GET /sentiment/fear-greed?days=30` with the current value, translated class, and guide lines at 25 and 75. |
| AC-OVW-07 | Home `/` v2 (01-home.png), sections of AC-SITE-01 unchanged plus: hero button "View markets" → `/markets/crypto`; under Market summary a total market cap card (value, 24h %, 24h volume, chart with pills 1D / 1W / 1M, default 1M), a Fear & Greed gauge (value, needle angle = value/100 × 180° ±1°, translated class, "Yesterday n · Last week n") and the dominance bar; Movers gets a third tab "Trending" listing `GET /catalog/trending` pairs with live price and 24h %. Header: Markets mega-menu = Crypto overview, Screener, Heatmap; Products adds Screener and Heatmap; search dialog finds these three pages; footer "Markets" column links and attribution lines for CoinGecko, alternative.me and Binance Futures (AC-UI-03 link check still passes). |
| AC-SCR-01 | `/screener`: tabs Overview / Performance / Technicals / Valuation / Derivatives switch the column set (Overview: Coin, Price, 24h %, 7d %, Market cap, Volume 24h, Funding, RSI (1D), Tech rating, Category · Performance: Price, 24h %, 7d %, 30d %, 1Y %, 52W high, 52W low, % from 52W high · Technicals: Tech rating, MA rating, Oscillators rating, RSI (1D), SMA 50, SMA 200 · Valuation: Market cap, FDV, Circulating supply, Max supply, Volume/Market cap · Derivatives: Funding, Open interest, Liquidations 24h). One row per row of `GET /screener`; result count "N results"; `null` → "—"; rating labels translated (Buy/Strong buy in accent, Sell/Strong sell in down color, Neutral muted); a mock tick on ETHUSDT updates its price and 24h % within 2 s; clicking a row → `/coin/<SYMBOL>`. 390×844: the table scrolls horizontally inside its container with the Coin column sticky; the page itself has no horizontal scroll. |
| AC-SCR-02 | Sorting: clicking a sortable header sorts desc, again asc (arrow + `aria-sort`); `null` values always last; state in the URL (`sort`, `dir`). Filter chips: Market cap (< 100M, 100M–1B, 1B–10B, > 10B), 24h % and 7d % (> +10, > +5, > 0, < 0, < −5, < −10), Price (< 1, 1–100, > 100), Volume 24h (> 1M, > 10M, > 100M), RSI (< 30, 30–70, > 70), Tech rating (multi-select), Category (multi-select), Funding (< 0, > 0). Active chip shows its value and a × remove button; filters live in the URL (reload and back/forward restore them); count updates; no match → translated empty state with "Clear filters". |
| AC-SCR-03 | Presets (title dropdown and `?preset=<id>`): `all` (sort market cap), `large-cap` (> 10B), `small-cap` (< 1B), `most-traded` (sort volume), `top-movers` (sort by absolute 24h %), `near-52w-high` (price ≥ 95 % of 52W high), `near-52w-low` (price ≤ 105 % of 52W low), `oversold` (RSI < 30), `overbought` (RSI > 70), `high-oi` (sort OI), `extreme-funding` (\|funding\| ≥ 0.05 %, sort by \|funding\|), `big-liquidations` (sort liquidations 24h), `low-supply` (sort circulating supply asc), `most-expensive` (sort price). Choosing a preset sets its filters/sort and the title shows its translated name; changing any filter/sort afterwards removes `preset` and the title becomes "Custom screen". On the mock fixture `large-cap`, `oversold` and `extreme-funding` list exactly the expected symbols. |
| AC-SCR-04 | Indicator values: for BTCUSDT and ETHUSDT on the mock, the RSI (1D), SMA 50 and SMA 200 shown equal (±0.01) the values the test computes with `technicalindicators` from `GET /market/klines?symbol=…&interval=1d&limit=365`, and the shown Tech/MA/Oscillator ratings equal the §4.2 rules computed by the test from the same candles. |
| AC-HEAT-01 | `/heatmap` (11-heatmap.png): squarified treemap of the first 50 coins of `GET /catalog/coins`; tile area ∝ size metric (BTC/ETH area ratio within ±3 % of their value ratio); color = bucket of the color metric: ≤ −5, (−5, −2], (−2, −0.1], (−0.1, 0.1), [0.1, 2), [2, 5), ≥ 5 % → the 7 heat tokens; legend shows the buckets. Tile label = symbol + signed % (hidden when the tile is < 48×28 px; tooltip still works); label contrast ≥ 4.5:1 on every heat color in both themes. 24h change = Binance live when the coin has a pair (a mock tick on ETHUSDT that moves its 24h change into another bucket recolors the tile within 2 s), else CoinGecko. |
| AC-HEAT-02 | Options: Size (Market cap \| Volume 24h), Color (24h % \| 7d %), Group (None \| Category: tiles grouped in labelled category blocks, coins without category in "Other"); options in the URL (`size`, `color`, `group`) and restored on reload. Hover or keyboard focus on a tile shows a tooltip (name, price, change, market cap, volume); Enter or click on a tile with a Binance pair → `/coin/<SYMBOL>`; tiles without a pair are not links. 390×844: fills the width, no horizontal scroll. |
| AC-SRC-01 | `/health` lists `sources.catalog`, `sources.derivatives`, `sources.sentiment` (mock: status `ok`); `/status` shows the three sources with translated status and last update (user timezone). With `/test/sources/state {source:'catalog', failing:true}` and the catalog job run: status `stale`, home and `/markets/crypto` still show the cached values with a translated "Updated HH:mm" note. With `clearCache:true` as well: each catalog-dependent section (global card, dominance, ranking, heatmap, trending tab) shows the translated "Temporarily unavailable" state (`data-testid="source-unavailable"`), while Binance-based sections (summary cards/chips, movers, screener rows) still work; same check for `derivatives` (derivatives card; screener funding/OI columns "—") and `sentiment` (gauge, F&G chart). No uncaught page error in any of these states. |
| AC-SRC-02 | On `/`, `/markets/crypto`, `/screener` and `/heatmap` (dark and light, vi and en) every network request goes to the app's own origin (Playwright records all requests; any other host fails the test). |

## 7. Frontend notes
1. Pages: `app/pages/MarketsCryptoPage.tsx`, `ScreenerPage.tsx`, `HeatmapPage.tsx` (thin) + features `markets/`, `screener/`, `heatmap/`, `sentiment/` (gauge, F&G chart), `catalog/` (queries, dominance bar, global card shared by home and markets). TanStack Query keys per frontend/CONTEXT.md; refetch every 60 s for catalog/derivatives/sentiment, live price/24h from the existing tickers store.
2. Shared UI additions: `Gauge`, `DominanceBar`, `FilterChip` (+ menu), `Dropdown`, `DataTable` (sortable headers, sticky first column, virtualised when > 100 rows with the existing `@tanstack/react-virtual`), `SourceUnavailable`, `UpdatedAt`. History and F&G charts use Lightweight Charts (attribution logo on). Treemap layout with **`d3-hierarchy`** (only new frontend dependency allowed; its squarify algorithm; tiles are absolutely positioned focusable elements, not canvas).
3. Mock fixtures (backend `providers/mock/fixtures/`): CoinGecko global, markets (≥ 60 coins: the 8 mock pairs, USDT, USDC, coins without a Binance pair, varied categories, ranks, supplies), categories, trending (incl. one coin without pair, which must be skipped), F&G 60 days, futures premiumIndex/tickers/OI/long-short for the mock pairs, `market-snapshots`. Mock 1d klines must give BTCUSDT and ETHUSDT ≥ 200 candles and at least one mock pair with RSI < 30 for `oversold` (adjust the PRNG seed/fixture, not the rule).
4. i18n: every new string in vi.json and en.json; numbers via the shared formatter; green/red only for direction (ratings use accent/down/muted as AC-SCR-01).
5. Auth layout: replace the 2-column grid in `features/auth/AuthShell.tsx` by a centered max-width (1120 px) flex group with a fixed 80 px gap; keep testids `auth-layout`, `auth-brand-panel`, `auth-brand-content`, `auth-form-column`, `page-*`; the brand panel becomes a card (radius 16, `surface` background, 1 px `border`, padding 40 px) sized to its content; no full-height column background any more. Update the AC-UI-10 test to the new text with the same or stronger strictness (new 1920×1080 check).

## 8. Phase 7b checklist (PROGRESS)
- [ ] Doc edits of reviews/phase-7b-market-data.decision.md §3 + this decision (one commit `docs: open phase 7b market data`)
- [ ] Auth layout centered group (AC-UI-10 edited) — first, small, visible early
- [ ] Sources infrastructure: env/config, Prisma migration (6 tables), `sources/` registry + budget guard (unit tests), `jobs/` with @nestjs/schedule, Health `sources`, test-support additions, CI/Playwright env all-mock
- [ ] Sentiment module (alternative.me + mock) + `GET /sentiment/fear-greed`
- [ ] Catalog module (CoinGecko + mock, mapping, categories, trending, snapshots, budget) + `GET /catalog/*`
- [ ] Derivatives module (Binance Futures REST + liquidation stream + mock) + `GET /derivatives/summary`
- [ ] Indicators + technical rating (unit tests vs technicalindicators) + `GET /screener`
- [ ] docs/DATA-SOURCES.md complete; API.md/DATABASE.md match the code
- [ ] Home v2 widgets + menus/footer/search (AC-OVW-07)
- [ ] `/markets/crypto` (AC-OVW-01…06)
- [ ] `/screener` (AC-SCR-01…04)
- [ ] `/heatmap` (AC-HEAT-01…02)
- [ ] Degraded states + `/status` sources + external-request guard (AC-SRC-01…02)
- [ ] Playwright for every new AC, full regression, TRACEABILITY, CONTEXT testids, log line

## 9. Owner actions (outside the code)
1. Create a free **CoinGecko Demo** key (coingecko.com → Developer Dashboard). Never paste it in a chat or commit it. Put it in local `.env` (`COINGECKO_API_KEY=…`) for local checks and in Railway → service `web` → Variables **before the 7b merge**.
2. After the 7b merge and autodeploy, the coordinator opens `/status` on the live URL: if `derivatives` shows `HTTP_451`/`HTTP_403`, Binance blocks Railway Singapore for futures; the app then shows "temporarily unavailable" for those parts (accepted degradation; the coordinator proposes options to the owner).

## 10. Review — "Check specifically" (for the review prompt)
Mock-only tests/CI; no browser call to external hosts; budget guard + persistence (a restart does not refetch fresh data); Binance price precedence rule §2.3; null handling ("—", nulls last); §4.2 rating thresholds exactly; heatmap area/colour buckets; degraded states per source; AC-UI-10 new geometry at 1440 and 1920; screens vs docs/design/v2/01, 02, 10, 11 (omitting later-phase sections only).
