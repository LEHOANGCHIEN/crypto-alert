# ARCHITECTURE — Crypto Alert

> How the system is built. Scope lives in `SPEC.md`; exact contracts in `API.md`; schema in `DATABASE.md`. If this file and API.md/DATABASE.md disagree on a name or field, **API.md / DATABASE.md win** and this file must be fixed.

## 1. System overview

```mermaid
flowchart LR
  subgraph Binance["Binance (public market data, no API key)"]
    BREST["REST https://data-api.binance.vision"]
    BWS["WS wss://data-stream.binance.vision"]
  end
  subgraph Server["Backend — one NestJS process (Singapore)"]
    PROV["MarketDataProvider\n(BinanceProvider | MockProvider)"]
    BUS["PriceBus (in-process events)"]
    TS["TickerStore (memory)"]
    CC["CandleCacheService"]
    SM["SubscriptionManager (ref-count)"]
    GW["RealtimeGateway (Socket.IO)"]
    AW["AlertWorker"]
    NS["NotificationService → channels"]
    API["REST /api/v1/*"]
    SPA["Static frontend (built)"]
  end
  DB[(PostgreSQL)]
  Browser["Browser — React SPA"]

  BREST --> PROV
  BWS -- "1 connection" --> PROV
  PROV --> BUS
  BUS --> TS
  BUS --> GW
  BUS --> AW
  AW --> DB
  AW --> NS --> GW
  CC <--> DB
  CC --> PROV
  SM --> PROV
  GW --> SM
  API <--> DB
  Browser <-- "HTTPS /api/v1" --> API
  Browser <-- "Socket.IO /socket.io" --> GW
  Browser --> SPA
```

**Frontend shells (since 7a):** the SPA has two shells. The **site shell** (`app/shells/site/`: SiteHeader + MegaMenu, SiteFooter; the Ctrl+K `SearchDialog` lives in `shared/search/`) wraps every site page (home, coin overview, alerts, notifications, account, auth, static pages). The **chart shell** (`app/shells/chart/`: compact ChartHeader, PulseBar, three-column dashboard, BottomPanel, StatusBar with the disclaimer, no footer) wraps `/chart/:symbol` only.

**Built in 7b:** backend modules `sources`, `catalog`, `derivatives`, `sentiment`, `screener`, `jobs` (see §3.5, §7). **Built in 7d:** `news`, `ai`. **Built in 7e:** `community`. **Planned, not built yet:** the AI assistant (7f). Each external source sits behind its own provider interface with a real and a mock implementation.

**Source status, budget guard, "persist, don't refetch" (7b):** every market-wide source (catalog = CoinGecko, derivatives = Binance Futures, sentiment = alternative.me) reports to the `SourceStatusRegistry` (`ok` · `stale` · `unavailable` · `unconfigured` · `budget_exhausted`, last success, last error code), shown in `/health` → `sources` and on `/status`. Every CoinGecko call goes through the `CallBudgetService` (one DB counter per UTC day, default 300 calls). Jobs write what they fetch to Postgres (cache tables) and, at boot, run only if their data is older than their interval, so a redeploy neither re-spends the quota nor empties the pages. Request handlers read the DB / memory only and never call an external source; a missing key or a failing source never crashes the app.

**Golden rule:** browsers never talk to Binance (or any other external API). The backend keeps **one** upstream WebSocket and fans out via Socket.IO rooms.

## 2. Components

| Component | Side | Responsibility |
|---|---|---|
| `MarketDataProvider` (interface) | BE | `listSymbols()`, `get24hTickers()`, `getKlines(symbol, interval, {limit, endTime})`, `subscribeKlines(symbol, interval)`, `unsubscribeKlines(...)`, events `ticker`, `kline`, `status`. Only place that knows Binance. |
| `BinanceProvider` | BE | REST client + single WS client (combined stream). Reconnect with backoff; resubscribe on reconnect. |
| `MockProvider` | BE | Deterministic data for tests/offline dev; controlled by test endpoints (§8). |
| `PriceBus` | BE | In-process event emitter: `ticker`, `kline`, `status`. Decouples provider from consumers. |
| `TickerStore` | BE | Latest 24h ticker per USDT symbol (memory). Serves `GET /market/tickers`; used for alert "already met" check. |
| `SymbolRegistry` | BE | USDT/TRADING symbols + `tickSize`/precision; refreshed every 6 h. |
| `CandleCacheService` | BE | Serves klines: DB cache for closed candles + provider for the missing/recent ones. |
| `SubscriptionManager` | BE | Ref-counts Socket.IO kline rooms → upstream subscribe/unsubscribe (5 s grace on 0). |
| `RealtimeGateway` | BE | Socket.IO server: handshake auth, room join/leave, emits. |
| `AlertWorker` | BE | In-memory index of ACTIVE alerts; evaluates every ticker; triggers exactly once. |
| `NotificationService` + `NotificationChannel` | BE | Persists notification, then dispatches to all registered channels (now only `InAppChannel`). |
| `SourceStatusRegistry`, `CallBudgetService` | BE | Per-source status + last error code; DB-persisted daily CoinGecko call counter (7b). |
| `CatalogProvider` (CoinGecko \| mock), `DerivativesProvider` (Binance Futures \| mock), `SentimentProvider` (alternative.me \| mock) | BE | Only places that know those sources (7b). Real and mock implementations; tests/CI use the mocks. |
| `LlmProvider` (`gemini` \| `mock` \| `off`) + `AiService`, `NewsProvider` (`rss` \| `mock`), `ArticlePageProvider` (`web` \| `mock` \| `off`) | BE | Only places that know Gemini, the RSS feeds and the publishers' article pages (7d). `AiService` adds budgets, the process-wide throttle, validation and the `/health` status (docs/AI.md). |
| `CatalogService`, `ScreenerService`, jobs | BE | Read cache tables / memory, merge live Binance price from `TickerStore`; `@nestjs/schedule` jobs refresh the caches (7b). |
| `community` module | BE | Ideas (with snapshots), minds, comments, likes, follows, votes, reports, admin queue, search, AI moderation (7e, §3.8). |
| REST modules | BE | auth, users (profile+settings), market, watchlist, alerts, notifications, health, catalog, sentiment, derivatives, screener, community, test-support. |
| SPA | FE | React + Vite; TanStack Query for REST, Socket.IO client for live data, Lightweight Charts v5. |

## 3. Data flows

### 3.1 Market list
1. Startup: provider loads `exchangeInfo` → `SymbolRegistry` (USDT, TRADING, spot); `ticker/24hr` → `TickerStore`; subscribes `!miniTicker@arr` permanently.
2. Browser: `GET /api/v1/market/tickers` (snapshot) → then `tickers:subscribe` → joins room `tickers`.
3. Each `!miniTicker@arr` message (~1/s) → filter to USDT symbols → update `TickerStore` → emit **one batched** `tickers:update` (only changed symbols) to room `tickers` → PriceBus `ticker` events also feed `AlertWorker`.
4. Frontend merges updates into the TanStack Query cache; rows flash on change. List is virtualised (`@tanstack/react-virtual`).

### 3.2 Chart (history + live candle)
1. Browser: `GET /api/v1/market/klines?symbol=BTCUSDT&interval=1h&limit=1000`.
2. `CandleCacheService`:
   - Read closed candles from `candles` table for (symbol, interval) covering the requested window.
   - If the DB already contains the expected window up to the **last closed** candle → fetch only the latest 2 candles (last closed + open) from provider.
   - Otherwise → fetch the full window from provider REST (`/api/v3/klines`, max 1000), **upsert closed candles only**.
   - The open (current) candle is never stored.
3. Browser emits `kline:subscribe {symbol, interval}` → joins room `kline:BTCUSDT:1h` → `SubscriptionManager` ref-count 0→1 → provider `SUBSCRIBE btcusdt@kline_1h`.
4. Upstream kline event → emit `kline:update` to the room; when `isClosed` → also upsert into `candles`.
5. Switching symbol/timeframe: client emits `kline:unsubscribe` for the old pair before subscribing the new one. Room empty for 5 s → upstream `UNSUBSCRIBE`.
6. Frontend: `series.setData()` on load, `series.update()` on each `kline:update`; indicators recomputed for the last candle only (incremental) or fully on load.

### 3.3 Alert → notification
```mermaid
sequenceDiagram
  participant P as Provider (ticker)
  participant W as AlertWorker
  participant D as PostgreSQL
  participant N as NotificationService
  participant G as Gateway (room user:{id})
  P->>W: ticker {symbol, lastPrice}
  W->>W: match ACTIVE alerts for symbol (ABOVE: p ≥ target, BELOW: p ≤ target)
  W->>D: TX: UPDATE alerts SET status=TRIGGERED … WHERE id=? AND status=ACTIVE  (rowcount must be 1)<br/>INSERT notifications (type=ALERT_TRIGGERED, payload)
  W->>W: remove alert from index
  W->>N: dispatch(notification)
  N->>G: InAppChannel → emit notification:new to user:{id}
  Note over G: offline user → nothing emitted; unread row waits in DB
```

