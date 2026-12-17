# DATA-SOURCES — Crypto Alert

> External data sources (Phase 7b onward). Source of truth for limits and terms: `reviews/phase-7b-market-data.decision.md` §2 (facts checked 2026-11-28). The browser never calls any of these: only the backend does, through a provider interface (real + mock), and writes to the DB; request handlers read the DB / memory only.

## 0. Common rules
| Rule | Value |
|---|---|
| Status values | `ok` · `stale` (HTTP error but a cache exists, cache is still served) · `unavailable` (error and no cache → `SOURCE_UNAVAILABLE`) · `unconfigured` (missing key) · `budget_exhausted` (CoinGecko daily budget reached) · `starting` (Phase 8: no job of the source has succeeded or failed since the process started; neutral) |
| Last error code | Kept for `/health` → `sources.<name>.lastErrorCode`: `HTTP_<status>` (e.g. `HTTP_451`, `HTTP_429`, `HTTP_503`), `TIMEOUT`, `NETWORK`, `INVALID_RESPONSE` |
| Boot | Each job runs once at boot only if its data is older than its interval (a redeploy does not re-spend the quota) |
| Tests / CI | Mock providers only (`CATALOG_PROVIDER`, `DERIVATIVES_PROVIDER`, `SENTIMENT_PROVIDER`, `NEWS_PROVIDER`, `LLM_PROVIDER` = `mock`), `JOBS_ENABLED=false`; tests run a job with `POST /test/jobs/run` |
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
| `catalog-markets-1` (`/coins/markets` page 1, 250 coins) | 20 min (was 15 until 7b) | 72 |
| `catalog-markets-2` (page 2, ranks 251–500) | 60 min | 24 |
| `catalog-categories` (`/coins/categories`) | 60 min | 24 |
| `catalog-trending` | 60 min | 24 |
| `catalog-category-members` (≤ 11 categories) | 24 h | ≤ 11 |
| `coin-profiles` (`/coins/{id}?localization=true&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`; coins with a Binance pair and rank ≤ 200, oldest/never first, refresh after 7 days; description stored as plain text) — Phase 7c | 1 h job; daily cap = every attempt (success or failure) counted in `source_call_counters` key `coingecko:coin-profiles`, 25 per UTC day; a non-404 error stops the job for the rest of the UTC day | ≤ 25 |
| `coin-market-cap-history` (`/coins/{id}/market_chart?vs_currency=usd&days=…`; top 20 coins with a Binance pair; first run `days=365`, then `days=2`) — Phase 7c | 24 h | 20 |
| **Total** | | **≈ 248/day ≈ 7.4k/month** (limit 10k; guard `COINGECKO_DAILY_CALL_BUDGET` stays 300) |

### 1.2 Category keys
Ours → CoinGecko category id (`backend/src/modules/catalog/catalog.types.ts`, `COINGECKO_CATEGORY_IDS`), in priority order — a coin's primary category (`ScreenerRow.category`, `categories[0]`) = first match:

| Key | CoinGecko id |
|---|---|
| `layer-1` | `layer-1` |
| `layer-2` | `layer-2` |
| `defi` | `decentralized-finance-defi` |
| `meme` | `meme-token` |
| `ai` | `artificial-intelligence` |
| `gaming` | `gaming` |
| `depin` | `depin` |
| `privacy` | `privacy-coins` |
| `rwa` | `real-world-assets-rwa` |
| `exchange` | `exchange-based-tokens` |
| `stablecoin` | `stablecoins` |

**Verified 2026-11-29 against `/coins/categories/list`** (keyless public endpoint, one call): all 11 ids in the table above exist; none needed a correction. The first real `catalog-categories` run still compares them with the category list CoinGecko returns (no extra call) and logs one warning naming every key that has no match. A key without a matching category simply gives no coins that category.