### 3.4 Session restore & login
App start → `POST /api/v1/auth/refresh` (cookie) → access token in memory → `GET /api/v1/users/me` (profile + settings) → apply locale/theme/timezone → reconnect socket with token → `GET /notifications` (returns `unreadCount`) → if unread > 0 show summary toast (AC-NOTIF-04).
On every socket `connect` (first connect and every reconnect, including after login/token refresh) a logged-in client invalidates `['notifications']` and `['alerts']`; for unread notifications newer than the newest one already shown in this tab it shows the same toast as `notification:new` and updates the bell (first load in a tab only sets that baseline; the summary toast covers older unread ones).

### 3.5 Market-wide data (7b)
```mermaid
flowchart LR
  J["Job (@nestjs/schedule or POST /test/jobs/run)"] --> G["CallBudgetService (CoinGecko only)"]
  G --> P["Provider (real | mock)"]
  P --> DB[(Postgres cache tables)]
  J --> SR["SourceStatusRegistry"]
  DB --> S["Service (Catalog / Screener / Derivatives / Sentiment)"]
  TS["TickerStore (live Binance price, 24h %)"] --> S
  S --> R["REST /catalog /sentiment /derivatives /screener"]
```
1. A job runs on its schedule (or at boot when its data is older than its interval, or on demand through the test endpoint), asks the budget guard (CoinGecko), calls its provider and upserts the result into its cache table; the registry records success or the error code.
2. A REST request reads the cache (DB or memory) and, for coins that have a Binance pair, replaces price and 24h change with the `TickerStore` values (Binance is the source of truth for every pair price shown); nothing is fetched during the request.
3. The browser polls these endpoints every 60 s and overlays live ticks from the existing tickers store.
4. When a source fails: `stale` (cache exists, still served) or `unavailable` (no cache → `SOURCE_UNAVAILABLE`; the UI shows the translated "Temporarily unavailable" state for that section only).

### 3.6 Symbol page (7c)
```mermaid
flowchart LR
  UP["Binance !miniTicker@arr (the one existing upstream stream)"] --> BUS["PriceBus"]
  BUS --> TS["TickerStore (USDT)"]
  BUS --> AP["AllPairsStore (every quote asset, memory)"]
  K["MarketService / candle cache (spot klines, incl. 1w)"] --> SY["symbols/ module"]
  TS --> SY
  AP --> SY
  DB[(coin_catalog · coin_profiles · coin_market_cap_daily · derivatives_daily · liquidation_buckets)] --> SY
  SY --> R["REST /symbols/:symbol/*"]
  JP["Jobs: coin-profiles · coin-market-cap-history · derivatives-daily"] --> DB
```
1. `GET /symbols/:symbol/*` reads only the DB, memory stores or the candle cache; it never calls CoinGecko or Binance Futures. The three new jobs (budget guard for CoinGecko, source status as in 3.5) fill the tables.
2. `AllPairsStore` is fed by a second `PriceBus` event emitted from the same `!miniTicker@arr` message handler (no new connection, no extra polling); the non-USDT symbol list comes from the exchange-info response the `SymbolRegistry` already fetches.
3. Technicals use the single SPEC §4.2 implementation of `screener/rating.ts` (screener job: 1d × 1000; symbol page: 1000 klines of the chosen interval).
4. The page overlays live ticks from the `['tickers']` cache; derivatives, seasonals, technicals and project info are polled (≤ 60 s) and never block the header and chart.

### 3.7 News and AI enrichment (7d)
```mermaid
flowchart LR
  F["RSS / Atom feeds"] --> J1["job news-ingest (15 min)"]
  J1 --> DB[(news_articles · news_article_coins)]
  DB --> J4["job news-content (5 min): one page request per article → extract → sanitize"] --> DB
  DB --> J2["job ai-news-enrich (5 min)"] --> AI["AiService: budget → queue → LlmProvider → validate"]
  DB --> J3["job ai-embed (5 min)"] --> AI
  P[(coin_profiles)] --> J4["job ai-coin-translate (1 h)"] --> AI
  AI --> DB
  AI --> T[(coin_description_translations)]
  DB --> R["REST /news · /symbols/:symbol/profile"]
  T --> R
  Q["logged-in GET /news?q="] --> C[(ai_query_cache)]
  Q -. "only a query not in the cache" .-> AI
```
1. **Once-only rule:** every AI output is stored with the SHA-256 of the text it was made from and is recomputed only when that text changes. Page views read the DB; they never call the LLM. Exceptions: the query embedding of a logged-in user's search (cached), and `POST /news/:id/translate` (v0.7.5.3), an explicit click that translates an article at most once per full text (docs/AI.md §1, §5c).
2. The only AI call inside a request is the embedding of a logged-in user's search text that is not in `ai_query_cache` yet (budget, own rate limit, keyword fallback).
3. Every step degrades on its own: a failing feed does not stop the others; without a readable article page the source summary and the link are shown; without AI an article shows its source summary; without embeddings there is no "Related news" and search is by keyword.
4. `news-retention` (daily) deletes articles older than 180 days and cached queries older than 30 days.

### 3.8 Community (7e)
```mermaid
flowchart LR
  C["Chart: screenshot + chart state (memory only)"] --> N["/ideas/new"] --> P["POST /ideas (multipart)"]
  P --> V["image bytes + chart state checked"] --> DB[(ideas · idea_images · minds · comments)]
  DB --> R["REST /ideas /minds /users/:username (visibility.ts)"]
  DB --> J["job ai-moderate (2 min, ≤ 30 items, ≤ 10 per request)"] --> AI["AiService"] --> DB
  REP["POST /reports: 3 different users"] --> DB
  DB --> Q["admin queue /me/moderation"]
  E["comment · reply · like · follow · new idea · moderation"] --> NS["NotificationService (dedupe key)"] --> IO["notification:new"]
```
1. Content is **published at once** and moderated afterwards: by the AI (once per text hash), by reports and by an admin. Without AI it simply stays visible.
2. Who may see what (`PUBLISHED` · `HIDDEN` · `REMOVED` · `DELETED`) is decided in one file, `community/visibility.ts`; every list, detail, image, comment, like, report, search, profile and count uses it.
3. The snapshot is the only upload: type and size are read from its bytes, it is stored in Postgres and served only by `GET /ideas/:id/image`.
4. "Open this chart" (`/chart/<SYMBOL>?idea=<id>`) shows the chart state of the idea for this view only; the user's saved chart settings change only when the user changes a setting.
5. Followers are notified in the background after the idea is committed (≤ 1000). A row is sent to the sockets only if it was really inserted.

## 4. Real-time relay design (BinanceProvider)

| Concern | Design |
|---|---|
| Connection | One `ws` connection to `wss://data-stream.binance.vision/stream` (combined streams). Stream names lower-case: `btcusdt@kline_1h`, `!miniTicker@arr`. |
| Subscribe | Live `{"method":"SUBSCRIBE","params":[...],"id":n}` / `UNSUBSCRIBE`. Outgoing messages queued and sent ≤ 4 per second (Binance limit 5/s). Max 1024 streams/connection. |
| Limits | Each socket may hold at most **2** kline subscriptions; a further `kline:subscribe` gets ack error `SUBSCRIPTION_LIMIT_REACHED`. Global cap: at most **200** upstream kline streams; beyond that `kline:subscribe` gets `MARKET_DATA_UNAVAILABLE`. |
| Keep-alive | Respond to server ping frames (the `ws` library does this automatically). Watchdog: if no message for 30 s → force reconnect. |
| Lifetime | Binance closes connections after 24 h → proactively reconnect at 23 h. |
| Reconnect | Exponential backoff 1 s, 2 s, 4 s … max 30 s, ±20 % jitter; reset after 60 s healthy. On open: resubscribe every active stream + `!miniTicker@arr`. |
| Status | Provider emits `status: connected | reconnecting` → gateway emits `market:status` to all clients (AC-RT-06). |
| Gap recovery | After upstream reconnect, re-fetch latest 2 candles via REST for each active kline stream and emit them as `kline:update`. |
| Client side | Socket.IO client auto-reconnect (1 s → max 10 s). On reconnect: re-emit current subscriptions and refetch klines (AC-RT-05). UI banner from socket `disconnect`/`connect` events. The client also listens to window `offline`/`online`: on `offline` it shows the banner and calls `socket.disconnect()`; on `online` it calls `socket.connect()`. Server Socket.IO options: `pingInterval: 10000`, `pingTimeout: 5000`. On every `connect`, a logged-in client re-syncs notifications and alerts as in §3.4. |
| REST limits | Request weight budget well under 6000/min: tickers snapshot only at startup and every 5 min; exchangeInfo every 6 h; klines cached. HTTP 429/418 → back off and return `MARKET_DATA_UNAVAILABLE`. |

## 5. Alert worker design

| Aspect | Design |
|---|---|
| Location | Same Nest process as API (`AlertsModule`), starts on `onApplicationBootstrap`. Single instance assumed (ADR-06). |
| Index | `Map<symbol, Alert[]>` of ACTIVE alerts (small scale: linear scan per tick is fine). |
| Load | On boot (and on test endpoint "reload worker") load all ACTIVE alerts from DB. |
| Sync | `AlertsService.create/delete` updates the index synchronously after the DB write succeeds. |
| Trigger | Condition met → atomic conditional `UPDATE … WHERE status='ACTIVE'` + insert notification in **one transaction**; only if 1 row updated → dispatch. Guarantees one-shot even with bursts of ticks. |
| Concurrency | Per-symbol "in-flight" set so the same alert is not processed twice while its transaction runs. |
| Notification content | Structured, no sentences: `type: "ALERT_TRIGGERED"`, `payload: {alertId, symbol, condition, targetPrice, triggeredPrice}`. Frontend renders translated text. |
| Channels | `NotificationChannel { name; send(userId, notification): Promise<void> }`. `NotificationsModule` injects all channels via a multi-provider token `NOTIFICATION_CHANNELS`. Worker never knows channels. A failing channel is logged and does not roll back the trigger. |

## 6. Auth design

| Item | Design |
|---|---|
| Password | argon2id hash; never serialised (Prisma `select` excludes it; response DTOs whitelist fields). |
| Access token | JWT HS256, 15 min (`JWT_ACCESS_TTL_SECONDS`), claims `sub` (user id, integer), `role`. Stored **in memory only** on the client. Sent as `Authorization: Bearer`. |
| Refresh token | 32 random bytes (base64url), stored as SHA-256 hash in `refresh_tokens`, 7 days. Cookie `refresh_token`: httpOnly, `Secure` in prod, `SameSite=Lax`, `Path=/api/v1/auth`. **Rotated** on every refresh. Grace window: a token rotated less than 10 s ago that is presented again (e.g. two tabs refreshing at once) is not reuse — issue a new refresh + access token for that user without revoking others. After that window, reuse of a *rotated* token → revoke all tokens of that user; a token revoked by logout/change-password (never rotated) → `REFRESH_TOKEN_INVALID` only, nothing else revoked. Uses existing `revoked_at` / `replaced_by_id`; no schema change. |
| Client 401 handling | HTTP wrapper: on `UNAUTHENTICATED`/`TOKEN_EXPIRED` → single-flight `POST /auth/refresh` → retry once → else logout. |
| Change password | Revokes all refresh tokens except the current one (AC-PROF-04). |
| Socket auth | Handshake `auth: { token }` (optional). Valid → join `user:{id}`. Guests get public rooms only. After login/logout/refresh the client reconnects the socket with the new token. |
| Roles (7e) | `users.role` = `admin` (set by SQL, carried in the access token) opens `/api/v1/admin/*` (`AdminGuard`, else `FORBIDDEN`) and lets an admin see hidden and removed community content. |
| Rate limit | `@nestjs/throttler` on `POST /auth/login`, `/auth/register`, `/auth/demo` and `GET /auth/google/start`: one bucket, `LOGIN_RATE_LIMIT_PER_MINUTE` per IP → `RATE_LIMITED`. A separate `email` bucket (`EMAIL_RATE_LIMIT_PER_MINUTE`, default 5, own key prefix) covers `forgot-password`, `reset-password` and `verify-email`; it never shares counts with the login bucket. Phase 8: `GET /market/klines` has bucket `klines`, 120 per IP and minute. All per-IP buckets key on `req.ip`. |
| Client IP (Phase 8) | `TRUST_PROXY_HOPS=0` (local, tests): the socket address; `X-Forwarded-For` and `X-Real-IP` are ignored. `> 0` (Railway, 1): Express `trust proxy` as before **and** a valid `X-Real-IP` replaces `req.ip`. Why: Railway publishes no fixed hop count, so a hop count alone can leave every visitor behind one Railway address (one shared bucket); Railway's networking docs name `X-Real-IP` as the client address and its staff say the edge overwrites a caller's value. Only valid behind such an edge: do not set `> 0` behind a proxy that passes a client's `X-Real-IP` through. |
| HTTP hardening (Phase 8) | `helmet` in `configure-app.ts`. CSP: `default-src 'self'`; `script-src 'self'`; `style-src 'self' 'unsafe-inline'` (Lightweight Charts injects a `<style>`; `style=` attributes); `img-src 'self' data: blob: https:` (favicon; idea snapshots; article images from any publisher); `media-src 'self'` (hero video); `font-src 'self'`; `connect-src 'self'` (API + Socket.IO, same origin); `object-src`, `frame-ancestors` `'none'`; `base-uri`, `form-action` `'self'` (Google sign-in is a plain link and redirects, no form); `upgrade-insecure-requests` and HSTS in production only. The refresh cookie is `Secure` whenever `NODE_ENV=production`. |
| Google sign-in (7c2) | Server-side OAuth 2.0 authorization code + PKCE with an OpenID Connect ID token; only the backend talks to Google (through the `IdentityProvider` interface: `google`, `mock`, `off`); the browser only follows redirects. `start`: `state`, PKCE `code_verifier`, `nonce` (32 random bytes each) go into the signed cookie `oauth_google` (HMAC-SHA256 with `OAUTH_STATE_SECRET`, constant-time compare, httpOnly, `SameSite=Lax`, `Path=/api/v1/auth/google`, Max-Age 600, `Secure` when `COOKIE_SECURE`) → 302 to Google. `callback`: clear the cookie, check cookie + `state`, exchange the code at the token endpoint (10 s timeout), check the ID token payload (`iss`, `aud`, `exp`, `nonce`, `sub`; signature replaced by TLS to the token endpoint, ADR-18), require `email_verified`. Account resolution in one transaction: identity `(GOOGLE, sub)` → that user; else same email (trimmed, lower-cased) → link (when that account has a password, all its refresh tokens are revoked in the same transaction); else create a user without password. Then the normal refresh cookie and 302 to a validated relative `returnTo`. Errors are 302 `/login?error=<CODE>`; no token or code in any URL, log or body. Flow details: API.md §3.1.1. Phase 7c3: linking to an account whose email was never verified also clears its password and revokes its sessions (ADR-19). |
| Accounts without password (7c2) | `users.password_hash` is NULL for Google-only accounts. Password login for them → `INVALID_CREDENTIALS` identical to a wrong password, with one Argon2 verification against the dummy hash (same timing path as an unknown email). `POST /auth/set-password` (only while no password exists, else `PASSWORD_ALREADY_SET`) revokes all other refresh tokens; `POST /auth/change-password` before that → `PASSWORD_NOT_SET`. `UserMe` carries `hasPassword` and `identities`. |

| Account email (7c3) | `EmailProvider` interface in `modules/email/` (`brevo` through `POST https://api.brevo.com/v3/smtp/email` with `fetch`, `mock` with an in-memory outbox, `off`); Railway blocks outbound SMTP, Brevo's API is HTTPS. Sending never blocks or fails the triggering request (token row written in the request, send after the response) and counts against `EMAIL_DAILY_BUDGET` (`source_call_counters`, source `email`; `/health` `sources.email`). Tokens: 32 random bytes base64url, only the SHA-256 stored in `email_tokens`, `RESET_PASSWORD` 30 min / `VERIFY_EMAIL` 24 h, newest-only per user + purpose, consumed by one atomic `UPDATE … WHERE used_at IS NULL AND expires_at > now()` inside the transaction of its effect. Links carry the token in the URL fragment (`<APP_PUBLIC_URL>/reset-password#token=…`), never in a query string or log. Reset sets the password, verifies the email and revokes every session. Verification is soft: nothing is locked for unverified users, except posting ideas, minds, comments and reports since 7e (`EMAIL_NOT_VERIFIED`). Templates (vi/en by `settings.locale`) in `modules/email/templates.ts`. Details: API.md §3.1.2. |

## 7. Folder structure