### 1.2b What is persisted
`coin_catalog` (markets pages 1–2, category membership) and `market_snapshots` (global + stablecoin cap) survive a redeploy. **Trending ids and the stablecoin 24h change are kept in memory** (no table in the schema) and refetched once at boot (2 calls); the stablecoin cap itself is restored from the last snapshot. *Accepted exception (reviews/phase-7b-review.decision.md #2)* to phase-7b-market-data.decision.md §2.4: costs ≤ 2 CoinGecko calls per boot; a failure degrades only the Trending tab; the stablecoin change has the snapshot fallback.

### 1.3 Symbol mapping (Binance base asset → CoinGecko coin)
Among CoinGecko coins of pages 1–2 whose `symbol` equals the base asset (case-insensitive) pick the one with the lowest `market_cap_rank`; explicit overrides in `backend/src/modules/catalog/symbol-overrides.ts` win. Unmapped pairs have `null` market fields ("—" in the UI). Futures symbols match spot symbols exactly; others (e.g. `1000PEPEUSDT`) are ignored.

### 1.3b Global market-cap 24h change
24h change = CoinGecko `/global` `market_cap_change_percentage_24h_usd`, stored as is by `parseGlobal`; it may differ from the coingecko.com header. Verified 2026-11-30 (Phase 7c follow-up §7.3) with the keyless public endpoint: the raw value (−2.7679…) and `parseGlobal` of the same response are identical, so the parser is correct and was left unchanged. Re-verified at the 7c merge (2026-12-01, live build vs keyless `https://api.coingecko.com/api/v3/global` within the same minute): app `marketCapChange24hPct` −0.1721 vs CoinGecko −0.1103 (gap 0.06 pp, app `updatedAt` 16:31 UTC ≈ 20 min old, under the 0.5 pp limit); total market cap 2,102.09 bn vs 2,108.22 bn USD (−0.29 %, refresh lag).

### 1.4 Price precedence
Any row/tile that has a Binance USDT pair shows the **Binance** last price and 24h change (live via `tickers:update`); CoinGecko price/24h change only for coins without a pair (e.g. USDT, USDC). Market cap, 7d/30d/1y %, supply and the 7d sparkline always come from CoinGecko.

## 2. Binance USDⓈ-M Futures — source `derivatives`
| Item | Value |
|---|---|
| REST / WS | `https://fapi.binance.com` (`BINANCE_FUTURES_REST_BASE_URL`) · `wss://fstream.binance.com` (`BINANCE_FUTURES_WS_BASE_URL`); public, no key |
| Endpoints | `/fapi/v1/premiumIndex` (funding) · `/fapi/v1/ticker/24hr` · `/fapi/v1/openInterest` (top 100 perps by futures quote volume) · `/futures/data/globalLongShortAccountRatio` (BTCUSDT + ETHUSDT, period 5m) · stream `!forceOrder@arr` (liquidations) |
| Limits | Weight 2400/min. **Unknown whether Binance blocks Railway Singapore IPs for fapi** (it blocks US). The liquidation stream pushes at most one order per symbol per second → totals are a **sample** (labelled "sampled" in the UI) |
| Cache | Funding / tickers / OI / long-short in memory (refreshed by jobs, reloaded at boot: a few calls); liquidations in `liquidation_buckets` (hourly, rows > 35 days deleted daily). Tracked contracts = top 100 USDT perps by 24h futures quote volume; open interest USD = `openInterest` (base units) × mark price |
| Failure | `HTTP_451` / `HTTP_403` → status `unavailable`/`stale`; the app shows "temporarily unavailable" for the derivatives parts (accepted degradation) |
| Mock fixtures | `backend/src/modules/derivatives/providers/mock/fixtures/` |
| Attribution | "Derivatives data: Binance Futures" |

| Job name | Schedule |
|---|---|
| `derivatives-funding` | 5 min |
| `derivatives-tickers` (24h tickers + OI + long/short) | 15 min |
| liquidation stream | continuous (one WS connection, existing backoff helper) |
| `derivatives-daily` (Phase 7c: `/futures/data/openInterestHist` period 1d, `/fapi/v1/fundingRate`, `/futures/data/globalLongShortAccountRatio` period 1d for the top 100 perps, first run 30 days back → `derivatives_daily`) | 24 h |
| `liquidations-cleanup` | 24 h |

## 3. alternative.me Fear & Greed — source `sentiment`
| Item | Value |
|---|---|
| URL | `https://api.alternative.me/fng/?limit=60` (free, no key); **attribution required** |
| Cache | `fear_greed_daily` |
| Schedule | job `sentiment-fear-greed`, 60 min; at boot it runs only if today's (UTC) value is not in `fear_greed_daily` |
| Classes | 0–24 Extreme fear · 25–46 Fear · 47–54 Neutral · 55–75 Greed · 76–100 Extreme greed (SPEC §4) |
| Mock fixtures | `backend/src/modules/sentiment/providers/mock/fixtures/` (60 days) |
| Attribution | "Fear & Greed Index: alternative.me" |

## 3b. Job names (`POST /test/jobs/run`)
`sentiment-fear-greed` · `catalog-global` · `catalog-markets-1` · `catalog-markets-2` · `catalog-categories` · `catalog-category-members` · `catalog-trending` · `coin-profiles` · `coin-market-cap-history` · `derivatives-daily` · `derivatives-funding` · `derivatives-tickers` · `liquidations-cleanup` · `screener-indicators` · Phase 7d: `news-ingest` · `news-content` · `news-retention` · `ai-news-enrich` · `ai-embed` · `ai-coin-translate` · Phase 7e: `ai-moderate`. Jobs bound to a source return that source's status (`news-ingest` and `news-content` → `news`); `liquidations-cleanup`, `screener-indicators`, `news-retention` and the four `ai-*` jobs return the market-data provider status (the AI status is in `/health` `sources.llm`).

## 3c. Brevo (account email, Phase 7c3) — not a market source
| Item | Value |
|---|---|
| Endpoint | `POST https://api.brevo.com/v3/smtp/email` (transactional email over HTTPS; Railway blocks SMTP), header `api-key: <BREVO_API_KEY>` (never logged or committed), 10 s timeout, non-2xx → error code `HTTP_<status>` |
| Free quota | 300 emails/day; our guard `EMAIL_DAILY_BUDGET` = 250 per UTC day (`source_call_counters`, source `email`); at the limit emails are skipped and `/health` `sources.email.status` = `budget_exhausted` |
| Used for | reset-password and verify-email links only (`modules/email/`, interface `EmailProvider`: `brevo` · `mock` · `off`); tests and CI use `EMAIL_PROVIDER=mock` |
| Cache | nothing cached; no personal data is logged (only `{ purpose, userId, provider, result }`) |
| Attribution | none required |

## 3d. NASA Black Marble video (Phase 7c4) — static media, not a data source
| Item | Value |
|---|---|
| What | NASA SVS 30878 "Black Marble 2016 (Rotating Globe)", credit "NASA's Goddard Space Flight Center" (US government work). The home hero background |
| Runtime calls | **None.** The source files are compressed once by `scripts/build-hero-media.sh` and the outputs are committed in `frontend/public/media/`; the app serves them itself (`/media/*`, `Cache-Control: public, max-age=31536000, immutable`). The browser never calls NASA Size budgets: 1920 WebM ≤ 5,000,000 B, 1920 MP4 ≤ 5,500,000 B (owner-approved 2026-12-02: MP4 is the fallback source after WebM; x264 CRF cap stays 32), 960 variants ≤ 2,000,000 B, poster ≤ 250,000 B. |
| Composition | Composition D (owner-approved 2026-12-03, TradingView-like): 1458×820 window centred on the globe (source rows 0–774 + 45 px measured-black padding on top) scaled 1.317× (≤ 1.5×) to 1920×1080, globe radius ≈ 1120 px, arc apex at ≈ 34 % of the height, arc ends ≈ 84 % at the sides; darkened (`eq` brightness −0.03 / saturation 0.85 + mid-tone curve, city lights kept); side fades (smoothstep over the outer 18 % of the width) and a bottom fade (1 − smoothstep from 55 % to 92 % of the height, rows ≥ 92 % pure black) multiplied into the pixels (no CSS overlay); BT.709 limited range, every encode tagged `-color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709`; hero background token `--color-hero-bg` #000000 (was #02040a, owner-approved) = the dark page black, so the hero melts into the page. The script checks that the last 8 % of rows are Y = 16 (tv-range black) at t = 0/36/72/108/144 s in every output |
| Attribution | Footer line "Background: NASA's Goddard Space Flight Center" → `https://svs.gsfc.nasa.gov/30878` (AC-UI-03); no NASA logo anywhere |

## 3e. News feeds (RSS / Atom, Phase 7d) — source `news`
| Feed id | Name | URL |
|---|---|---|
| `coindesk` | CoinDesk | `https://www.coindesk.com/arc/outboundfeeds/rss/` |
| `cointelegraph` | Cointelegraph | `https://cointelegraph.com/rss` |
| `decrypt` | Decrypt | `https://decrypt.co/feed` |
| `bitcoinmagazine` | Bitcoin Magazine | `https://bitcoinmagazine.com/feed` (the older `/.rss/full/` address redirects to an unencrypted one) |
| `theblock` | The Block | `https://www.theblock.co/rss.xml` |

| Item | Value |
|---|---|
| Schedule | job `news-ingest`, 15 min, all feeds; 10 s timeout per feed; `If-None-Match` / `If-Modified-Since` from memory; `User-Agent: CryptoAlert/<version> (+<APP_PUBLIC_URL>)` |
| Stored | headline (≤ 300 chars), the publisher's own summary as **plain text** (≤ 600 chars, without the WordPress line "This post … first appeared on …"), link, time, feed id, and the full text (next table). No image file and no logo is copied |
| Kept | 180 days (`news-retention`, daily); items older than 30 days are not ingested |
| Dedupe | canonical URL (https, no fragment, no `utm_*` / `ref` / `fbclid`) is unique; the same normalised headline within 24 h from any feed is skipped |
| Failure | a failing feed does not stop the others; `/health` `sources.news.lastErrorCode` = `<feed>:<code>` |
| Mock | `backend/src/modules/news/providers/mock/fixtures/` (3 feeds, 48 items; article pages in `pages/*.html`) |
| Attribution | every item shows its source name and links to the original article; footer line "News: …" with a link to each publisher |

**Full text of the articles** (decision 7d §13, `NEWS_FULLTEXT` = `on` | `off` | `mock`)
| Item | Value |
|---|---|
| From the feed | `content:encoded` / Atom `content` with ≥ 800 characters of plain text is used; the page is not asked |
| From the page | job `news-content`, 5 min, ≤ 20 articles, newest first; each page **once**: 10 s, ≤ 2 MB, ≤ 3 redirects, at most 1 request per second and host, `User-Agent: CryptoAlertBot/1.0 (+<APP_PUBLIC_URL>)`. Extracted with jsdom (no scripts, nothing loaded) + Readability |
| Addresses | https on the publisher's own domain only; the host of the first address and of every redirect is resolved, and loopback, private, link-local and unique-local addresses are refused. Checked again when the connection is opened, so a second, different DNS answer is refused too |
| Status | `ok` · `unavailable` (401, 402, 403, 429, 451, refused address, not HTML, > 2 MB, marked as paywalled, < 800 characters; never asked again) · `failed` (404, 408, 5xx, timeout, network; one more try, then `unavailable`). Counts: `/health` `sources.news.content` |
| Stored | sanitized HTML from a fixed list of tags (no script, style, frame, form, event handler), ≤ 200,000 characters, without the repeated title, a publisher header at the top (the source name and the title as links or text inside the first block, with their line breaks; the cover image stays — v0.7.5.4; the Vietnamese translation is matched against `title_vi` too), sign-up boxes and Decrypt's advert for its trading account; deleted with the article |
| Images | not copied: the reader's browser loads them from the publisher or the image hosts it uses (https, lazy, without a referrer). The privacy page says so |
| Attribution | source name above, "Source: … The content belongs to its publisher." and a link to the original below the text; `noindex` on `/news/:id` |
| Off switch | `NEWS_FULLTEXT=off` stops fetching **and** showing stored text. Attribution and `noindex` do not replace a publisher's permission: switch it off when one objects |
| Cleaning stored texts again | one-off after a change of the cleaning rules: `npm run news:resanitize -w backend` (local, reads `.env`), in production once after the deploy: `cd backend && node dist/cli/resanitize-news.js` in the shell of the web service. It runs the current sanitizer on every stored `content_html`, asks no page and no LLM, changes no hash (nothing is enriched or embedded again) and prints `checked · changed · skipped`. It can be repeated: the second run changes 0 rows (`skipped` = a running server wrote that row at the same moment; run it again). Since v0.7.5.4 the server also does this by itself once per database after a cleaning-rule change: a background task at startup (only with `JOBS_ENABLED`) guarded by a row in `app_markers` (`maintenance:resanitize-2026-12-05`), written after a complete run; it never delays or fails the start and logs counts only |
| Measured 2026-12-03 | last 24 h: Bitcoin Magazine 16 of 16 (feed), Cointelegraph 18 of 18, Decrypt 16 of 16; CoinDesk (429) and The Block (403) refuse bots: 0 of 41. We do not imitate a browser. Parsing one page (160–850 KB) took 31–134 ms |

## 3f. Google Gemini API (Phase 7d) — not a data source
| Item | Value |
|---|---|
| Endpoints | `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` and `…:batchEmbedContents`, header `x-goog-api-key` (never logged or committed), timeout 60 s for text, 20 s for embeddings |
| Models | `gemini-3.5-flash-lite` (text), `gemini-embedding-001` (768-d vectors) |
| Free quota (AI Studio, 2026-12-03) | text 15 requests/min · 250K tokens/min · 500 requests/day; embeddings 100 requests/min · 30K tokens/min · 1,000 requests/day (resets at midnight Pacific) |
| Our budgets (UTC day) | 200 (news) + 100 (moderation, Phase 7e) + 0 (coin descriptions, switched off since 7e) + 120 (assistant rounds, Phase 7f) + 40 (screener-nl, Phase 7f) text requests; 500 + 200 embedded texts (`source_call_counters`, docs/AI.md) |
| What is sent | Only public text: headlines, source summaries and article texts (≤ 6,000 characters) of the publishers, CoinGecko's English coin descriptions, the **search text** of a logged-in user's news search, and the text (≤ 2,000 characters, nothing else) of community ideas, minds and comments for moderation (Phase 7e). Phase 7f: the **question** a logged-in user types in the assistant, the ≤ 10 latest messages of that conversation, the results of our tools (our market data and stored news) and the description typed in the screener text field. **Never** an email, name, user id, setting, alert or watchlist — no account data is sent to the model at all |
| Free-tier data use | On the free tier Google may use the submitted content (including assistant questions and the screener text field) to improve its products, and people may review it. The privacy page (`/legal/privacy`) tells users that news search text, the text of community posts, assistant questions (with the recent messages and tool results) and the screener description are sent to Google Gemini |
| Labels | AI text is marked in the UI ("AI" on news summaries, "Bản dịch tự động" on coin descriptions) |

## 4. Binance spot (existing `MarketDataProvider`)
Live prices / 24h change (source of truth for every pair price shown) and 1d klines for the indicators. Phase 7c: spot klines also feed the symbol page (`/symbols/:symbol/*`) through the same candle cache (interval `1w` added; seasonals use 1d klines paged with `endTime`), and `AllPairsStore` reads the SAME `!miniTicker@arr` stream (no new connection, no polling). Job `screener-indicators` (1d × 1000 since 7c): 60 min, all TRADING USDT pairs, concurrency 2, ≥ 100 ms between calls; results in `indicator_snapshots` (SPEC §4.2).

Phase 8: our own `GET /api/v1/market/klines` (not Binance) is limited to 120 requests per client IP per minute, so one visitor cannot use up the spot request weight.