```text
/                     root package.json (npm workspaces: backend, frontend, e2e), docker-compose.yml, .env.example, .github/workflows/ci.yml, CLAUDE.md, README.md
/backend
  prisma/             schema.prisma · migrations/ · seed.ts
  src/
    main.ts · app.module.ts
    config/           env schema validation (fail fast on missing vars)
    common/           envelope.interceptor · all-exceptions.filter · app-error.ts · error-codes.ts · decimal-to-number serializer · guards/ · decorators/
    prisma/           prisma.module · prisma.service
    modules/
      auth/           controller · service · password.service · refresh-token.service · dto/
      users/          controller (/users/me, settings) · service · dto/
      market/         controller · market.service · symbol-registry · ticker-store · candle-cache.service · subscription-manager · price-bus
        providers/    market-data-provider.interface.ts · binance/ (rest.client, ws.client, binance.provider) · mock/ (mock.provider, fixtures/)
      realtime/       realtime.gateway · realtime.service (emitToUser, emitToRoom)
      watchlist/      controller · service · dto/
      alerts/         controller · service · alert-worker.service · alert-index · dto/
      notifications/  controller · service · channels/ (notification-channel.interface.ts, in-app.channel.ts)
      health/         controller
      rate-limit/     throttler setup
      test-support/   controller (imported ONLY when ENABLE_TEST_ENDPOINTS=true AND every provider is mock)
      sources/        (7b, built) SourceStatusRegistry · CallBudgetService
      catalog/        (7b, built) providers coingecko | mock · symbol mapping (symbol-overrides.ts) · snapshots
      derivatives/    (7b, built) providers binance-futures | mock
      sentiment/      (7b, built) providers alternative-me | mock
      jobs/           (7b, built) @nestjs/schedule, one class per job
      screener/       (7b, built) indicators.ts · rating.ts · screener.service · (7f) screener-query.ts (backend port of the page's filter/sort vocabulary, proven equal by fixtures/screener-vocabulary.json) · screener-nl (POST /screener/parse)
      symbols/        (7c) overview · profile · market-cap history · technicals · seasonals · derivatives · pairs (AllPairsStore)
      news/           (7d) providers rss | web | mock · ingest · content (full text) · enrich · embed · news-vector.repository (pgvector SQL) · news.service/controller
      ai/             (7d) providers gemini | mock | off · ai.service (budgets, throttle, validation, health) · coin-translation.service · query-cache.repository · mock-chat (7f: deterministic function calling of the mock)
      assistant/      (7f) tools/ (declarations sent to the model, zod validation, the 8,000-char cap, assistant-tools.service: read-only tools over the services below + draft_alert) · loop, prompt, post-processing, conversations, confirm-alert · eval/ (cases + runner)
      community/      (7e) ideas · minds · comments · reactions (likes, follows) · votes · profiles · reports + admin queue · search · visibility · image-info · chart-state · moderation (job ai-moderate)
  test/               integration/*.int-spec.ts (real Postgres test DB) · helpers/
/frontend
  src/
    app/              router · providers
      shells/
        site/         SiteHeader · SiteShell · MegaMenu · MobileDrawer · SiteFooter
        chart/        DashboardLayout · SidePanel · BottomPanel · MobileTabBar · PulseBar · StatusBar · ChartHeader (compact) · mobile disclaimer line (`chart-disclaimer-mobile`)
    app/pages/        thin route components: home · chart · symbol · alerts · notifications · account · auth · static/ · errors/ · MarketsCryptoPage · ScreenerPage · HeatmapPage (7b) (the pages of news and community live in their feature folder)
    features/
      auth/ · account/ · market/ · chart/ · indicators/ (lib/: sma, rsi, macd — pure functions) · watchlist/ · alerts/ · notifications/ · symbol/ (7c: SymbolPage + Overview/Technicals/Seasonals/Pairs/Derivatives tabs, 7d: News tab; was coin/) · news/ (7d) · community/ (7e) · home/ · markets/ · screener/ · heatmap/ · sentiment/ · catalog/ (7b) (later features per phase)
    shared/
      api/            http client · envelope & error types · DTO types (mirror API.md)
      socket/         socket client · useSocketEvent · connection status
      i18n/           init · locales/vi.json · locales/en.json
      format/         formatPrice · formatPercent · formatCompact · formatDateTime (Intl, locale + timezone aware)
      theme/          tokens.css · ThemeProvider
      preferences/    guest (localStorage) ↔ account (API) sync
      search/         SearchDialog · search store (Ctrl+K)
      config/         social.ts (the owner's social links, the only place their URLs live)
      ui/             Button · Input · Select · Tabs · Toast · Badge · Modal · Spinner · EmptyState · Card · Pill · SectionHeader · Breadcrumb · CoinAvatar · Sparkline · SocialLinks · (7b) Gauge · DominanceBar · FilterChip · Dropdown · DataTable · SourceUnavailable · UpdatedAt
/e2e                  playwright.config.ts · fixtures/indicators.golden.json · helpers/ (mock control, login)
  tests/              core/ (auth, account, i18n, theme, ops) · market/ (market, realtime) · chart/ (chart, indicators, layout, ui chart-shell tests) · alerts/ (alerts, alerts-page, alerts-panel) · notifications/ (notifications, notifications-page) · watchlist/ · coin/ · site/ (nav, home, search, footer, static pages, routes, tokens) · markets/ (7b: overview, screener, heatmap, sources) · later symbol/ · news/ · community/ · ai/
/docs                 SPEC · ARCHITECTURE · API · DATABASE · PROGRESS · TRACEABILITY · PROMPTS · design/v1 (history) · design/v2 (approved mockups)
```

Layering (BE): controller (HTTP + DTO validation) → service (business rules, throws `AppError(code)`) → Prisma. No Prisma in controllers/gateways. Feature modules talk via exported services or PriceBus events only.

## 8. Test mode & MockProvider

| Item | Design |
|---|---|
| Activation | MockProvider: `MARKET_DATA_PROVIDER=mock`; the 7b mocks: `CATALOG_PROVIDER=mock`, `DERIVATIVES_PROVIDER=mock`, `SENTIMENT_PROVIDER=mock`; the 7d mocks: `LLM_PROVIDER=mock`, `NEWS_PROVIDER=mock`, `NEWS_FULLTEXT=mock` (docs/AI.md). Test endpoints only when `ENABLE_TEST_ENDPOINTS=true` **and** every provider is `mock` (same rule as API.md §3.8; never in production; app refuses to start if both `NODE_ENV=production` and this flag are true). |
| Symbols | `BTCUSDT, ETHUSDT, BNBUSDT, SOLUSDT, XRPUSDT, DOGEUSDT, ADAUSDT, LINKUSDT` + non-USDT `ETHBTC`, `BTCUSDC` (must be filtered out). |
| Candles | BTCUSDT 1h = committed fixture of 1000 real candles (`mock/fixtures/BTCUSDT-1h.json`), timestamps shifted so the last one is the current open candle. All others: seeded PRNG per (symbol, interval) → identical on every run. |
| Ticks | Static unless pushed (deterministic). `MOCK_AUTO_TICK=true` enables a random walk for offline manual dev. Heartbeat every 10 s keeps `lastMessageAt` fresh. |
| Control endpoints | `/api/v1/test/*`: reset DB + reseed + reset mock; push tick; close candle; simulate upstream disconnect; stats (upstream subscriptions, provider REST call counts); reload alert worker. Exact contracts in API.md. |
| Golden indicators | `e2e/fixtures/indicators.golden.json` generated once by a script from the BTCUSDT-1h fixture using an independent oracle library (`technicalindicators`, devDependency only), never from app code. |
| 7b mocks and fixtures | `catalog`, `derivatives`, `sentiment` each have `providers/mock/` with JSON fixtures in `providers/mock/fixtures/` (CoinGecko global, ≥ 60 markets coins incl. the 8 mock pairs + USDT/USDC + coins without a Binance pair, categories, trending incl. a coin without a pair, 60 days of Fear & Greed, futures premiumIndex/tickers/open interest/long-short, `market-snapshots` covering 35 days at 30 min). Mock 1d klines are independent of the calendar day (deterministic RSI) with ≥ 200 candles per pair. A mock throws `HTTP_503` while `POST /test/sources/state` says `failing`. Jobs are off in e2e (`JOBS_ENABLED=false`); tests run one job on demand with `POST /test/jobs/run`. |
| E2E run | Playwright `webServer` first runs `prisma migrate deploy` against the test `DATABASE_URL`, then builds frontend, starts backend on port 3100 with `NODE_ENV=test`, mock provider, test DB, `SERVE_FRONTEND=true`. `workers: 1`; each test calls reset first. |

## 9. Testing & CI

| Layer | Tool | Scope |
|---|---|---|
| BE unit | Jest | services, alert matching, candle-cache window logic, error mapping |
| BE integration | Jest + supertest + **real Postgres** (`crypto_alert_test`; the script runs `prisma migrate deploy` on it first) | auth (register/login/refresh rotation/reuse/change password), watchlist, alerts + worker trigger + notification |
| FE unit | Vitest + Testing Library | indicator lib vs oracle, formatters, i18n key parity (vi.json keys = en.json keys) |
| Lint | ESLint + `eslint-plugin-i18next` (`no-literal-string` in JSX) + Prettier | both sides |
| E2E | Playwright (Chromium) | one test per AC ID |
| CI | GitHub Actions on every push/PR, workflow `CI`, two jobs (Phase 8), each `timeout-minutes: 30` with its own Postgres service (`ghcr.io/lehoangchien/pgvector:pg16`, our copy of `pgvector/pgvector:pg16`, pulled with the run's `GITHUB_TOKEN`, permissions `contents: read` + `packages: read`; the workflow `Mirror database image` refreshes the copy monthly, on demand and when its file changes, from `mirror.gcr.io` or else Docker Hub, so CI pulls nothing from Docker Hub; local `docker compose` still uses the Docker Hub image): **`check`** = `npm ci` → `prisma migrate deploy` → secrets → typecheck → lint → unit → integration → assistant eval (mock) → build → the demo password is not in the bundle; **`e2e`** = 2 shards (`playwright test --shard=i/2`, `workers: 1`) inside `mcr.microsoft.com/playwright:v<installed @playwright/test>-noble` (browser and system packages come with the image), one report artifact per shard. `concurrency: { group: ci-${{ github.ref }}, cancel-in-progress: true }`; npm cache from `actions/setup-node`. The image tag must be changed together with `@playwright/test`. |

## 10. Deployment

| Item | Choice |
|---|---|
| Host | Railway, region **Singapore** (`asia-southeast1`), Hobby plan. One web service + Railway PostgreSQL in the same region. Binance returns HTTP 451 for US IPs → never deploy to a US region. |
| Topology | Same origin: NestJS serves `/api/v1/*`, `/socket.io/*` and the built SPA (Express static middleware + SPA fallback to `index.html` in `backend/src/configure-app.ts`; `/api` and `/socket.io` excluded). No CORS and simple cookies in prod. Dev: Vite proxies `/api` and `/socket.io` to the backend. |
| Start | Root `npm start` = `cd backend && npx prisma migrate deploy && node dist/main.js` (Railpack runs root `npm run build` then `npm start`). Healthcheck `GET /api/v1/health` and restart policy On Failure ×5 are set in Railway service settings (dashboard). No railway.json/railway.toml: Railway Config as Code is deprecated (cutoff 2026-12-01). |
| Deploy method | Railway GitHub autodeploy from `main` (Wait for CI on, all GitHub Actions on the commit must pass: the `CI` workflow run succeeds only when the `check` job and both `e2e` shards succeed). Fallback: `railway up --ci -s web` from a clean `main`, only on the owner's request. The owner connects the service to the GitHub repo in the Railway UI (Service → Settings → Source → connect repo, branch `main`, enable "Wait for CI"). "Wait for CI" waits for every GitHub workflow run on the deployed commit, including "Mirror database image". That workflow runs on `main` only when its own file changes, monthly, and by hand (`workflow_dispatch` from another branch does nothing). A red mirror run therefore blocks that deploy: re-run the mirror workflow; CI keeps using the previous GHCR tag meanwhile. |
| Seed | Production never runs `db:seed`. The demo account comes from `DEMO_ACCOUNT=on` (Phase 8 decision §1); community samples from `COMMUNITY_SAMPLES` (`load`/`remove`). `db:seed` is for local and test databases only. |
| Binance check (Phase 0) | `/api/v1/health` reports provider connected + recent `lastMessageAt`; if not → region is wrong. |
| Fallback | Render, Singapore region (free tier sleeps after 15 min idle → worker paused; demo only). |

### 10.1 Environment variables (documented in `.env.example`)

| Var | Example / default | Notes |
|---|---|---|
| `NODE_ENV` | `development` | `development` \| `test` \| `production` |
| `PORT` | `3000` | e2e uses 3100 |
| `DATABASE_URL` | `postgresql://app:app@localhost:5432/crypto_alert` | test: `…/crypto_alert_test` |
| `JWT_ACCESS_SECRET` | *(32+ random chars)* | required |
| `JWT_ACCESS_TTL_SECONDS` | `900` | e2e: `5` for AC-AUTH-06 |
| `REFRESH_TOKEN_TTL_DAYS` | `7` | |
| `COOKIE_SECURE` | `false` | `true` in prod |
| `MARKET_DATA_PROVIDER` | `binance` | `binance` \| `mock` |
| `BINANCE_REST_BASE_URL` | `https://data-api.binance.vision` | |
| `BINANCE_WS_BASE_URL` | `wss://data-stream.binance.vision` | |
| `MOCK_AUTO_TICK` | `false` | |
| `CATALOG_PROVIDER` | `coingecko` | `coingecko` \| `mock` |
| `COINGECKO_API_KEY` | *(empty)* | CoinGecko Demo key; empty with `CATALOG_PROVIDER=coingecko` → source status `unconfigured` + one warning log, never a crash. Never commit or log it |
| `COINGECKO_BASE_URL` | `https://api.coingecko.com/api/v3` | |
| `COINGECKO_DAILY_CALL_BUDGET` | `300` | Max CoinGecko calls per UTC day (guard in DB); plan ≈ 250/day after 7c (248) |
| `DERIVATIVES_PROVIDER` | `binance-futures` | `binance-futures` \| `mock` |
| `BINANCE_FUTURES_REST_BASE_URL` | `https://fapi.binance.com` | |
| `BINANCE_FUTURES_WS_BASE_URL` | `wss://fstream.binance.com` | |
| `SENTIMENT_PROVIDER` | `alternative-me` | `alternative-me` \| `mock` |
| `AUTH_GOOGLE_PROVIDER` | `off` | `google` \| `mock` \| `off`; `mock` in tests/CI (and required for test endpoints, API.md §3.8); the app refuses `mock` when `NODE_ENV=production` |
| `GOOGLE_CLIENT_ID` | *(empty)* | Google OAuth web client id; with `google`, an empty id/secret/redirect means "off" + one warning log |
| `GOOGLE_CLIENT_SECRET` | *(empty)* | Never commit, print or log it |
| `GOOGLE_REDIRECT_URI` | *(empty)* | local `http://localhost:5173/api/v1/auth/google/callback`; production `https://web-production-49fda79f.up.railway.app/api/v1/auth/google/callback` (both registered in Google Cloud Console) |
| `OAUTH_STATE_SECRET` | *(empty)* | 32+ random chars; required when `AUTH_GOOGLE_PROVIDER` is not `off`; signs the `oauth_google` cookie. Never commit or log it |
| `EMAIL_PROVIDER` | `off` | `brevo` \| `mock` \| `off`; `mock` in tests/CI (and required for test endpoints, API.md §3.8); the app refuses `mock` when `NODE_ENV=production`; `brevo` with an empty key / from / url means `off` + one warning log |
| `BREVO_API_KEY` | *(empty)* | Brevo API key (transactional email). Never commit, print or log it |
| `EMAIL_FROM` | *(empty)* | Sender address verified in Brevo |
| `EMAIL_FROM_NAME` | `Crypto Alert` | Sender name |
| `APP_PUBLIC_URL` | *(empty)* | Origin used in email links and in the `User-Agent` of the RSS requests, no trailing slash: local `http://localhost:5173`, production `https://web-production-49fda79f.up.railway.app` |
| `EMAIL_DAILY_BUDGET` | `250` | Max account emails per UTC day (Brevo free tier: 300/day) |
| `EMAIL_RATE_LIMIT_PER_MINUTE` | `5` | Bucket `email` per IP (forgot / reset / verify); e2e: `5` |
| `LLM_PROVIDER` | `off` | `gemini` \| `mock` \| `off`; `mock` in tests/CI (and required for test endpoints, API.md §3.8); the app refuses `mock` when `NODE_ENV=production`; `gemini` with an empty key means `off` + one warning log |
| `GEMINI_API_KEY` | *(empty)* | Google AI Studio key. Never commit, print or log it |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Generation model; fallback `gemini-3.1-flash-lite` (same free quota, docs/AI.md) |
| `GEMINI_EMBED_MODEL` | `gemini-embedding-001` | Embedding model, 768 dimensions; changing it needs the stored vectors cleared (DATABASE.md §3.8) |
| `AI_BUDGET_NEWS_ENRICH` | `200` | Generation requests per UTC day for news cards |
| `AI_BUDGET_COIN_TRANSLATE` | `0` | Generation requests per UTC day for coin descriptions. Default 0 since 7e = switched off (a budget of 0 disables its task, for every AI budget; docs/AI.md §3) |
| `AI_BUDGET_MODERATE` | `100` | Generation requests per UTC day for the moderation of community content (7e) |
| `AI_BUDGET_EMBED` | `500` | Article texts embedded per UTC day |
| `AI_BUDGET_SEARCH` | `200` | Search texts embedded per UTC day |
| `AI_BUDGET_NEWS_TRANSLATE` | `60` | Generation requests per UTC day for article translations on demand (`POST /news/:id/translate`, one request per chunk of ≤ 6,000 characters; 0 = no translate button) — v0.7.5.3 |
| `AI_BUDGET_ASSISTANT` | `120` | Assistant model rounds per UTC day (`llm:assistant`; one message uses 1–4 rounds, each reserved before it is sent; 0 = assistant off, `ASSISTANT_OFF`) — 7f |
| `AI_BUDGET_SCREENER_NL` | `40` | Screener text-filter requests per UTC day (`llm:screener-nl`, cache misses of `POST /screener/parse` only; 0 = field off) — 7f |
| `AI_MIN_INTERVAL_MS` | `4500` | Minimum time between two generation requests (process-wide); tests/CI: `0` |
| `AI_EMBED_MIN_INTERVAL_MS` | `1000` | Minimum time between two embedding requests; tests/CI: `0` |
| `NEWS_PROVIDER` | `rss` | `rss` \| `mock`; `mock` in tests/CI; refused when `NODE_ENV=production` |
| `NEWS_FULLTEXT` | `on` | `on` \| `off` \| `mock`. `off` = article pages are not fetched and stored full text is not served; `mock` (fixture pages) in tests/CI, refused when `NODE_ENV=production` |
| `JOBS_ENABLED` | `true` | `false` in e2e and CI
| `ENABLE_TEST_ENDPOINTS` | `false` | `true` only in e2e |
| `LOGIN_RATE_LIMIT_PER_MINUTE` | `10` | e2e: `5` |
| `TRUST_PROXY_HOPS` | `0` | Express `trust proxy` hops; `1` on Railway; `0` = never trust `X-Forwarded-For`; `> 0` also takes the client IP from `X-Real-IP` (§6) |
| `SERVE_FRONTEND` | `false` | `true` in prod and e2e |
| `FRONTEND_DIST_PATH` | `../frontend/dist` | |
| `LOG_LEVEL` | `info` | |
| `COMMUNITY_SAMPLES` | `off` | `off` \| `load` \| `remove`: sample community content (reviews/community-samples.decision.md), applied once in the background after `listen`, never blocks or fails the start (errors logged with a code only). `load` is idempotent (nothing happens when the sample users exist); `remove` deletes the sample users and everything CASCADE attaches to them. Production: set `load` for one deploy, then back to `off` |
| `VITE_API_BASE_URL` (FE) | `/api/v1` | |
| `DEMO_ACCOUNT` | `off` | `off` \| `on` (Phase 8, ADR-24): `on` creates/restores the public demo account after start (in the background) and daily at 00:00 UTC. Production: `on` |
| `RAILWAY_GIT_COMMIT_SHA` | (unset) | Set by Railway, not by us; `/health` `commit` = its first 7 characters |

## 11. UI guidelines

Visual reference: the approved mockups `docs/design/v2/*.png` (layout, hierarchy, density, colors); the v1 files in `docs/design/v1/` are history. Numbers, names and texts in the mockups are samples; names/logos are not used. Every visual value comes from a token (CSS variable) — no raw hex/px in components (Tailwind v4 `@theme` maps tokens to utilities). A future redesign = change token values + component styles only.

### 11.1 Layout per page

| Page | Desktop (≥ 1024 px) | Mobile (< 1024 px) |
|---|---|---|
| Site header (site pages, 72 px) | Logo → `/` · search button (Ctrl+K) · menus Products (2 columns) / Markets (1 column) / Community (1 column, 7e) / News (1 column, 7d) with mega-menu panels · (spacer) · one language toggle · **Trợ lý AI** button (7f: opens the assistant dock; a guest goes to `/login` and comes back; text from 1280 px, icon below) · bell · avatar menu (7e: My profile, My ideas, Moderation for admins; Account, Settings, Theme, Logout) or Settings icon + Login/Register. No theme toggle (the chart header keeps one) | Menu button opens a drawer (it also lists Trợ lý AI); bell + avatar stay |
| `/chart/:symbol` (former `/trade`, 04-chart.png; chart shell: compact header, pulse bar, 3 columns, bottom panel, status bar with disclaimer) | Compact chart header 44–56 (with the Trợ lý AI button, 7f) · market pulse bar 32 · 3 columns: **Market list** (default 240 px; search, All/Watchlist tabs, two-line rows 48 px) · **Chart flex** (header with avatar, pair, name, last price 24 px and 24h stats → toolbar 40 px: timeframes, chart type, Indicators, screenshot, maximize → price pane with volume overlay → RSI pane → MACD pane) · **Right panel** (default 320 px) tabs *Watchlist / Alerts*; left and right columns are resizable (left 180–480, right 260–520) and collapsible to a ≤ 24 px rail, state in localStorage `crypto-alert.layout` · status bar 28 (with disclaimer; no site footer) | Bottom tab bar *Markets / Chart / Watchlist / Alerts* (56 px); one panel at a time; chart fills height; no pulse bar, no resize handles |
| `/symbols/:symbol[/technicals\|/seasonals\|/pairs\|/derivatives\|/community\|/news]` (Phase 7c, 03-symbol-overview.png; `/coin/:symbol` redirects here) | Breadcrumb · header (avatar + rank badge, name, pair line, large price, 24h change, updated-at, Watchlist / Create alert / Open Supercharts) · tabs Overview / Technicals / Seasonals / Pairs / Derivatives / Community (7e) / News (7d) · overview: price \| market-cap chart with range buttons showing %, key stats + project info, technicals gauges, open-interest + liquidation cards, seasonals table, FAQ · right sidebar: watchlist mini list, volume vs 30-day average. Overview section "Latest news" (3 items, 7d). 7e: overview section "Latest ideas" (3 cards), sidebar card "Community sentiment" (Bull / Bear vote). AI sections arrive in 7f (absent, no placeholders) | Single column; tabs scroll inside their bar; sidebar below the main column; tables scroll inside their container |
| `/alerts` (Phase 6b) | Table of all alerts, Status filter + symbol search, New alert button (AC-ALERT-12); see the PDFs in docs/design/v1/ (reviews/phase-6b-design.decision.md §1) | Full width |
| `/notifications` (Phase 6b) | Latest 100 notifications, All/Unread filter, mark all as read (AC-NOTIF-06); see the PDFs in docs/design/v1/ (reviews/phase-6b-design.decision.md §1) | Full width |
| `/chart/:symbol` bottom panel (Phase 6b) | Tabs Active alerts / Triggered / Notifications under the chart (AC-ALERT-11); see the PDFs in docs/design/v1/ (reviews/phase-6b-design.decision.md §1) | Not shown |
| `/login`, `/register` | One horizontally centered group (max 1120 px, 80 px gap): brand card (radius 16, `surface`, 1 px border, padding 40) on the left + form 440 px on the right, both vertically centered under the header (AC-UI-10, reviews/phase-7b-market-data.decision.md §7.5) | Form only, 16 px margin |
| `/account` | Single column 640 px: Profile · Change password · Email verification · Linked identities · link to `/settings` | Full width |
| `/settings` (Phase 7c4) | Breadcrumb, `h1`, left section nav (Display · Language and region · Chart · Public profile (7e, logged in) · Account) + section cards (border, radius 8, no shadow): font size + live preview, theme (light / dark / system), reduce motion, language, timezone, number format, default timeframe; saved immediately | Nav stacks above the cards |
| `/watchlist` (Phase 7c4, protected) | Table: pair, last price, 24h %, 24h volume (live), star removes; empty state links to `/markets/crypto` | Full width |
| 404 | Centered message + Home button | same |
| Site footer (site pages) | Brand column: official title (`footer-title`), course line (`footer-course`), disclaimer (`footer-disclaimer`), data attribution, © year · link columns (`footer-col-*`), every link opens an existing page (docs/design/v2/01-home.png). No close button | Columns stack |
| `/` home v2 (01-home.png) | Full-screen hero (headline + Open Supercharts / View markets over the NASA Black Marble video; poster only with reduce motion; search stays in the header), Market summary cards with sparklines, total market cap card + Fear & Greed gauge + dominance bar, Movers tabs Gainers / Losers / Trending (AC-SITE-01, AC-OVW-07), "Latest news" with 6 items below the market summary (7d). 7e: "Community ideas" with 6 cards | Single column |
| `/markets/crypto` (02-markets-crypto.png) | Breadcrumb, "Overview" title with dropdown (Crypto overview / Screener / Heatmap), summary chips, global market cap + volume chart, stablecoin / dominance / derivatives cards, top-10 ranking, gainers / losers, collections, breakdown + Fear & Greed charts, site footer (AC-OVW-01…06). No ideas / news sections yet | Single column |
| `/screener` (10-screener.png) | Title dropdown (presets), filter chips, 5 tabs, sortable table with sticky Coin column, result count (AC-SCR-01…04). Text-filter field "Mô tả bộ lọc bằng lời" above the chips (7f, AC-ASST-05; a guest sees it disabled with a login link) | Table scrolls inside its container, page does not scroll horizontally |
| `/assistant` (Phase 7f, protected, 12-ai-assistant.png) | Left column: conversation list (newest first, "+ Mới"; ≤ 50 per user) · right: the chat with the same messages, tool chips, source list, screen card and alert confirm card as the dock; `?c=<id>` opens one conversation | The conversation list is a drawer (< 768 px) |
| Assistant dock (Phase 7f, any page for a logged-in user) | 440 px panel over the right side of the page, opened by the Trợ lý AI button, closed by ✕ or Escape; chat only, chip "Đang xem <pair>" on pair pages, "Mở rộng" goes to `/assistant` | Full-screen sheet (< 768 px) |
| `/heatmap` (11-heatmap.png) | Title, Size / Color / Group dropdowns, legend, squarified treemap of the top 50 coins (AC-HEAT-01…02) | Treemap fills the width |
| `/news` (Phase 7d) | Title, search box, filters (coin, sentiment, source), text list (source · time, headline, original title in vi, summary with the "AI" label, sentiment text badge in neutral tokens, coin chips), "Load more"; state in the URL. No images, no publisher logos | Single column, filters wrap |
| `/news/:id` (Phase 7d) | With full text: breadcrumb News › source, headline, original title, source · time · sentiment, AI summary box with key points, coin chips, the article (18 px, line height 1.75, ≤ 45 rem), attribution + secondary link, related news. Without: source summary, AI summary, coin chips, primary "Read the original ↗", related news. `noindex` | Single column |
| `/ideas` (Phase 7e) | Title, tabs Latest / Popular / Following (logged in), coin filter, state in the URL; cards in 3 columns (≥ 1280), 2 (≥ 768): snapshot 16:9, title, coin chip, direction badge (Long/Short use the up/down tokens), author, time, like and comment counts; "Load more" | 1 column |
| `/ideas/:id` (Phase 7e) | Breadcrumb Ideas › SYMBOL, title, author row with Follow, symbol · interval · direction, large snapshot, primary "Open this chart", text, like, "⋯" menu, comments (one reply level). Status banner for the author and admins | Single column |
| `/ideas/new` (Phase 7e, protected) | Preview of the snapshot, symbol · interval, title, direction, text with counters, "Publish"; without a snapshot: text + button to the chart | Single column |
| `/minds`, `/minds/:id` (Phase 7e) | Composer (coin + text), tabs Latest / Following, coin filter; each mind with like and inline comments. `/minds/:id` = one mind with its comments (target of notifications) | Single column |
| `/u/:username` (Phase 7e) | Avatar with initials, name, @username, bio, joined month, counts, Follow; tabs Ideas / Minds / Followers / Following in the URL | Single column |
| `/me/ideas`, `/me/moderation` (Phase 7e, protected / admin) | Own ideas and minds with a status badge, edit, delete · moderation queue with text, reports, AI categories, Restore / Remove | Single column |
| Static pages | Breadcrumb, `h1`, translated body, site footer; `/status` live health (AC-SITE-03) | Single column |

### 11.2 Color tokens

| Token | Dark (default) | Light | Use |
|---|---|---|---|
| `--color-bg` | `#000000` | `#F7F8FA` | page background, chart background |
| `--color-surface` | `#0F0F0F` | `#FFFFFF` | header, panels, side columns, status bar |
| `--color-surface-2` | `#1A1A1A` | `#F0F2F5` | inputs, search box, badges, selected row |
| `--color-surface-3` | `#242424` | `#E6E9EE` | hover, active timeframe chip, avatar |
| `--color-border` | `#2A2A2A` | `#DDE1E6` | all 1 px dividers |
| `--color-text` | `#E6E6E6` | `#12161C` | primary text, numbers |
| `--color-text-muted` | `#A3A3A3` | `#5B6472` | secondary text, inactive tabs/buttons |
| `--color-text-faint` | `#858585` | `#5F6877` | labels, column headers, placeholders, `/USDT` suffix |
| `--color-accent` | `#3B82F6` | `#2563EB` | active tab underline, primary buttons, links, focus ring, "connected" dot, info/success toasts, line/area series |
| `--color-danger` | `#F97316` | `#C2410C` | errors, destructive buttons (**orange — red is reserved for price down**) |
| `--color-warning` | `#F59E0B` | `#B35309` | "Reconnecting…", "Market data delayed" |
| `--color-up` | `#37C99A` | `#086C5E` | price up, bullish candle, MACD hist ≥ 0 |
| `--color-down` | `#EF7381` | `#B42828` | price down, bearish candle, MACD hist < 0 |
| `--color-up-soft` / `--color-down-soft` | up / down at 15 % opacity | same | flash, volume bars (40 %), area fill |
| `--color-accent-soft` / `--color-accent-clear` | accent at 25 % / 0 % | same | area-series fill (top / bottom) |
| `--color-up-volume` / `--color-down-volume` | up / down at 40 % | same | volume bars |
| `--color-chart-grid` | `#1C1C1C` | `#EEF0F3` | chart grid |
| `--color-chart-crosshair` | `#5B6472` | `#9AA3AF` | crosshair |
| `--color-ind-1/2/3` | `#F59E0B` / `#A855F7` / `#38BDF8` | `#D97706` / `#9333EA` / `#0284C7` | MA lines 1–3 |
| `--color-ind-rsi` | `#A855F7` | `#9333EA` | RSI line |
| `--color-heat-down-3` / `-2` / `-1` | `#B02A37` / `#7A2530` / `#4A2429` | `#F28B96` / `#F6B1B8` / `#FBD9DC` | heatmap tiles, 24h/7d change ≤ −5 / (−5, −2] / (−2, −0.1] % (AC-HEAT-01); label text = `--color-text` (≥ 4.5:1) |
| `--color-heat-neutral` | `#2A2A2A` | `#E6E9EE` | heatmap tiles with change in (−0.1, 0.1) % |
| `--color-heat-up-1` / `-2` / `-3` | `#1F4D3E` / `#1F6B54` / `#17725A` | `#CDEFE5` / `#9BDCC8` / `#6CC8AA` | heatmap tiles, change in [0.1, 2) / [2, 5) / ≥ 5 % |
| `--color-ind-macd` / `--color-ind-signal` | `#3B82F6` / `#F97316` | `#2563EB` / `#EA580C` | MACD / signal |

Rule: **green/red only for price direction** (text, candles, MACD histogram, volume bars, flash). Active tabs, primary buttons and "connected" status use `--color-accent` or neutral text, never green. Chart reads tokens via `getComputedStyle` and calls `chart.applyOptions()` on theme change. Lightweight Charts `layout.attributionLogo` stays `true`. Light values were kept from v0.6 (all text/background pairs ≥ 4.5:1); dark values follow reviews/phase-7a-foundation.decision.md §3.3 (`--color-text-faint` `#858585` ≥ 4.5:1 on surface-2); AC-SITE-05 tests the contrast.

### 11.3 Typography, spacing, shape

| Item | Value |
|---|---|
| Fonts | **Inter** (self-hosted `@fontsource/inter`) for UI text; **Roboto Mono** (self-hosted `@fontsource/roboto-mono` 400/500, OFL) for every number (prices, changes, volumes, times, legends, chart scales via `layout.fontFamily`); fallback `system-ui, sans-serif` / `monospace` |
| Sizes (rem since 7c4; root = 14 / **16** / 18 / 20 px for Settings font size `sm` / `md` / `lg` / `xl`) | Site at `md`: meta 14 · row 15 · body 16 · section title 32 · page title 40 · menu label 17 · menu description 15 · card title 19 · card price 22. Chart shell at `md` (denser): meta 12 · row 14 · body 14. Tokens: `--text-*` in rem; `html[data-font-size]` sets the root; no hard-coded px text. Hero headline `clamp(2.5rem, 6vw, 5.25rem)` |
| Weights | 400 body · 500 labels/buttons · 600 headings, price |
| Spacing scale | 4 · 8 · 12 · 16 · 24 · 32 px (`--space-1…6`) |
| Radius | chip 4 · button/input 6 · card/menu/dialog 8 px; only avatars, switches, status/unread dots, count badges and thin progress/dominance bars (indicators, not containers) are fully round; buttons, chips, tabs, inputs and cards stay at their tokens (7c4 review ruling 10) |
| Fixed heights | chart header 48 (token `--spacing-header`, within 44–56) · site header 72 (`--spacing-site-header`, 4.5rem) · market pulse bar 32 · chart toolbar 40 · status bar 28 · market row 48 (two lines) · mobile tab bar 56 |
| Structure | Panels separated by 1 px `--color-border` lines, no gaps, no card shadows |
| Shadows | Two levels only: none (cards use a 1 px border) and `--shadow-popover` for menus, popovers, dialogs, toasts (dark theme: `--color-surface-2` + border `#333333`) |
| Motion | Tokens: hover colour/border 120 ms · menu/popover open opacity + 4 px slide 140 ms ease-out · dialog opacity + scale .98→1 160 ms · toast slide-up 160 ms · skeleton shimmer 1.2 s. Forbidden: hover lift, bounce, glow, gradient washes, page transitions. Price flash stays an instant 600 ms colour change. `html[data-reduce-motion="true"]` (switch **or** OS `prefers-reduced-motion`) sets every duration to 0 and stops the shimmer and the hero video |
| Site pages | Container max 1280 px (+32 px side padding; token `--container-site` → `max-w-site`); hub title 56–64 px / 800; page/static title 40 px (`--text-page-title`); breadcrumb 15 px / weight 500 / 20 px gap below (`--text-breadcrumb`, `--font-weight-breadcrumb`, `--spacing-breadcrumb-gap`); footer columns utility `grid-cols-footer`; main + side column utility `grid-cols-main-side` (side width token `--spacing-side-column` = 21rem; home overview and `/markets/crypto`); dialog max height `--spacing-dialog` (70vh → `max-h-dialog`); assistant dock width `--spacing-dock` (440 px → `w-dock`, Phase 7f; a full-screen sheet below 768 px); section title 32 px / 700 with a `›` link (sizes: Sizes row); cards radius 8 px (Radius row) with 1 px border, no shadow; pill tabs (active = filled); spacing between sections 48–56 px. Chart shell keeps the dense 6a values |
| Focus | 2 px `--color-accent` outline, offset 2 px |
| Empty/loading | Skeleton rows for lists, spinner for chart, translated empty states with an action button |

## 12. Decision records

| ID | Decision | Reason | Consequence |
|---|---|---|---|
| ADR-01 | **NestJS** instead of Express (report said Express, "subject to change") | Modules/DI/guards/pipes give Claude Code a fixed structure; built-in Socket.IO gateway, throttler, static file serving | Slightly more boilerplate |
| ADR-02 | **Socket.IO** to browsers; raw `ws` to Binance | Rooms, auto-reconnect, auth handshake out of the box | Browser can't use plain WS clients (fine) |
| ADR-03 | **INTEGER autoincrement IDs**, not BigInt | BigInt serialises as string → FE/BE type mismatch | Max ~2.1 billion rows per table (enough) |
| ADR-04 | Prices as **Decimal in DB, number in JSON** | Exact storage; simple FE types | Global serializer converts `Prisma.Decimal` → `number` |
| ADR-05 | **binance.vision** market-data endpoints, **Singapore** hosting | No API key; Binance blocks US IPs (HTTP 451) | Deployment region is a hard constraint |
| ADR-06 | Single process, **in-process worker**, no Redis/queue | Small scale, simpler deploy | Horizontal scaling later needs Redis adapter + separate worker |
| ADR-07 | **i18n via error codes**; react-i18next; vi default | Backend language-agnostic; adding a locale = add one JSON file | Every UI string needs a key (lint-enforced) |
| ADR-08 | **No Figma first**; design tokens | Time; redesign possible later | Tokens must be respected strictly |
| ADR-09 | **Indicators on the frontend** (pure TS functions) | No server load; instant period changes | 1000-candle window limits MA ≤ 200 |
| ADR-10 | **Same-origin deploy** (backend serves SPA) | One service, no CORS, simple cookies | Frontend redeploys with backend |
| ADR-11 | Access JWT in memory + rotating refresh cookie (hashed in DB) | XSS can't read refresh token; sessions revocable | Session restore needs `/auth/refresh` on app start |
| ADR-12 | **MockProvider + test endpoints** | Deterministic e2e for live-data features | Test endpoints must be impossible to enable in prod |
| ADR-13 | **Git workflow**: public GitHub repo (owner decision: unlimited free CI minutes); `main` always working; one branch `phase-N-<name>` per phase, merged `--no-ff` only after CI green + review PASS, tagged `v0.N` (`v1.0` final); Conventional Commits; no force-push / history rewrite / branch or tag deletion; secrets check before every commit | Solo beginner needs safe, reversible steps and clear restore points | Undo is always `git revert` or a new branch (see ROLLBACK PROMPT) |
| ADR-14 | 2026-11-26 · UI redesign + pages per `reviews/ui-polish.decision.md` (owner request) | Owner's mockup; v0.6 UI judged too plain | Phases 6a (redesign) and 6b (pages) before Phase 7; tokens in §11.2/§11.3 replace the v0.6 values |
| ADR-15 | 2026-11-28 · TradingView-style restructure (owner request): website first, chart as separate full-screen shell; new modules for market data, news, community, AI | Owner found v0.6 too simple | Phases 7a–7f + 8; routes in SPEC §3 |
| ADR-16 | Railway GitHub autodeploy with Wait for CI | auto mode blocks railway up; main only receives reviewed merges | No manual deploy step |
| ADR-17 | 2026-11-28 · Market-wide data cached in Postgres, refreshed by @nestjs/schedule jobs; own market-cap history from 30-min snapshots | CoinGecko Demo has 10k calls/month and no global history endpoint | Market-cap chart starts at first deploy; ranges 1D/1W/1M/All |
| ADR-18 | 2026-12-01 · Google sign-in via server-side authorization code + PKCE, ID token from the token endpoint over TLS, auto-link on verified email | Owner request; no new dependency | Mock provider in tests. The ID token is received directly from Google's token endpoint over TLS, so only its payload is decoded and checked (OIDC Core §3.1.3.7) and no JWKS fetch exists. **Residual risk — closed in 7c3 (ADR-19):** registration did not verify email ownership, so someone who pre-registered a victim's email would still know that password after the victim's first Google link; since 7c3 an account whose email was never verified loses its password and all sessions when Google is linked to it |

| ADR-19 | 2026-12-02 · Account email via Brevo HTTPS API, hashed single-use tokens in the URL fragment, soft verification, unverified-account Google link clears the password | Railway blocks SMTP; owner request | Mock provider in tests. Token issuance runs after the response, so forgot-password timing does not depend on account existence |
| ADR-20 | 2026-12-02 · Rem type scale driven by a root size setting (`html[data-font-size]` 14/16/18/20 px); restrained visual rules (radius 4/6/8, one popover shadow, short purposeful motion); home hero video self-hosted from NASA SVS with a poster-only fallback when reduce motion is on | Owner request ("like the big sites, not like AI-made sites"); text size must be user-adjustable; no runtime call to NASA | reviews/phase-7c4-ui-settings.decision.md; tokens in `shared/theme/tokens.css`; media built by `scripts/build-hero-media.sh` (composition D (owner-approved 2026-12-03, TradingView-like): 1458×820 window centred on the globe (source rows 0–774 + 45 px measured-black padding on top) scaled 1.317× (≤ 1.5×) to 1920×1080, globe radius ≈ 1120 px, arc apex at ≈ 34 % of the height, arc ends ≈ 84 % at the sides; darkened (`eq` brightness −0.03 / saturation 0.85 + mid-tone curve, city lights kept); side fades (smoothstep over the outer 18 % of the width) and a bottom fade (1 − smoothstep from 55 % to 92 % of the height, rows ≥ 92 % pure black) multiplied into the pixels (no CSS overlay); BT.709 limited range, every encode tagged `-color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709`; hero background token `--color-hero-bg` #000000 (was #02040a, owner-approved) = the dark page black, so the hero melts into the page; budgets: 1920 WebM 5,000,000 B, 1920 MP4 5,500,000 B owner-approved exception, 960 variants 2,000,000 B, poster 250,000 B); guest settings in `crypto-alert.settings.v1` (+ legacy `crypto-alert.locale` / `crypto-alert.theme`) |
| ADR-21 | 2026-12-03 · LLM via the Gemini REST API behind `LlmProvider`; every AI output computed once and stored by input hash; pgvector embeddings (768-d) in the same Postgres; news = RSS headline + source summary + link, plus the full text fetched once in a job (addendum decision 7d §13, 2026-12-03) | Owner's cost rule: page views must never call the LLM; free-tier quotas; publishers' copyright | No SDK (Node `fetch`). Budgets and throttle in `AiService`; the database server must ship pgvector; a new embedding model means embedding everything again. Details: docs/AI.md, reviews/phase-7d-news-ai.decision.md |
| ADR-22 | 2026-12-04 · Community content stored in Postgres incl. chart snapshots as BYTEA ≤ 1 MB; post-moderation by Gemini once per content hash + reports + admin queue | No object storage on Railway Hobby; content must be visible at once; free-tier quota | Images are served only by the API route and never loaded by a list query; a hidden idea hides its image too; 100 moderation requests per day cover ≤ 1000 items. Details: reviews/phase-7e-community.decision.md, docs/AI.md |
| ADR-23 | 2026-12-05 · Assistant = Gemini function calling over our own read-only tools + one draft tool; writes only by a user click; no streaming; conversations stored ≤ 50 per user | Explicit actions only (never from a page view), no account data sent to the model, free-tier quota | Loop of at most 4 rounds / 8 tool runs / 120 s; budgets 120 (assistant rounds) + 40 (screener text) per UTC day; details docs/AI.md §5d–§5e, reviews/phase-7f-assistant.decision.md |
| ADR-24 | 2026-12-16 · Public demo account on production, restricted by `users.is_demo`, reset daily; no password in the client (`POST /auth/demo`) | A visitor or examiner can try everything without registering, without being able to publish content or take the account away from the next visitor | A global interceptor refuses every non-GET request of a demo session unless the handler is marked `@DemoAllowed()` (new routes are refused by default); routes without a session check `is_demo` in their service. Assistant and screener: 5 per UTC day, shared by all demo visitors. Details: reviews/phase-8-release.decision.md |

## 13. Future extensions (NOT to be built now)

| Extension | Where it plugs in |
|---|---|
| Paper trading | New BE module `trading/` (tables `paper_accounts`, `paper_orders`, `paper_positions`), fills at `TickerStore` price, listens to PriceBus; FE `features/trading/` + new right-panel tab. No change to market/alerts. |
| Backtesting | New BE module `backtest/` reading the `candles` cache; move `features/indicators/lib` into a shared workspace package so BE and FE use the same functions. |
| Stock market provider | New `StockProvider implements MarketDataProvider`; add `market` field to symbol metadata + provider registry keyed by market. Charts/alerts unchanged (they consume the interface). |
| Email / Telegram alerts | New `EmailChannel` / `TelegramChannel implements NotificationChannel`, registered in `NOTIFICATION_CHANNELS`; per-user opt-in columns in `user_settings` via a new migration. Alert worker unchanged. |
| Admin dashboard (beyond the moderation queue of 7e) | `AdminGuard` using `users.role`; routes under `/api/v1/admin/*`; FE route `/admin`. |
| Figma redesign | Replace values in `shared/theme/tokens.css` and restyle `shared/ui/*`; no logic changes. |
| More locales | Add `locales/<code>.json`; key-parity test covers it. |
| Scale-out | Socket.IO Redis adapter; move `AlertWorker` to its own process consuming a Redis stream. |
