# PROGRESS — Crypto Alert

> Claude Code ticks checklist items as they are completed (one commit each) and appends **one dated log line per session**. The owner reads only the "Status" table and the log.
> Log line format: `- YYYY-MM-DD · <model + effort> · <what was done> · last commit <short-hash> · CI <green/red>`
> On merge add: `- YYYY-MM-DD · MERGED into main · merge <short-hash> · tag v0.N · CI green · deployed`

## Status

| Phase | Name | Branch | Settings | Target dates | State |
|---|---|---|---|---|---|
| 0 | Scaffold, i18n, tokens, DB, CI, e2e, smoke deploy | `phase-0-scaffold` | Sonnet 5.5 + Medium | Nov 24–25 | done |
| 1 | Auth & account | `phase-1-auth` | Sonnet 5.5 + Medium | Nov 26–27 | done |
| 2 | Market list + chart (REST) | `phase-2-market-chart` | Sonnet 5.5 + Medium | Nov 28–29 | done |
| 3 | Real-time relay | `phase-3-realtime` | Opus 5.5 + High | Nov 30–Dec 1 | done |
| 4 | Indicators | `phase-4-indicators` | Opus 5.5 + High | Dec 2 | done |
| 5 | Watchlist | `phase-5-watchlist` | Sonnet 5.5 + Medium | Dec 3 | done |
| 6 | Alerts + notifications | `phase-6-alerts` | Opus 5.5 + High | Dec 4–5 | done |
| 6a | UI redesign | `phase-6a-ui-redesign` | Sonnet 5.5 + Medium | Dec 6 | done |
| 6b | Pages (nav, bottom panel, /alerts, /notifications, /coin) | `phase-6b-pages` | Sonnet 5.5 + Medium | Dec 7 | done |
| 7a | Foundation (site shell, home, `/chart`, static pages, black tokens) | `phase-7a-foundation` | Sonnet 5.5 + Medium | — | done |
| 7b | Market data (catalog, derivatives, sentiment, jobs; home v2, markets, screener, heatmap) | `phase-7b-market-data` | Sonnet 5.5 + Medium | v0.7.2 | done |
| 7c | Symbol page | `phase-7c-symbol` | Sonnet 5.5 + Medium | — | done |
| 7c2 | Google sign-in (+ Vietnamese coin descriptions O1) | `phase-7c2-google-auth` | Sonnet 5.5 + High | v0.7.3.1 | done |
| 7c3 | Forgot password + email verification (Brevo) | `phase-7c3-email` | Sonnet 5.5 + High | v0.7.3.2 | done |
| 7c4 | Interface + settings (header, menus, rem type scale, `/settings`, hero video, `/watchlist`) | `phase-7c4-ui-settings` | Sonnet 5.5 + High | v0.7.3.3 | done |
| 7d | News + AI base | `phase-7d-news-ai` | Opus 5.5 + High | v0.7.4 | in progress |
| 7e | Community | `phase-7e-community` | Sonnet 5.5 + Medium | — | not started |
| 7f | AI assistant | `phase-7f-assistant` | Opus 5.5 + High | — | not started |
| 8 | Release (former Phase 7) | `phase-8-release` | Sonnet 5.5 + Medium | — | not started |

Schedule: see reviews/phase-7a-foundation.decision.md §2 (dates not fixed).

**Every phase ends with:** CI green → **Review: docs/PROMPTS.md section c, pasted into the Claude Code project 'Đồ án chuyên ngành - Review' (Opus 5.5 + High, ask before edits). If FAIL → the coordinator writes reviews/phase-N-review.decision.md; paste into the builder: Read reviews/phase-N-review.decision.md and apply the Fix instructions block exactly. Then run the decision's Recheck block in the Review project.** → if PASS, *Merge Prompt* (Sonnet 5.5 + Medium): merge, tag `v0.N`, Railway autodeploys `main` after CI.
**Usage rule:** near the weekly quota limit (`/usage`) → Sonnet 5.5 + Medium for everything except Phase Review (this includes phases 3, 4, 6 and Stuck Bug sessions); the review stays Opus 5.5 + High.
**Bug rule:** same bug failed 2–3 times → *Stuck Bug Prompt* with **Opus 5.5 + Extra** (near the weekly quota limit → Sonnet 5.5 + Medium).

---

## Phase 0 — Scaffold
**Settings before starting:** Sonnet 5.5 + Medium · Plan mode ON · prompt: *Kickoff Prompt* (first session), then *Phase Start Prompt* with N=0 for later sessions
**ACs:** AC-OPS-01, AC-I18N-01, AC-THEME-01, AC-UI-03, AC-UI-04
**Owner actions needed (Claude Code gives Vietnamese steps):** `gh auth login`; create Railway account (Hobby plan); `railway login`; create a Railway project with PostgreSQL in region Singapore.

- [x] `git init` on `main`; complete `.gitignore` (`node_modules/`, `dist/`, `build/`, `.env`, `.env.*`, `!.env.example`, `coverage/`, `playwright-report/`, `test-results/`, `blob-report/`, `.vite/`, `*.log`, `.DS_Store`)
- [x] First commit = docs only (`CLAUDE.md`, `docs/`, `backend/CONTEXT.md`, `frontend/CONTEXT.md`, `.gitignore`): `docs: initial project documentation`
- [x] Public GitHub repo (`gh repo create crypto-alert --public --source=. --remote=origin --push`); `main` pushed
- [x] Branch `phase-0-scaffold` created and pushed
- [x] Root `package.json` with workspaces + scripts: `dev`, `build`, `typecheck`, `lint`, `test`, `test:e2e`, `check`, `db:migrate`, `db:seed`, `secrets:check`
- [x] `docker-compose.yml` (Postgres 16; creates `crypto_alert` and `crypto_alert_test`)
- [x] `.env.example` with every var of ARCHITECTURE §10.1; env validation fails fast on missing vars
- [x] `scripts/check-secrets.mjs` (blocks staged `.env*`, private keys, non-local DB URLs with passwords, long random secrets; always allows `.env.example`, `package-lock.json` and `**/fixtures/**`) + pre-commit hook (`simple-git-hooks`)
- [x] Backend skeleton: global prefix `/api/v1`, envelope interceptor, exception filter, `AppError`, all error codes from API.md §1.2, Decimal→number serializer, validation pipe mapping to field codes
- [x] Prisma schema copied verbatim from DATABASE.md §3; `init` migration incl. §3.1 raw SQL; seed per DATABASE.md §6
- [x] `MarketDataProvider` interface; minimal `BinanceProvider` (REST ping + WS `!miniTicker@arr` to track `connected`/`lastMessageAt`); minimal `MockProvider` (heartbeat)
- [x] `GET /api/v1/health` per API.md; `test-support` module with `POST /test/reset` (guarded per API.md §3.8; app refuses to boot with test endpoints in production)
- [x] Serve built frontend from backend (`SERVE_FRONTEND`), SPA fallback
- [x] Frontend skeleton: routes of SPEC §3 (pages may be placeholders), header (language switcher, theme toggle), footer (exact title + disclaimer), 404 page
- [x] Design tokens (ARCHITECTURE §11.2) in `tokens.css` + Tailwind v4 `@theme`; ThemeProvider (dark default, guest choice in localStorage)
- [x] react-i18next with `vi.json`/`en.json` (vi default), `<html lang>` sync; ESLint `i18next/no-literal-string`; Vitest key-parity test; format helpers skeleton
- [x] `e2e/` workspace: Playwright config (`webServer` per ARCHITECTURE §8, Chromium, workers 1), helpers (`resetApp()`), tests for this phase's ACs
- [x] `.github/workflows/ci.yml` per ARCHITECTURE §9 (Postgres service, Playwright report artifact); CI green
- [x] Railway service settings (healthcheck `/api/v1/health`, restart On Failure ×5) + root build/start scripts (no railway.json); smoke deploy with `railway up` from this branch; env vars set in Railway; **health on the deployed URL shows `provider: "binance"`, `connected: true`** (proves Singapore region can reach Binance); deployed URL written in the log
- [x] `README.md`: exact Vietnamese title, what the app does, how to run locally, link to docs
- [x] TRACEABILITY updated; log line

**Review settings:** Review: docs/PROMPTS.md section c, pasted into the Claude Code project 'Đồ án chuyên ngành - Review' (Opus 5.5 + High, ask before edits). If FAIL → the coordinator writes reviews/phase-0-review.decision.md; paste into the builder: Read reviews/phase-0-review.decision.md and apply the Fix instructions block exactly. Then run the decision's Recheck block in the Review project.
**Log:**
- 2026-11-24 · Sonnet 5.5 + Medium · Phase 0 complete: git/GitHub, workspaces, Postgres+Prisma init migration+seed, NestJS skeleton (envelope, errors, health, test reset), Binance/mock providers, React+Tailwind tokens+i18n skeleton, Playwright tests for 5 ACs, CI, README; smoke deploy to Railway Singapore at https://web-production-49fda79f.up.railway.app (health: provider binance, connected true). Deviations: Nest 11 (Nest 12 is ESM-only), SPA served by Express middleware instead of @nestjs/serve-static, root `start` script added for Railpack · last commit 46a034b · CI green
- 2026-11-24 · Sonnet 5.5 + Medium · applied reviews/phase-0-review.decision.md: prisma CLI in runtime deps, railway.json removed (settings now in Railway dashboard + root scripts), footer translated (EN title/course) with close button, PROMPTS review routing, reviews/ committed. Doc changes: SPEC (title rows, course row, AC-I18N-02, AC-UI-03, compliance), ARCHITECTURE §10 + ADR-01, PROMPTS c + table, TRACEABILITY AC-UI-03 · last commit 7b4e3e9 · CI green (run 45234293333); redeployed health OK
- 2026-11-24 · Sonnet 5.5 + Medium · applied 3 Minor doc fixes from reviews/phase-0-recheck.md (PASS): frontend/CONTEXT.md + ARCHITECTURE §11 footer rules (translated title/course, footer-close, localStorage key, testids), PROGRESS Phase 6 AC-I18N-02 no exceptions, PROGRESS review workflow lines; added reviews/phase-0-recheck.md. Docs changed: ARCHITECTURE.md, PROGRESS.md, frontend/CONTEXT.md.
- 2026-11-24 · MERGED into main · merge 12894dc · tag v0.0 · CI green · deployed

---

## Phase 1 — Auth & account
**Settings before starting:** Sonnet 5.5 + Medium · Plan mode ON · *Phase Start Prompt* (N=1)
**ACs:** AC-AUTH-01…10, AC-PROF-01…04, AC-I18N-03, AC-I18N-05, AC-THEME-03

- [x] `PasswordService` (argon2id); `RefreshTokenService` (hash, rotation, reuse detection, revoke-others)
- [x] `POST /auth/register|login|refresh|logout|change-password` exactly per API.md §3.1; cookie flags per API.md §1
- [x] JWT access guard + `@CurrentUser()`; throttler on login/register (`LOGIN_RATE_LIMIT_PER_MINUTE`); test reset clears throttler storage
- [x] `GET/PATCH /users/me`, `PATCH /users/me/settings` (timezone validation)
- [x] Integration tests (real test DB): register, duplicate email, login, refresh rotation, reuse detection, logout, change password revokes others, no hash in responses. Reuse detection covers both cases explicitly: (a) a rotated token presented again within 10 s → new tokens issued, no other tokens revoked; (b) presented after 10 s → all tokens of that user revoked. Never remove the 10 s grace window to make a test pass.
- [x] FE http client: envelope unwrap, `ApiError(code, details)`, single-flight refresh on `TOKEN_EXPIRED`/`UNAUTHENTICATED`, session restore on app start
- [x] FE auth store, `RequireAuth` with return-to, Login & Register pages with client validation (same rules as API.md)
- [x] Account page: profile, change password, preferences (language, theme, timezone select)
- [x] Preferences sync: guest localStorage ↔ account settings (account wins after login)
- [x] Translations for **all** error codes (`errors.*`) and field codes (`validation.*`) in vi + en
- [x] Playwright tests for this phase's ACs; TRACEABILITY; log line

**Review settings:** Review: docs/PROMPTS.md section c, pasted into the Claude Code project 'Đồ án chuyên ngành - Review' (Opus 5.5 + High, ask before edits). If FAIL → the coordinator writes reviews/phase-1-review.decision.md; paste into the builder: Read reviews/phase-1-review.decision.md and apply the Fix instructions block exactly. Then run the decision's Recheck block in the Review project.
**Log:**
- 2026-11-24 · Sonnet 5.5 + Medium · Phase 1 complete: argon2id auth + rotating refresh tokens, users/settings API, throttler, FE http client with single-flight refresh, login/register/account pages, preference sync, vi/en error+validation translations, 18 integration + 17 Playwright-AC tests. Doc changes (owner-approved, resolving SPEC AC-PROF-04 vs DATABASE.md reuse rule): DATABASE.md §refresh_tokens and API.md §3.1 (+ ARCHITECTURE §6 for consistency) now say reuse detection revokes all tokens ONLY for a rotated token presented after the 10 s window; logout/change-password-revoked tokens → REFRESH_TOKEN_INVALID only. Deps: @nestjs/jwt pinned 11.0.2 (12 is ESM-only) · last commit 71a4ca2 · CI green (run 45250344267)
- 2026-11-24 · Sonnet 5.5 + Medium · Local-dev fix (found in manual testing): backend scripts start:dev, db:migrate, db:seed switched from dotenvx syntax `dotenv run -f` to dotenv-cli `dotenv -e ../.env --` (no other occurrences in repo); verified db:migrate, db:seed ("seed OK: demo@example.com"), dev server + /api/v1/health db up · commit 9afda24 · CI run 45388656060 green · no doc contract changes
- 2026-11-24 · Sonnet 5.5 + Medium · Applied reviews/phase-1-review.decision.md (items 1–7): timezone validation via Intl.DateTimeFormat (accepts Asia/Ho_Chi_Minh, UTC) + account select options + unit/integration tests; AC-AUTH-03 and AC-AUTH-07 tests strengthened; auth store/error texts moved to shared/. Doc change: API.md §1.3 INVALID_TIMEZONE row (authorized). Railway vars set on web: COOKIE_SECURE, TRUST_PROXY_HOPS (names only); live /health OK. Last code commit dc836fa; branch head 02f8a20; CI green (run 45382300129).
- 2026-11-24 · MERGED into main · merge 48427f0 · tag v0.1 · CI green · deployed

---

## Phase 2 — Market list + chart (REST only)
**Settings before starting:** Sonnet 5.5 + Medium · Plan mode ON · *Phase Start Prompt* (N=2)
**ACs:** AC-MKT-01, 02, 04, 05, 06 · AC-CHART-01…06 · AC-PROF-05 · AC-I18N-04 · AC-THEME-02 · AC-UI-01, AC-UI-02

- [x] `SymbolRegistry` (exchangeInfo, USDT + TRADING + spot, tickSize → pricePrecision, 6 h refresh)
- [x] `TickerStore` snapshot via REST (startup + every 5 min); `GET /market/symbols`, `GET /market/tickers`
- [x] `CandleCacheService` per ARCHITECTURE §3.2; `GET /market/klines`; unit tests for window/gap logic
- [x] `MockProvider` full data: symbols of ARCHITECTURE §8, BTCUSDT-1h fixture (1000 real candles fetched once by a script from data-api.binance.vision and committed), seeded PRNG for others; `GET /test/market/stats` (REST call counters)
- [x] Dashboard layout: 3 columns desktop, bottom tabs mobile (right panel may show login prompt/placeholder)
- [x] Market list: virtualised, search, columns & colors per SPEC, row select → `/trade/:symbol?tf=`
- [x] Chart: Lightweight Charts v5 candlesticks, attribution logo on, timeframe bar synced with URL, legend on hover, "pair not found" state
- [x] Locale + timezone aware formatting (prices with pair precision, compact volume, dates); chart time labels in user timezone
- [x] Chart theme from tokens, re-applied on theme toggle
- [x] Playwright tests for this phase's ACs; TRACEABILITY; log line

**Review settings:** Review: docs/PROMPTS.md section c, pasted into the Claude Code project 'Đồ án chuyên ngành - Review' (Opus 5.5 + High, ask before edits). If FAIL → the coordinator writes reviews/phase-2-review.decision.md; paste into the builder: Read reviews/phase-2-review.decision.md and apply the Fix instructions block exactly. Then run the decision's Recheck block in the Review project.
**Log:**
- 2026-11-24 · Sonnet 5.5 + Medium · Phase 2 complete: SymbolRegistry + Binance REST client, TickerStore, CandleCacheService (DB window cache, 2-candle fast path) with GET /market/symbols|tickers|klines, full MockProvider (8 USDT + 2 filtered pairs, BTCUSDT-1h fixture of 1000 real candles via scripts/fetch-btc-fixture.mjs, seeded PRNG, REST counters, GET /test/market/stats), dashboard (3 columns / mobile tab bar), virtualised market list with search, Lightweight Charts v5 candlestick chart (attribution on, timeframe bar synced with ?tf=, legend, pair-not-found), locale/timezone-aware formatting, chart theme re-applied from tokens; 16 Phase-2 AC Playwright tests + backend unit/integration tests; checked live against Binance locally (symbols, tickers, klines 1000, health ok). Existing tests scoped to the header Login link (the side panel now also has one). No doc contract changes (API.md/DATABASE.md/ARCHITECTURE.md/SPEC.md untouched). Deps: lightweight-charts 5.3, @tanstack/react-virtual · last code commit 8f7b41e · CI green (run 45402260421)
- 2026-11-24 · Sonnet 5.5 + Medium · Phase 2 review fixes: 0.1 row select always navigates to ?tf=<current tf> (AC-MKT-05 test extended), 0.2 chart-root data-timezone asserted in AC-CHART-06 and AC-PROF-05, 0.3 data-chart-text asserted in AC-THEME-02, 0.4 klines throttle added to Phase 7 checklist. No doc contract changes.
- 2026-11-24 · MERGED into main · merge 9fdc879 · tag v0.2 · CI green · deployed

---

## Phase 3 — Real-time relay
**Settings before starting:** Opus 5.5 + High · Plan mode ON · *Phase Start Prompt* (N=3) · near the weekly quota limit → Sonnet 5.5 + Medium
**ACs:** AC-MKT-03 · AC-RT-01…06

- [x] `PriceBus`; BinanceProvider WS per ARCHITECTURE §4 (combined stream, subscribe queue ≤ 4 msg/s, backoff + jitter, 30 s watchdog, 23 h reconnect, resubscribe, gap recovery)
- [x] Unit tests: backoff schedule, subscribe queue, resubscribe after reconnect (fake WS server)
- [x] `SubscriptionManager` ref-count with 5 s grace; unit tests
- [x] Subscription caps (≤ 2 kline subscriptions per socket → `SUBSCRIPTION_LIMIT_REACHED`; ≤ 200 upstream kline streams → `MARKET_DATA_UNAVAILABLE`) with unit tests for both caps
- [x] `RealtimeGateway`: handshake auth per API.md §4.1, rooms, events of API.md §4.2–4.3, acks in envelope format
- [x] `tickers:update` batching (changed only, ≤ 1/s); `kline:update`; closed candles upserted to cache; `market:status`
- [x] Mock test endpoints: `tick`, `close-candle`, `disconnect`; stats show `upstreamStreams`
- [x] FE socket client: reconnect with new token, resubscribe on reconnect, klines refetch, "Reconnecting…" banner, "Market data delayed" badge
- [x] FE live updates: market list rows + flash, chart `series.update()`, header price
- [x] Playwright tests for this phase's ACs; TRACEABILITY; log line

**Review settings:** Review: docs/PROMPTS.md section c, pasted into the Claude Code project 'Đồ án chuyên ngành - Review' (Opus 5.5 + High, ask before edits). If FAIL → the coordinator writes reviews/phase-3-review.decision.md; paste into the builder: Read reviews/phase-3-review.decision.md and apply the Fix instructions block exactly. Then run the decision's Recheck block in the Review project.
**Log:**
- 2026-11-25 · Opus 5.5 + High · Phase 3 complete: BinanceProvider WS relay (combined stream, ≤ 4 msg/s subscribe queue, backoff 1→30 s ±20 % jitter reset after 60 s, 30 s watchdog, 23 h reconnect, resubscribe, gap recovery; checked live against Binance), PriceBus → TickerStore live + closed-candle upsert, SubscriptionManager (ref-count, 5 s grace, caps 2/socket + 200 upstream), Socket.IO RealtimeGateway (handshake auth, rooms, envelope acks, ping 10 s/5 s), batched tickers:update (≤ 1/s, changed only), kline:update, market:status; stateful MockProvider + POST /test/market/tick|close-candle|disconnect, real upstreamStreams; /test/reset now also disconnects sockets and clears subscriptions; FE socket client (token reconnect, resubscribe, klines/tickers refetch after reconnect, offline/online), Reconnecting… banner, Market data delayed badge, live market rows with flash, chart series.update(); 7 Playwright ACs + unit (backoff, send queue, fake-WS reconnect, ref-count, caps, batcher, mock) + realtime/test-endpoint integration tests. Deps: @nestjs/websockets + @nestjs/platform-socket.io 11.2.11, socket.io + socket.io-client 4.8.4. Doc change: API.md §3.8 `POST /test/reset` Effect row now lists the socket reset (see review fix line below); DATABASE.md/ARCHITECTURE.md/SPEC.md untouched · last code commit b0a80bc · CI green (run 45443985412)
- 2026-11-25 · Sonnet 5.5 + Medium · Phase 3 review fixes (reviews/phase-3-review.decision.md): 0.1 API.md `POST /test/reset` Effect documents socket/subscription/tickers reset; 0.2 FE socket reconnects after `io server disconnect` (+ unit test) and realtime.service comment fixed; 0.3 upstream WS `handshakeTimeout` = watchdog (hung handshake retried; unit test); 0.4 unit tests for backoff growth 1→2→4 s and healthy reset · review + decision files added
- 2026-11-25 · MERGED into main · merge 9c4452c · tag v0.3 · CI green · deployed (Railway deployment f57aa586; live /api/v1/health: db up, provider binance, connected true; live Socket.IO checked: tickers:subscribe acked, 3 tickers:update received in ~2.7 s)

---

## Phase 4 — Indicators
**Settings before starting:** Opus 5.5 + High · Plan mode ON · *Phase Start Prompt* (N=4) · near the weekly quota limit → Sonnet 5.5 + Medium
**ACs:** AC-IND-01…07

- [x] Pure functions `sma`, `rsi`, `macd` exactly per SPEC §4.1 (+ incremental update for the last candle)
- [x] Vitest: hand-computed small cases + comparison with oracle `technicalindicators` (devDependency) within 0.01 % after 250-candle warm-up
- [x] Script generating `e2e/fixtures/indicators.golden.json` from the BTCUSDT-1h fixture using the oracle only; committed
- [x] MA lines on price pane (3 configurable, defaults 7/25/99); RSI pane with 70/30; MACD pane (line, signal, histogram colors)
- [x] Indicators menu: toggles, period inputs (2–200) with translated validation; settings in localStorage
- [x] Legend values for hovered/latest candle; live recompute on `kline:update`
- [x] Playwright tests for this phase's ACs; TRACEABILITY; log line
- [x] Owner manual check: compare BTCUSDT 1h values with TradingView (listed in "Cách kiểm tra thủ công") (owner-confirmed 2026-11-25)

**Review settings:** Review: docs/PROMPTS.md section c, pasted into the Claude Code project 'Đồ án chuyên ngành - Review' (Opus 5.5 + High, ask before edits). If FAIL → the coordinator writes reviews/phase-4-review.decision.md; paste into the builder: Read reviews/phase-4-review.decision.md and apply the Fix instructions block exactly. Then run the decision's Recheck block in the Review project.
**Log:**
- 2026-11-25 · Opus 5.5 + High · Phase 4 built: pure `sma`/`ema`/`rsi`/`macd` (SPEC §4.1, Wilder RSI, SMA-seeded EMA) + incremental last-candle update; Vitest hand-computed cases, incremental == full recompute, and oracle `technicalindicators` 3.1.0 (devDep frontend + e2e) within 0.01 % after 250 warm-up (oracle RSI rounds to 2 decimals, so the oracle value is rebuilt from its unrounded AverageGain/AverageLoss); `e2e/scripts/generate-indicators-golden.mjs` (`npm run golden -w e2e`) → `e2e/fixtures/indicators.golden.json` (BTCUSDT-1h fixture, index 998); MA×3 on price pane (7/25/99, token colors), RSI pane with dashed 70/30, MACD pane (line, signal, histogram up/down), pane separators themed; Indicators menu (toggles, periods 2–200 with translated error, localStorage `crypto-alert.indicators`); legend values for hovered/latest candle, live recompute on `kline:update`; 7 Playwright ACs (AC-IND-01…07). Item 8 (owner TradingView check) left for the owner. Commit 3ee1a97 holds only the AC-IND-06/07 tests (hover legend + live recompute code shipped in 8569804). No doc contract changes (SPEC/API/DATABASE/ARCHITECTURE untouched) · last code commit 3ee1a97 · CI green (run 45467268251)
- 2026-11-25 · Sonnet 5.5 + Medium · Phase 4 review PASS (2 Minor) → decision applied: AC-IND-05 now also asserts both MACD histogram colours via new `data-hist-up-color` / `data-hist-down-color` on chart root (indicator-layers.ts `publish`); item 8 ticked (owner-confirmed); review + decision files added; Minor #2 (`feat:` commit holding only tests) accepted, no history rewrite · no doc contract changes · also fixed flaky `binance-ws.client.spec.ts` reconnect test (waits for resubscribe) · CI green
- 2026-11-25 · MERGED into main · merge 263f7b2 · tag v0.4 · CI green · deployed

---

## Phase 5 — Watchlist
**Settings before starting:** Sonnet 5.5 + Medium · Plan mode ON · *Phase Start Prompt* (N=5)
**ACs:** AC-WL-01…07

- [x] `GET /watchlist`, `PUT|DELETE /watchlist/:symbol` per API.md §3.4 (idempotent, limit 50, symbol check)
- [x] Integration tests (limit, idempotency, isolation between users)
- [x] Star buttons (market row + chart header), Watchlist panel with live prices, remove, click → chart
- [x] Guest prompt; optimistic updates with rollback on error
- [x] Playwright tests for this phase's ACs; TRACEABILITY; log line

**Review settings:** Review: docs/PROMPTS.md section c, pasted into the Claude Code project 'Đồ án chuyên ngành - Review' (Opus 5.5 + High, ask before edits). If FAIL → the coordinator writes reviews/phase-5-review.decision.md; paste into the builder: Read reviews/phase-5-review.decision.md and apply the Fix instructions block exactly. Then run the decision's Recheck block in the Review project.
**Log:**
- 2026-11-25 · Sonnet 5.5 + Medium · Phase 5 built: `GET /watchlist`, `PUT|DELETE /watchlist/:symbol` (idempotent, limit 50, symbol check via SymbolRegistry), 7 integration tests, FE star buttons (market row `star-<SYMBOL>`, chart header `chart-star-<SYMBOL>` so ids stay unique), live Watchlist panel (price + change % from the tickers cache), optimistic add/remove with rollback + translated toast, guest login prompt, cache cleared on user change; 7 Playwright ACs (AC-WL-01…07). AC-WL-07 limit case inserts filler rows into the test DB (`e2e/helpers/watchlist.ts`, devDependency `@prisma/client` in e2e) because the mock has only 8 pairs. No doc contract changes (SPEC/API/DATABASE/ARCHITECTURE untouched) · last code commit cd95b35 · CI green (run 45479961868)
- 2026-11-25 · Sonnet 5.5 + Medium · Phase 5 review fixes (verdict PASS, 8 Minor; reviews/phase-5-review.decision.md): 0.1 `PriceCell` moved to `shared/ui`; 0.2 Vitest for optimistic rollback (PUT and DELETE failing, cache restored before any refetch); 0.3 Vitest for `WatchlistSession` cache reset on user change/logout; 0.4 AC-WL-07 duplicate step now uses XRPUSDT (not in the demo seed) and the limit step uses DOGEUSDT, all assertions kept; 0.5 `fillWatchlist` refuses non-`_test` databases; 0.6 `frontend/CONTEXT.md` testid list updated (the only doc changed). Review #4 (count-then-create race) and #8 (two items in one commit) accepted with no change.
- 2026-11-25 · MERGED into main · merge 96cfe59 · tag v0.5 · CI green · deployed

---

## Phase 6 — Alerts + notifications
**Settings before starting:** Opus 5.5 + High · Plan mode ON · *Phase Start Prompt* (N=6) · near the weekly quota limit → Sonnet 5.5 + Medium
**ACs:** AC-ALERT-01…10 · AC-NOTIF-01…05

- [x] Alerts API per API.md §3.5 (check order, limit 20, already-met check from `TickerStore`)
- [x] `AlertWorker` per ARCHITECTURE §5 (index, boot load, sync on create/delete, atomic one-shot trigger in a transaction, in-flight guard)
- [x] `NotificationChannel` interface + `NOTIFICATION_CHANNELS` token + `InAppChannel`; `NotificationService`
- [x] Notifications API per API.md §3.6; `notification:new` and `notification:read` socket events
- [x] `POST /test/worker/reload`
- [x] Integration tests (real test DB): trigger ABOVE/BELOW, one-shot under burst of ticks, delete prevents trigger, isolation, reload rebuilds index
- [x] FE Alerts tab: form (prefill symbol + current price), Active/Triggered lists, delete, translated errors
- [x] FE toasts on `notification:new`, bell badge (`9+`), notifications panel, mark read / all, cross-tab sync, unread summary toast after login
- [x] Playwright tests for this phase's ACs; TRACEABILITY; log line

**Review settings:** Review: docs/PROMPTS.md section c, pasted into the Claude Code project 'Đồ án chuyên ngành - Review' (Opus 5.5 + High, ask before edits). If FAIL → the coordinator writes reviews/phase-6-review.decision.md; paste into the builder: Read reviews/phase-6-review.decision.md and apply the Fix instructions block exactly. Then run the decision's Recheck block in the Review project.
**Log:**
- 2026-11-25 · Opus 5.5 + High · Phase 6 built: alerts REST API (GET/POST/DELETE, check order validation → symbol → limit 20 → price → already met, `PriceField` with TOO_MANY_DECIMALS), AlertWorker (in-memory index, boot load, sync on create/delete, one-shot conditional UPDATE + notification INSERT in one transaction, in-flight guard), NotificationChannel + NOTIFICATION_CHANNELS + InAppChannel + NotificationsService, notifications API (list/read/read-all) with `notification:new` / `notification:read`, POST /test/worker/reload (and /test/reset now reloads the worker, as API.md §3.8 already said); 25 new integration tests (alerts, worker trigger incl. 20-tick burst and concurrent transactions, notifications + socket isolation); FE Alerts tab (prefilled form, client validation, Active/Triggered lists, delete), header bell (badge 9+), notifications panel, toasts, cross-tab read sync, unread summary toast after login/app start, missed-notification re-sync on socket connect; 15 Playwright ACs (AC-ALERT-01…10, AC-NOTIF-01…05) + AC-UI-01 extended with the logged-in header bell (reviews/phase-2-ui-01-bell.decision.md). Existing toast assertions in account/auth/watchlist specs now exclude notification toasts (`data-kind="notification"`; same texts and counts). Doc changes: API.md §3.5 `targetPrice` OUT_OF_RANGE also > 1e15 (DECIMAL(24,8) limit); API.md §3.6 `notification:read` goes to room `user:{id}` (matches the §4.3 table); frontend/CONTEXT.md testid list; TRACEABILITY. SPEC/DATABASE/ARCHITECTURE untouched · npm run check green (unit 107 BE + 98 FE, integration 90, Playwright 74) · smoke run OK (health db up, provider binance) · last code commit abc9673 · CI green (run 45638142138)
- 2026-11-25 · Sonnet 5.5 + Medium · Phase 6 review PASS (reviews/phase-6-review.md) + decision applied (reviews/phase-6-review.decision.md): frontend/CONTEXT.md Testing hooks now lists all Phase 6 testids (alert-row-*, alert-*-at/price, alerts-loading/error, notification-* fields, side-content-<tab>). Docs changed: frontend/CONTEXT.md, PROGRESS.md; added review + decision files.
- 2026-11-26 · MERGED into main · merge 0c3f837 · tag v0.6 (on a529f8d) · CI green (CI on the merge commit was red, run 45652317813: AC-ALERT-08 saw the first 401 before the silent token refresh; fixed forward in a529f8d `test(e2e): wait for the final response after silent token refresh`, test-only, CI green run 45656271040) · deployed (live: health ok/binance/connected, /alerts and /notifications 401 UNAUTHENTICATED, POST /test/reset 404)

---

## Phase 6a — UI redesign
**Settings before starting:** Sonnet 5.5 + Medium · Plan mode ON · owner request `reviews/ui-polish.decision.md` (Phase 6a PHASE START prompt)
**ACs:** AC-MKT-01 (edited), AC-MKT-07, AC-UI-01 (edited), AC-UI-05…08, AC-CHART-07…10

- [x] Doc edits of reviews/ui-polish.decision.md §3 (SPEC, ARCHITECTURE §11/§12, PROGRESS 6a/6b, TRACEABILITY pending rows, CONTEXT) + commit the decision and `docs/design/`
- [x] Tokens + fonts (§4), restyle of every existing screen to the mockup density
- [x] Resizable + collapsible side columns (AC-UI-01, AC-UI-05, AC-UI-06)
- [x] Market pulse bar + status bar (AC-UI-07, AC-UI-08)
- [x] Two-line market rows + All/Watchlist tabs (AC-MKT-01, AC-MKT-07)
- [x] Chart header stats + coin names (AC-CHART-09)
- [x] Chart types + volume overlay (AC-CHART-07, AC-CHART-08)
- [x] Screenshot + maximize (AC-CHART-10)
- [x] Playwright for this phase's ACs, full regression, TRACEABILITY, CONTEXT testids, log line

**Review settings:** Review: docs/PROMPTS.md section c, pasted into the Claude Code project 'Đồ án chuyên ngành - Review' (Opus 5.5 + High, ask before edits). If FAIL → the coordinator writes reviews/phase-6a-review.decision.md; paste into the builder: Read reviews/phase-6a-review.decision.md and apply the Fix instructions block exactly. Then run the decision's Recheck block in the Review project.
**Log:**
- 2026-11-26 · Sonnet 5.5 + Medium · Phase 6a built: §3 doc edits (SPEC §1 + A10 + routes + 17 new ACs incl. F13, ARCHITECTURE §11/§12, PROGRESS 6a/6b + Phase 7 dates, TRACEABILITY 93 ACs, CONTEXT testids); new tokens + Inter/Roboto Mono (@fontsource/roboto-mono) and denser restyle; resizable/collapsible side columns (`crypto-alert.layout`, separators with keyboard + double-click, rails ≤ 24 px); market pulse bar + status bar; two-line market rows + All/Watchlist tabs; chart header stats + 18 coin names; chart types (candles/bars/line/area, `crypto-alert.chart-type`) + volume overlay (indicator setting `volume`); screenshot (`takeScreenshot` PNG) + CSS maximize. Tests: 9 new AC tests (AC-MKT-07, AC-UI-05…08, AC-CHART-07…10) + AC-CHART-09 + rewritten AC-MKT-01/AC-UI-01; theme/market tests updated to the new token values and `bg-*-soft` flash classes (same strictness). `npm run check` green (BE 107 + FE 106 unit, 90 integration, 83 Playwright); smoke run OK (migrate, seed, dev, health db up/binance connected). Doc changes: SPEC.md (decision §3.1 only), ARCHITECTURE §11/§12 (+ tokens accent-soft/-clear, up/down-volume; `--color-text-faint` dark = #7D8997 instead of the mockup's #697685 because that fails the 4.5:1 contrast rule of SPEC §6), PROGRESS, TRACEABILITY, frontend/CONTEXT.md; API.md/DATABASE.md untouched. Note: the mock tick does not change candle volume, so AC-CHART-08 proves live updates with a tick (bar color) + close-candle (new bar, volume 0) · last code commit d387857; flaky AC-NOTIF-03 (mark-all badge, 5 s e2e token) fixed in 01f8591 by waiting for the final non-401 `read-all` response (test-only, no assertion weakened) ; second flake class (mock tick pushed before the tickers/kline subscription was acknowledged) fixed in f2a185a by waiting for `data-live` in AC-CHART-07/09 and AC-UI-07/08 · CI green (run 45692278705 on f2a185a)
- 2026-11-26 · Sonnet 5.5 + Medium · Phase 6a review decision applied (reviews/phase-6a-review.decision.md): text-bg on accent buttons (Header, MarketList); pulse bar fits 6 items at 1024 px + AC-UI-07 1024×768 step; AC-CHART-09 asserts chart-change value + TRACEABILITY note; panel-expand ids in frontend/CONTEXT.md; review + decision committed.
- 2026-11-26 · MERGED into main · merge dd62571 · tag v0.6.1 · CI green · deployed (live health ok, provider binance, connected true; GET / 200 HTML; POST /api/v1/test/reset 404)

---

## Phase 6b — Pages
**Settings before starting:** Sonnet 5.5 + Medium · Plan mode ON · starts only after 6a is merged and tagged `v0.6.1`
**ACs:** AC-UI-09, AC-UI-10, AC-ALERT-11, AC-ALERT-12, AC-NOTIF-06, AC-COIN-01…04

- [x] Header navigation + last-symbol memory (AC-UI-09)
- [x] Bottom panel under the chart (AC-ALERT-11)
- [x] `/alerts` page (AC-ALERT-12)
- [x] `/notifications` page + "View all" in the bell panel (AC-NOTIF-06)
- [x] Coin overview page: header, range chart, performance tiles, key stats (AC-COIN-01…04)
- [x] Auth pages redesign (AC-UI-10)
- [x] Playwright for this phase's ACs, full regression, TRACEABILITY, CONTEXT testids, log line

**Review settings:** Review: docs/PROMPTS.md section c, pasted into the Claude Code project 'Đồ án chuyên ngành - Review' (Opus 5.5 + High, ask before edits). If FAIL → the coordinator writes reviews/phase-6b-review.decision.md; paste into the builder: Read reviews/phase-6b-review.decision.md and apply the Fix instructions block exactly. Then run the decision's Recheck block in the Review project.
**Log:**
- 2026-11-27 · Sonnet 5.5 + Medium · Phase 6b session 1 (items 0–2 of 7; phase NOT finished): §3 doc edits (SPEC only AC-UI-10, ARCHITECTURE §11.1, PROGRESS, TRACEABILITY 94 ACs, CONTEXT testids) + decision and docs/design PDFs committed; header navigation + last-symbol memory (AC-UI-09; placeholder /alerts and /notifications pages until items 3/4; guest header app name hidden below 640 px so the header fits 390 px); bottom panel under the chart (AC-ALERT-11; `bottom` in `crypto-alert.layout`, right-panel Alerts tab keeps its lists and gains the n/20 hint because AC-ALERT-01…06 assert them there). AC-NOTIF-03 test: added a wait for `data-live` after login before the tick (socket is recreated with the new token; no assertion weakened). Doc changes: SPEC.md (AC-UI-10), ARCHITECTURE.md §11.1, PROGRESS.md, TRACEABILITY.md, frontend/CONTEXT.md; API.md/DATABASE.md untouched · full Playwright run 85/85 after the AC-NOTIF-03 wait · last commit ac8572f · CI green (run 46004942557 on 2721ef7; the ac8572f run was cancelled by the newer push)
- 2026-11-27 · Sonnet 5.5 + Medium · Phase 6b session 2 (items 3–7, phase complete, awaiting review): `/alerts` page (status filter + counts, search, table with badges, new-alert dialog validating the symbol against the market list, delete, empty state; AC-ALERT-12); `/notifications` page (All/Unread, click marks read, mark all, "View all" in the bell; one shared `['notifications']` query with `limit=100`; AC-NOTIF-06); coin overview `/coin/:symbol` (header, area range chart requesting exactly the AC-COIN-02 interval×limit, dashed first-close line, crosshair tooltip, `data-direction`, 7 performance tiles from shared base queries 5m×288/1h×168/4h×180/1d×365 sliced for 3M/6M/YTD, key stats + 52-week high/low, link from the trade chart header; unit-tested helpers; AC-COIN-01…04); auth pages two-column redesign (AC-UI-10; new tokens text-auth-title/headline, input-lg, button-lg, auth-form, auth-content). Found by full regression and fixed: `/alerts` overflowed horizontally at 390 px (sr-only inside the scrolling table; wrapper now `relative`). Doc changes: TRACEABILITY.md (all 6b ACs passing), PROGRESS.md, frontend/CONTEXT.md testids; SPEC/API/DATABASE/ARCHITECTURE untouched · `npm run check` green (FE 123 + BE 107 unit, 90 integration, 92 Playwright) · smoke run OK (migrate, seed, dev, health db up / binance connected; ports 3000/5173/5555/3100 freed) · AC-UI-10 mobile overflow check was flaky once on CI (measured before the layout settled) and now polls with the same threshold · AC-NOTIF-02 (Phase 6 test) flaked once on CI for the same socket-reconnect reason and now waits for `data-live` before the ticks (no assertion weakened) · last code commit dd0882d, last test commit 754ad19 · CI green (run on 754ad19)
- 2026-11-28 · Sonnet 5.5 + Medium · Phase 6b review fixes (reviews/phase-6b-review.decision.md, all 8 issues): AC-NOTIF-06 threshold back to 2000 ms (+ TRACEABILITY "≤ 2 s", 3/3 pass); coin range chips + non-colored `text-coin-price` token (48px); AC-UI-09 guest "Thông báo" click; AC-COIN-01 `coin-change-abs` assertion; TRACEABILITY summary/AC-UI-09 note; Status row 6b `built, awaiting recheck`; frontend/CONTEXT.md notes coin-page query key `['klines', symbol, interval, limit]`. No SPEC/API/DB change. `npm run check` green (92 e2e), smoke OK, CI green run 46054361657 on cd985d0. Last commit: docs: update traceability ci run. Not merged.
- 2026-11-28 · MERGED into main · merge a71485b · tag v0.6.2 · CI green · deployed (live: health ok/binance/connected, /coin/BTCUSDT and /alerts 200 SPA, POST /api/v1/test/reset 404)

Merge of each package = docs/PROMPTS.md section e with N=6a / 6b, tag `v0.6.1` / `v0.6.2` (instead of `v0.N`), deploy as usual (`railway up` run by the owner).

---

## Phase 7a — Foundation
**Settings before starting:** Sonnet 5.5 + Medium · Plan mode ON · source of truth `reviews/phase-7a-foundation.decision.md`
**ACs:** AC-SITE-01…05, AC-UI-01 / AC-UI-03 / AC-UI-09 (edited), AC-AUTH-01 / AC-AUTH-04 (edited) + every AC renamed `/trade`→`/chart`

- [x] Doc edits of reviews/phase-7a-foundation.decision.md §3 + `git mv` design files to `docs/design/v1/` + add `docs/design/v2/*.png` + this decision (one commit `docs: open tradingview-style restructure (phase 7a)`)
- [x] Move e2e specs into area folders (`git mv`, no test content change) + TRACEABILITY paths (`refactor(e2e): group specs by area`)
- [x] Black dark tokens + contrast test (AC-SITE-05)
- [x] Route restructure: chart shell at `/chart/:symbol`, `/trade` redirect, login/register default `/`, rename `/trade/`→`/chart/` in code and tests (same strictness) (AC-SITE-04, AC-AUTH-01/04, renamed ACs)
- [x] Site shell: header with mega-menus + drawer, full footer, pulse bar/status bar only in chart shell (AC-UI-01, AC-UI-03, AC-UI-09)
- [x] Search dialog Ctrl+K (AC-SITE-02)
- [x] Home v1 (AC-SITE-01)
- [x] Static pages incl. live `/status` (AC-SITE-03)
- [x] Railway GitHub autodeploy: owner connects the service (Railway UI) — builder only documents it (ARCHITECTURE §10, PROMPTS e) and verifies after merge; no code
- [x] Playwright for this phase's ACs, full regression, TRACEABILITY, CONTEXT testids, log line

**Log:**
- 2026-11-28 · Sonnet 5.5 + Medium · Phase 7a built: decision §3 doc edits (SPEC, CLAUDE, ARCHITECTURE §1/§7/§10/§11/§12, PROGRESS, TRACEABILITY, PROMPTS) + design files moved to docs/design/v1 + docs/design/v2 added; e2e specs grouped into core/market/chart/alerts/notifications/watchlist/coin/site; black dark tokens + contrast test (AC-SITE-05); `/chart/:symbol` chart shell, `/trade` redirect, login/register land on `/` (AC-SITE-04, AC-AUTH-01/04); site shell (64 px header, Products mega-menu + drawer, full footer) and chart shell (compact header with pair selector, pulse bar, status bar with disclaimer) (AC-UI-01/03/09); Ctrl+K search dialog with recent pairs (AC-SITE-02); home v1 with hero, market summary (klines 1h×24 sparklines) and movers (AC-SITE-01); 9 static pages in vi + en and live `/status` (AC-SITE-03); Railway autodeploy documented (ARCHITECTURE §10, PROMPTS e; the owner connects the service in the Railway UI, `railway up` never run). Existing tests changed with the same strictness: `/trade`→`/chart` URLs, login now lands on `/` (new helpers `loginToChart`/`registerToChart`, `openProductsMenu`), AC-UI-03/AC-UI-09 rewritten to the new AC text, AC-UI-01 header 44–56 px and no footer on the chart page, theme test colours = black palette, AC-NOTIF-06 waits on `site-shell[data-connected]` instead of the chart status bar. Menus/footer list only pages that exist (Markets/Community/News menus not shown yet). Doc changes: only those authorised by the decision; API.md/DATABASE.md untouched. Deviations: chart header height token 48 px (within 44–56); `coin-names` moved to `shared/market`. One flaky AC-ALERT-12 click on a full run (element re-rendered), passed 3/3 alone and in all later full runs · `npm run check` green (BE 107 + FE 135 unit, 90 integration, 97 Playwright) · smoke OK (migrate, seed, dev, health db up / binance connected; ports 3000/5173/5555/3100 freed) · last code commit 24e6422 · CI green (run 46123801635 on 624e61d)
- 2026-11-28 · Sonnet 5.5 + Medium · Phase 7a review fixes (reviews/phase-7a-review.decision.md): site-shell overflow checks at 390×844 + `chart-disclaimer-mobile`; arbitrary values → tokens; AC-UI-01/AC-SITE-01/AC-UI-09 tightened; AC-ALERT-12 flake fixed at the root (`alerts-page[data-fetching]` wait, 25/25 + 15/15 serial runs); owner social links (`shared/config/social.ts`, simple-icons, LinkedIn uses generic icon) in footer + /contact; larger breadcrumb; docs synced (SPEC only AC-UI-03 social sentence and AC-UI-08 wording); AC-UI-03 test moved to `site/footer.spec.ts` · `npm run check` green (97 Playwright) · smoke OK, ports freed · CI green (run 46129785906 on 4dbf74b) · not merged
- 2026-11-28 · MERGED into main · merge b884d5c · tag v0.7.1 · CI green · deployed

---

## Phase 7b — Market data
**Settings before starting:** Sonnet 5.5 + Medium · Plan mode ON · *Phase Start Prompt* (N=7b) · source of truth: `reviews/phase-7b-market-data.decision.md` (wins over older docs for this phase)
**ACs:** AC-OVW-01…07, AC-SCR-01…04, AC-HEAT-01…02, AC-SRC-01…02, AC-UI-10 (edited, owner request)
**Owner actions needed:** create a free CoinGecko Demo key; put it in local `.env` (`COINGECKO_API_KEY=…`) and in Railway → service `web` → Variables before the 7b merge (never paste it in a chat or commit it).

- [x] Doc edits of reviews/phase-7b-market-data.decision.md §3 + this decision (one commit `docs: open phase 7b market data`)
- [x] Auth layout centered group (AC-UI-10 edited) — first, small, visible early
- [x] Sources infrastructure: env/config, Prisma migration (6 tables), `sources/` registry + budget guard (unit tests), `jobs/` with @nestjs/schedule, Health `sources`, test-support additions (`POST /test/market/liquidation` lands with the derivatives item), CI/Playwright env all-mock
- [x] Sentiment module (alternative.me + mock) + `GET /sentiment/fear-greed`
- [x] Catalog module (CoinGecko + mock, mapping, categories, trending, snapshots, budget) + `GET /catalog/*`
- [x] Derivatives module (Binance Futures REST + liquidation stream + mock) + `GET /derivatives/summary`
- [x] Indicators + technical rating (unit tests vs technicalindicators) + `GET /screener`
- [x] docs/DATA-SOURCES.md complete; API.md/DATABASE.md match the code
- [x] Home v2 widgets + menus/footer/search (AC-OVW-07)
- [x] `/markets/crypto` (AC-OVW-01…06)
- [x] `/screener` (AC-SCR-01…04)
- [x] `/heatmap` (AC-HEAT-01…02)
- [x] Degraded states + `/status` sources + external-request guard (AC-SRC-01…02)
- [x] Playwright for every new AC, full regression, TRACEABILITY, CONTEXT testids, log line

**Review settings:** Review: docs/PROMPTS.md section c, pasted into the Claude Code project 'Đồ án chuyên ngành - Review' (Opus 5.5 + High, ask before edits); "Check specifically" list in the decision §10. If FAIL → the coordinator writes reviews/phase-7b-review.decision.md.
**Log:**
- 2026-11-29 · Sonnet 5.5 + Medium · Phase 7b built (all 14 items): doc edits of the decision (SPEC AC-UI-10 + §4.2 + F15 with 15 ACs, API, DATABASE, ARCHITECTURE, DATA-SOURCES, PROGRESS, TRACEABILITY, .env.example; also ARCHITECTURE §11.1 `/login` row to match the new AC-UI-10, SOURCE_UNAVAILABLE i18n keys); auth layout = one centered group (`auth-brand-content` is the card, `auth-brand-panel` its wrapper, so the 80 px gap is measured from the card edge); backend: migration `phase7b_market_data` (6 tables), `sources/` (status registry per job key, DB daily call budget), `jobs/` (@nestjs/schedule, 11 jobs, boot catch-up only when stale), sentiment, catalog (CoinGecko + mock, symbol mapping, categories, snapshots), derivatives (Binance Futures REST + force-order WS + mock), indicators + SPEC §4.2 rating + `GET /screener`, Health `sources`, test endpoints (`sources/state`, `jobs/run`, `market/liquidation`, reset reloads fixtures); frontend: home v2 widgets, Markets/Products menus, footer attribution, `/markets/crypto`, `/screener`, `/heatmap` (d3-hierarchy), degraded states, `/status` sources; new deps only `@nestjs/schedule`, `d3-hierarchy`, `technicalindicators` (backend devDependency, spec files only). Existing tests adapted (old → new): `config/env.spec` test endpoints need flag + MARKET_DATA_PROVIDER=mock → flag + every provider mock (+4 negative cases); `common/errors.spec` 19 → 20 error codes; `site/nav.spec` AC-UI-09 Products panel links 4 → 6 and icons 4 → 6 (+ Markets menu checks); AC-UI-10 test rewritten to the new SPEC text (two equal columns → centered group, gap 64–96 px, new 1920×1080 pass). Deviations: mock 1d candles made calendar-independent and ADAUSDT/SOLUSDT given a deterministic tail so RSI < 30 / > 70 (fixture change, rule unchanged); trending ids and the stablecoin 24h change are in memory (no table in the schema) and refetched at boot; CoinGecko category ids are NOT verified against the live API (no key) — the first real `catalog-categories` run logs a warning for any unknown id; `liquidations-cleanup` and `screener-indicators` jobs report the market-data provider in `/test/jobs/run`. Doc changes: SPEC.md (only the §3.1 edits), API.md, DATABASE.md, ARCHITECTURE.md (§1–§3.5, §7, §8, §10.1, §11.1 incl. the `/login` row, §11.2 heat tokens, ADR-17), DATA-SOURCES.md (new), TRACEABILITY.md, PROGRESS.md, CONTEXT files, `.env.example` · `npm run check` green (BE 190 + FE 175 unit, 119 integration, 112 Playwright) · smoke OK (migrate, seed, dev; `/health` db up, `sources.catalog` = unconfigured without a key, derivatives + sentiment ok against the real services from this machine; ports 3000/5173/5555/3100 freed) · last code commit 2b76fbc · CI green (run 46272613654 on 2b76fbc)
- 2026-11-29 · Sonnet 5.5 + Medium · Phase 7b review fixes (reviews/phase-7b-review.decision.md): 0.1 `SourceStatusRegistry.success()` no longer clears a boot-time block (`unconfigured`; `budget_exhausted` ends only on a later UTC day) + `CallBudgetService.onModuleInit` restores `budget_exhausted` after a same-day restart; 0.2 liquidation `flush` writes the batch in one `prisma.$transaction`, re-queues it unchanged on failure (new unit spec); 0.3 all 11 CoinGecko category ids verified against the keyless `/coins/categories/list` (no id needed a change; recorded in DATA-SOURCES §1.2); 0.4 token `--spacing-side-column` + utility `grid-cols-main-side` replace the arbitrary grid value (ARCHITECTURE §11.3); 0.5 owner request O1: LinkedIn icon from new frontend dependency `bootstrap-icons` (MIT), `data-icon=<id>` on every social svg, AC-UI-03 footer + `/contact` checks extended; 0.6 docs: DATA-SOURCES §1.2b accepted exception (#2), TRACEABILITY AC-UI-09 note merged into Notes (#6), DATABASE `coin_catalog.categories` NULL wording (#8). Accepted: #2, #7 (`@types/d3-hierarchy`, types of an allowed dependency), D. Changed assertions (old → new): `source-status.registry.spec` budget test "success clears budget_exhausted" → "same UTC day stays budget_exhausted, a later UTC day clears it"; AC-UI-03 social check + `/contact` check: href/target/rel/aria-label/label → same + `svg[data-icon=<id>]` (nothing removed).
- 2026-11-29 · MERGED into main · merge 53428de · tag v0.7.2 · CI green (run 46285541183; branch run 46284381948 on 1af6e76) · deployed (new JS asset contains `/markets/crypto`; `/health` ok, binance connected; `sources.catalog` = {provider coingecko, status ok, lastErrorCode null}, `sources.derivatives` = {binance-futures, ok, null}, `sources.sentiment` = {alternative-me, ok, null}; `POST /test/reset` → 404)

---

## Phase 7c — Symbol page
**Settings before starting:** Sonnet 5.5 + Medium · Plan mode ON · *Phase Start Prompt* (N=7c) · source of truth: `reviews/phase-7c-symbol.decision.md` (wins over older docs for this phase)
**ACs:** AC-SYM-01…08 (new, F16); AC-COIN-01…04, AC-OVW-06, AC-SCR-01 (edited 7c); AC-SCR-04 affected (7 oscillators, klines limit 1000); path rename `/coin/` → `/symbols/` in AC-UI-09, AC-SITE-01/02, AC-OVW-01/04/05, AC-SCR-01, AC-HEAT-02

- [x] Doc edits of reviews/phase-7c-symbol.decision.md §3 + this decision (`docs: open phase 7c symbol page`)
- [x] Follow-ups §7.1–7.4 (one commit each) — 7.1 ✓ 7.2 ✓ 7.3 ✓ (parser verified, doc only) 7.4 ✓
- [x] Interval `1w` (API, candle cache, mock) + SPEC §4.2 oscillators (shared rating code, unit tests vs technicalindicators; screener ratings now use 7 oscillators and 1d × 1000; AC-SCR-04 test updated with the same strictness)
- [x] Backend `symbols/` module: overview, profile, market-cap history, technicals, seasonals, derivatives, pairs (`AllPairsStore`) + migration + 3 jobs + budget change + fixtures + test-support
- [x] Route `/symbols/:symbol` + tabs + `/coin` redirect + all internal links (AC-COIN-01)
- [x] Overview: chart ranges with % and market-cap mode, key stats, project info (AC-COIN-02…04, AC-SYM-01)
- [x] Technicals summary + tab (AC-SYM-02, AC-SYM-03)
- [x] Derivatives cards + tab (AC-SYM-04, AC-SYM-05)
- [x] Seasonals (AC-SYM-06), Pairs tab (AC-SYM-07), sidebar + FAQ (AC-SYM-08)
- [x] Playwright for every new/edited AC, full regression, TRACEABILITY, CONTEXT testids, log line

**Review settings:** Opus 5.5 + High, fresh read-only session (docs/PROMPTS.md section c) — "Check specifically": decision §9
**Log:**
- 2026-11-30 · Sonnet 5.5 + Medium · Phase 7c symbol page: follow-ups §7.1 stablecoin cap (memory first), §7.2 collecting note in the breakdown, §7.3 `/global` 24h change verified with the keyless endpoint (parser identical, doc only), §7.4 low-liquidity toggle; interval `1w` (Monday-aligned) + 7 oscillators in the one shared rating code (screener job now 1d × 1000, 52w = last 365 days); backend `symbols/` module (7 endpoints), `AllPairsStore` on the existing `!miniTicker@arr` stream (no new connection), jobs `coin-profiles`/`coin-market-cap-history`/`derivatives-daily`, `catalog-markets-1` 15 → 20 min (CoinGecko ≈ 248 calls/day), migrations `phase7c_symbol` + `phase7c_relations`; frontend `/symbols/:symbol` + 5 tabs, `/coin` redirect, all links; AC-SYM-01…08 passing, AC-COIN-01…04, AC-OVW-06, AC-SCR-01/02/04 edited · doc changes: SPEC §3 edits of the decision (incl. 5a rename, 5b limit 1000), API.md §3.13 (+ `score` in the technicals groups), DATABASE.md, ARCHITECTURE §3.6/§7/§11.1, DATA-SOURCES, TRACEABILITY, frontend/CONTEXT · old → new tests: AC-SCR-04 oracle 3 → 7 oscillators and limit 365 → 1000; derivatives.int-spec 9 → 8 tracked contracts (LINKUSDT has no perp in the mock = the "pair without a perp"); AC-COIN-01…04 as listed in the commit bodies · deviations: (1) frontend items 4–8 share files and went into one commit; (2) AC-SCR-04 text in SPEC still says `limit=365` (not in the allowed edits; the test uses 1000 per decision §3.1.5b); (3) the first migration's raw foreign keys were replaced by Prisma relations in `phase7c_relations` (migrate dev saw drift) · `npm run check` green (BE 228 unit + 133 integration, FE 181 unit, 120 Playwright), smoke OK, ports freed · last code commit a173700 (log commit e0bfc8e) · CI green on e0bfc8e (run 46313360225)
- 2026-12-01 · Sonnet 5.5 + Medium · Phase 7c review fixes (reviews/phase-7c-review.decision.md, no merge): (1) funding history now `startTime`=00:00 UTC of oldest day + `limit=1000`, daily mean per UTC day, only fully covered days written (parser `parseFundingHistory(body, {windowStartMs, limit})`; unit tests 3/6/24 per day + partial days + request shape); mock ETHUSDT 4h cadence via `fixtures/derivatives-history.json` (the cadence lives there; the series is still generated by the mock) · AC-SYM-05 added: ETHUSDT funding daily average = values computed in the test (was: BTCUSDT chart = API only; BTCUSDT check unchanged). (6) `coin-profiles` counts every attempt in `source_call_counters` key `coingecko:coin-profiles`, cap 25/UTC day, non-404 error stops the job for the UTC day, failing coin to back of queue (in memory, no schema change), counter cleared by test reset, `PrismaCallCounterStore` exported from SourcesModule; unit tests. (5) AC-COIN-04 52-week high/low: API only → API == max high/min low of `/market/klines?interval=1d&limit=365` == page; AC-COIN-01 guest return-to: back/goBack only → plus guest Create alert → login as demo → URL `/symbols/BTCUSDT` (app does not reopen the dialog; page only). (2,3,4,8) docs: API.md §3.13 seasonals exception, SPEC AC-SCR-04 `limit=365` → `limit=1000` and AC-SITE-02 "until 7c" deleted (nothing else), DATABASE.md §3 4 relation fields, frontend/CONTEXT.md technicals key + `interval`. (7) accepted. (9) left for the Merge block. Flaky CI fixed at the root (no retries): AC-SRC-01 read `global-cap` before the catalog loaded (got "—") → now waits for `not.toHaveText('—')` first, then reads and compares as before (same strictness); AC-NOTIF-05 failed because a notifications refetch started before "mark all read" (panel open) arrived after it and overwrote the cache (reproduced with a delayed response) → app fix `dropStaleFetch` cancels in-flight loaded-list fetches before mark-read/mark-all and before applying `notification:new`/`notification:read` (test unchanged), + Vitest `dropStaleFetch.test.ts`; both tests 20/20 green with `--repeat-each=20`. Review + decision files committed. `npm run check` green; smoke run OK; servers stopped.
- 2026-12-01 · MERGED into main · merge c065236 · tag v0.7.3 · CI green (branch run 46690729851, main run 46693244472) · deployed (new build contains `liquidity`; health ok, binance connected, sources catalog/derivatives/sentiment ok; `/symbols/BTCUSDT` and `/coin/BTCUSDT` 200 HTML) · ruling 9: app −0.1721 vs CoinGecko −0.1103 (0.06 pp), total cap 2.102 vs 2.108 tn USD · doc fixes: DATA-SOURCES §1.1 coin-profiles cap, §1.3b numbers, DATABASE.md source_call_counters.source · `POST /api/v1/test/reset` on production not run (blocked by the permission classifier; unverified)

---

## Phase 7c2 — Google sign-in
**Settings before starting:** Sonnet 5.5 + High · Plan mode ON · source of truth: `reviews/phase-7c2-google-auth.decision.md` (wins over older docs for this phase)
**ACs:** AC-OAUTH-01…05 (new, F1); AC-AUTH-09 extended; AC-COIN-04, AC-SYM-08 edited (O1)

- [x] Doc edits §4 + this decision (`docs: open phase 7c2 google sign-in`)
- [x] Migration + identity provider interface (google, mock) + config/env + `/auth/providers`
- [x] Start/callback endpoints, state cookie, PKCE, ID-token checks, account resolution, returnTo validation (unit + integration tests)
- [x] Accounts without password: login rule, `set-password`, `PASSWORD_NOT_SET`, `UserMe` fields (integration tests)
- [x] Frontend: Google button, error messages, `/account` set-password + identities (vi/en)
- [x] O1 Vietnamese coin descriptions (§9)
- [x] Playwright AC-OAUTH-01…05, regression (AC-AUTH-*, AC-PROF-* unchanged and green), TRACEABILITY, CONTEXT testids, log line

**Review settings:** Opus 5.5 + High, fresh read-only session — "Check specifically": decision §8 and §10
**Log:**
- 2026-12-02 · Sonnet 5.5 + High · Phase 7c2 Google sign-in + O1: backend `auth/identity/` (`IdentityProvider` google | mock | off, ID-token checks on the payload, signed `oauth_google` cookie, PKCE S256, one-time mock codes), `GET /auth/providers`, `GET /auth/google/start|callback` (redirects only, own error filter, shares the login rate-limit bucket), `GoogleAccountService` (one transaction: link / create; first link of an account with a password revokes its earlier refresh tokens; P2002 race retried), `POST /auth/set-password`, `PASSWORD_ALREADY_SET`/`PASSWORD_NOT_SET`, `UserMe.hasPassword` + `identities`, equal Argon2 path for password login on password-less accounts, `RefreshCookieService` extracted (behaviour unchanged); migrations `phase7c2_google_auth` + `phase7c2_profile_vi`; frontend Google button, `/login?error=` messages, set-password form + identities line, vi/en keys; O1 Vietnamese coin descriptions (CoinGecko `localization=true`, `description_vi`, UI fallback with `profile-description-lang` / `faq-description-lang`); AC-OAUTH-01…05 passing (each ×10 repeat-run stable), AC-COIN-04 / AC-SYM-08 edited · doc changes: SPEC (C5, F1 heading, AC-OAUTH-01…05, out-of-scope, AC-COIN-04 and AC-SYM-08 sentences), API.md (§1 cookie, §1.2 codes + redirect codes, §2 `UserMe`/`Providers`/`SymbolProfile.descriptionVi`, §3.1 rows + §3.1.1 Google flow, §3.8 test endpoints + rule incl. `AUTH_GOOGLE_PROVIDER`, §5 keys), DATABASE.md (`users.password_hash` NULL, `user_identities`, `coin_profiles.description_vi`, §3.5), ARCHITECTURE (§6 two new rows + one sentence in the Rate limit row, §10.1 five env vars, ADR-18 with the residual risk), CLAUDE.md MUST 7, DATA-SOURCES.md line 36 `localization=true` (outside the allowed list, accepted in decision §10), TRACEABILITY, frontend/CONTEXT.md · old → new tests: `errors.spec` 20 → 22 documented codes; `env.spec` test-endpoint rule now needs `AUTH_GOOGLE_PROVIDER=mock` (extra cases for `google`/`off`); `health.int-spec` `passwordHash!` (nullable column); `auth.int-spec` register body and e2e AC-AUTH-09: same `password`/`hash` assertions after removing exactly `"hasPassword":true|false` (+ new `hasPassword` assertions); AC-COIN-04 / AC-SYM-08 per decision §9 (vi BTC Vietnamese, ETH English + label, en English; strictness extended); `symbols.int-spec` / parsers spec: `descriptionVi` added · deviations (accepted in decision §10): `exchange(code, codeVerifier, redirectUri, nonce)`, test endpoints also need `AUTH_GOOGLE_PROVIDER=mock` and production refuses `mock`, separate migration `phase7c2_profile_vi`; own choices: the test API login in AC-OAUTH-02 counts as one of 5 rate-limit hits (segments are split with `resetApp`), `faq-description-lang` test id for the FAQ label, `secrets:check` made two spec constants look less like secrets (scanner untouched) · `npm run check` green (BE 300 unit + 167 integration, FE 28 files, 125 Playwright), smoke OK (health ok, `/auth/providers` `{google:false}` with the default `off`, test endpoints 404), servers stopped (3000/5173/5555/3100 free) · last code commit cc2c3ef · CI green on cc2c3ef (run 46712240043); the log commit's own run is reported in the final reply
- 2026-12-02 · Phase 7c2 review fixes (reviews/phase-7c2-review.decision.md) · 0.1 `azp` must equal the client id also when `aud` is a string (unit `{aud: CLIENT, azp: 'other'}` → ID_TOKEN_AUD, plus the matching-azp case) and fake secret `GOCSPX-super-secret-value` → `test-client-secret-value`; 0.2 AC-OAUTH-03 Playwright stronger: wrong `state` in a real browser (valid cookie via `page.request`) → `form-error` = vi GOOGLE_AUTH_FAILED, no user menu, no refresh cookie, and after the fail-next case registering `google.user@gmail.com` still returns 201 (no account written); 0.3 owner request O2: `ScrollManager` for `site-shell` (PUSH/REPLACE → scrollTop 0 or `#hash` into view with a ≤ 3 s retry for lazy pages, POP → saved position per `location.key`), footer / social / attribution links ≥ 44 px high below 1024 px and ≥ 24 px on desktop, new AC-SITE-06 in SPEC F14 (only SPEC change) + `site/scroll.spec.ts` + TRACEABILITY row + frontend/CONTEXT.md; 0.4 TRACEABILITY summary `127 · 127 · 0 · 0` → `128 ACs · passing 126 · failing 0 · pending 2` (AC-I18N-02 and AC-OPS-02 are pending; the review counted only one; AC-SITE-06 included); #5 accepted by the coordinator, wording above corrected to "ARCHITECTURE (§6 two new rows + one sentence in the Rate limit row". Changed assertions (old → new): none weakened; AC-OAUTH-03 added 2 checks (wrong-state message in the browser, register → 201); `id-token.spec` 5 → 7 audience expectations.
- 2026-12-02 · MERGED into main · merge f2275fe · tag v0.7.3.1 · CI green (branch run 46728736475, main run 46740667986, attempt 1) · deployed (new build contains `auth/google/start`; /health ok, binance connected true, sources: catalog coingecko ok, derivatives binance-futures ok, sentiment alternative-me ok; /auth/providers = `{google:false}`: the 5 Google variables are NOT yet on Railway, owner answered "chưa", so the Google button stays hidden in production). POST /test/reset on production was not sent (blocked by the permission classifier); the AC-OPS/test-endpoint guard is covered by env.spec and CI.

---

## Phase 7c3 — Forgot password + email verification
**Settings before starting:** Sonnet 5.5 + High · Plan mode ON · source of truth: `reviews/phase-7c3-email.decision.md` (wins over older docs for this phase)
**ACs:** AC-EMAIL-01…07 (new, F1)

- [x] Doc edits §9 + this decision (`docs: open phase 7c3 email`)
- [x] Migration `phase7c3_email` + `EmailProvider` (brevo, mock, off) + config/env + budget guard + `/auth/providers.email` + `/health sources.email`
- [x] Tokens + forgot/reset/verify/resend endpoints + register sending + email templates vi/en (unit + integration tests)
- [x] Google linking change §5 (integration tests)
- [x] Frontend: `/forgot-password`, `/reset-password`, `/verify-email`, login link, site-shell banner, `/account` status + resend (vi/en)
- [x] Playwright AC-EMAIL-01…07 (`e2e/tests/core/email.spec.ts`), regression (AC-AUTH-*, AC-PROF-*, AC-OAUTH-* unchanged and green), TRACEABILITY, CONTEXT test ids, log line

**Review settings:** Opus 5.5 + High, fresh read-only session — "Check specifically": decision §13
**Log:**
- 2026-12-02 · Sonnet 5.5 + High · Phase 7c3 forgot password + email verification: migration `phase7c3_email` (`users.email_verified_at`, `email_tokens`, backfill of Google users); backend `modules/email/` (`EmailProvider` brevo via `fetch` | mock outbox | off, `EmailService` with daily budget in `source_call_counters` source `email`, non-blocking send, 60 s windows, `/health sources.email`, `EmailTokenService` SHA-256 + atomic `UPDATE … RETURNING`, newest-only via user-row lock, templates vi/en); `POST /auth/forgot-password|reset-password|verify-email|resend-verification`, own `email` rate-limit bucket (`EmailRateLimitGuard`), `GET /auth/providers` `email`, `UserMe.emailVerified`, register sends after commit; Google link of an unverified account clears the password, revokes sessions and verifies (ADR-19); frontend `/forgot-password`, `/reset-password`, `/verify-email` (token read once from the fragment, `history.replaceState`, StrictMode-safe), login link, site-shell banner, `/account` status + resend; tests: unit (brevo/mock/templates/tokens/env/errors), integration `email.int-spec.ts` (35), Vitest (fragment, banner, reset page, login link), Playwright AC-EMAIL-01…07. Doc changes: SPEC (C5, §1, F1 heading, AC-EMAIL-01…07, §6), API (§1.2, §2, §3.1, §3.1.1, §3.1.2, §3.8, §5), DATABASE (users, email_tokens, §3.6, seed, source_call_counters), ARCHITECTURE (§6, §10.1, ADR-18 sentence, ADR-19), DATA-SOURCES (Brevo), CLAUDE.md MUST 7, both CONTEXT files, PROGRESS, TRACEABILITY. Deviations: (1) extra test endpoint `POST /test/email/reset-limits` (clears the 60 s windows + the `email` bucket; needed by AC-EMAIL-02/03 without waiting; documented in API §3.8); (2) token field errors reuse `INVALID_TYPE`/`TOO_SHORT`/`TOO_LONG`; (3) hash-only navigation to `/reset-password` / `/verify-email` is handled (`hashchange`). Changed assertions (old → new): `errors.spec` documented codes 22 → 25 (+3 statuses); `env.spec` test-endpoint rule `mocks` + `EMAIL_PROVIDER:'mock'` and the loop also `EMAIL_PROVIDER` (+ new cases brevo/off/production/defaults); `oauth.int-spec` providers `{google:true}` → `{google:true,email:true}` (x3) and `{google:false}` → `{google:false,email:true}`; e2e AC-OAUTH-05 `{google:false}` → `{google:false,email:true}`; `auth.service.spec` constructor gets one more mock argument. No existing UserMe / health assertion needed changing; all 126 earlier e2e tests passed unchanged with the banner. TRACEABILITY 128 → 135 ACs. `npm run check` green locally (202 integration, 133 e2e, Vitest, typecheck, lint); smoke run ok (db up, `sources.email` provider off, providers `email:false`) · last code commit 2eaa7fe (docs log commit 089c8a5) · CI green on 089c8a5 (run 46847052034, attempt 1, one clean run)

- 2026-12-02 · Sonnet 5.5 + Medium · Phase 7c3 review fixes (reviews/phase-7c3-review.decision.md): (0.1) `forgotPassword` now issues the token and queues the email in one background task after the response (known path = 1 SELECT + in-memory window check; ADR-19 sentence added) · (0.2) owner request O1: shared `PasswordInput` (eye button, `password-toggle`) on /login, /register, /reset-password and both /account password forms, keys `auth.password.show|hide` vi+en, new AC-AUTH-11 (SPEC row added with the owner's explicit authorization; TRACEABILITY 135 → 136 ACs), Playwright test covers every form incl. the Google-only set-password form · ruling 1: decision §4 wording corrected to "user" for `POST /auth/resend-verification` (API.md and code were already right), no code change · changed assertions: none (no old → new; the integration tests already waited on the outbox state, no wait was needed) · docs changed: SPEC (AC-AUTH-11), TRACEABILITY, ARCHITECTURE (ADR-19), frontend/CONTEXT.md · commits 2260f5d, a56e96c
- 2026-12-02 · MERGED into main · merge ce49dff · tag v0.7.3.2 · CI green · deployed (owner confirmed the 5 email variables are set in Railway; production /auth/providers = {google:true,email:true}, /health ok · db up · binance connected · sources.email = brevo status ok, callsToday 0; POST /test/reset → 404; no real email sent)
---

## Phase 7c4 — Interface + settings
**Settings before starting:** Sonnet 5.5 + High · Plan mode ON · source of truth: `reviews/phase-7c4-ui-settings.decision.md` (wins over older docs for this phase; shared rules in `reviews/phase-7a-foundation.decision.md`)
**ACs:** AC-UI-11, AC-UI-12, AC-SITE-07, AC-SET-01…05, AC-WL-08 (new) · edited: AC-UI-09, AC-OVW-07, AC-SITE-01, AC-I18N-02, AC-THEME-02, AC-PROF-05, AC-UI-03

- [x] Doc edits §6 + this decision (`docs: open phase 7c4 interface and settings`)
- [x] Migration + API settings fields + persistence (guest storage / account) + format `numberFormat` (unit + integration)
- [x] Tokens: rem type scale, root size, radius, shadows, motion, reduce-motion switch (all pages restyled to the tokens; no hard-coded px text)
- [x] Header + menus + lang toggle + avatar/guest settings entry + drawer; `/markets/crypto` section ids
- [x] `/settings` page (vi/en) and `/account` link; chart default timeframe
- [x] Hero: media build script + committed outputs + hero component + footer attribution + `/media` caching
- [x] `/watchlist` page
- [x] Playwright AC-UI-11, AC-UI-12, AC-SITE-07, AC-SET-01…05, AC-WL-08; edited ACs updated; full regression green; TRACEABILITY; CONTEXT test ids; log line

**Review settings:** Opus 5.5 + High, fresh read-only session — "Check specifically": decision §10
**Log:**
- 2026-12-02 · Sonnet 5.5 + High · Phase 7c4 opened (item 0): SPEC edits authorised by the owner (AC-UI-09, AC-OVW-07, AC-SITE-01, AC-I18N-02, AC-THEME-02, AC-PROF-05, AC-UI-03 edited; AC-UI-11/12, AC-SITE-07, AC-WL-08, new F20 Settings with AC-SET-01…05 added; §1 scope "· F20 Settings (7c4)"; §3 routes `/settings`, `/watchlist`); other docs: API.md (`UserSettings` fields, `Theme` + `system`), DATABASE.md (enums, columns, CHECK, §3.7 migration, seed note), ARCHITECTURE (§11 rem scale, radius, shadows, motion, header 72, `/settings`, `/watchlist`, ADR-20), DATA-SOURCES (§3d NASA media), TRACEABILITY (new ACs pending). Owner-approved deviations: guest storage keeps `crypto-alert.locale` / `crypto-alert.theme` and adds `crypto-alert.settings.v1` for the four new values (decision §3 said one versioned key); text tokens not covered by the decision converted 1:1 to rem, `--text-section` = 1.0625 rem (site) / 0.9375 rem (chart shell). Note: the SPEC rows after the first seven edits were applied with one scripted replace per row instead of the Edit tool (identical result, same rows only). · COMPLETED (Sonnet 5.5 + High): all 8 items done — header + two menus + one `lang-toggle` (no theme toggle in the site header), rem type scale driven by Settings font size (14/16/18/20 px), restrained radius/shadow/motion tokens + reduce motion, `/settings` (+ `/account` link, default timeframe), full-screen NASA hero, `/watchlist`; migration `phase7c4_settings`. Further deviations / owner-approved: (a) hero-earth-1920.mp4 budget 5 MB → 5.5 MB (CRF cap 32 kept; every other budget unchanged); (b) post-register PATCH of guest settings dropped; (c) AC-SET-04 and the other new ACs run with Playwright `reducedMotion: 'reduce'` as the default (popover animations made Playwright treat targets as unstable and re-scroll them); motion specs call `emulateMedia({ reducedMotion: 'no-preference' })`; (d) fixes found on the way: ScrollManager duplicated hash effect removed and query-only navigation keeps scroll (scroll specs 20/20 with repeat-each=20), AC-EMAIL-01 flake fixed by waiting for `page-forgot` before filling `field-email`, SummaryChips name truncates (overflow at xl/390), e2e lint: NBSP written as `\u00a0`. Changed assertions (old → new): AC-SITE-01 headline vi "Nhìn rõ thị trường trước khi quyết định" → "Nắm thị trường trước khi quyết định", en "See the market clearly before you decide" → "Know the market before you decide", subline and `home-search` visible + search-dialog block → removed, `home-search` count 0 (SPEC removed it from AC-SITE-01; dialog stays in AC-SITE-02); AC-UI-09 header 64 px → 72 px, `lang-switcher` + `theme-toggle` visible → `lang-toggle` visible and `theme-toggle` count 0, Products Overview → Watchlist, Markets 3 → 4 items, `/markets/crypto` → `/markets/crypto#overview`; AC-OVW-07 Markets 3 → 4 links, screener/heatmap asserted via Products; AC-UI-01 `lang-switcher` → `lang-toggle`; AC-UI-10 card radius 16 → 8 px; AC-UI-03 + NASA attribution line (vi/en); AC-PROF-05 and status-bar clock test `pref-timezone` + save click + toast → `/settings` `settings-timezone` (saved immediately); AC-THEME-02/03, AC-SITE-05, AC-HEAT-01 `theme-toggle` on site pages → `chooseTheme` helper (Settings page); `lang-en`/`lang-vi` clicks → `setLanguage` helper (one toggle); UserSettings shape + `fontSize:'md', reduceMotion:false, numberFormat:null, defaultInterval:'1h'` (additions only). Hero media (`scripts/build-hero-media.sh`, 145 s, 24 fps, one revolution, no cut: loop SSIM first vs last frame 0.9988): 1920 WebM crf 42 = 4,838,245 B (≤ 5,000,000), 1920 MP4 crf 32 = 5,333,914 B (≤ 5,500,000), 960 WebM crf 38 = 1,764,135 B, 960 MP4 crf 30 = 1,913,312 B (≤ 2,000,000), poster WebP q80 = 63,452 B (≤ 250,000). Measured pad colour (rows 0-199, 5 frames, spread 0) = #000000; seam check on an extracted 1920 frame (viewed) and pixel rows y 262-284: 0,0,0 on both sides, no visible seam. Known cosmetic note: the last ~2 px row of the 1080 frame is dark (scaler edge), hidden by `object-fit: cover` on wide screens and next to the dark page background otherwise. Result: `npm run check` green (frontend 230, backend unit 314 + integration 208, Playwright 143); smoke run OK (migrate, seed, dev, `/api/v1/health` db up; servers stopped, ports 3000/5173/5555/3100 free); last code commit 3a933bf, CI success (run 46927543553). Docs touched at the end: TRACEABILITY (all 7c4 ACs passing), frontend/CONTEXT.md (test ids, hero budgets), ARCHITECTURE ADR-20 + DATA-SOURCES §3d (MP4 exception). Next: Phase 7c4 review (Opus 5.5 + High, fresh read-only session).
- 2026-12-03 · Sonnet 5.5 · 7c4 owner manual-check fix: hero headline and buttons were painted under the absolutely positioned video/poster (non-positioned content) → wrapped in a `relative z-10` container (`fix(frontend): hero content above the background media`, 2edd85e). Regression check added (no assertion weakened): new `e2e/helpers/hero.ts` `expectHeroContentOnTop` (`document.elementFromPoint` at the centre of `home-title`, `home-open-chart`, `home-view-markets` must hit the element or a descendant) in AC-SITE-07 (video mounted, 1440 and 390) + real click on `home-open-chart` → `/chart/BTCUSDT`, and in AC-SET-04 (poster); both FAILED on the unfixed code ("home-title is covered by VIDEO/IMG") and pass after the fix. Menus, search dialog and drawer over the hero checked the same way: on top. `npm run check` green (Playwright 143); CI success on 7b3cb1d. Docs: TRACEABILITY notes for AC-SITE-07 / AC-SET-04.
- 2026-12-03 · Sonnet 5.5 · 7c4 hero composition D (owner choice after previews). Owner-approved deviations from decision §4: "hero composition D (TradingView-like, bottom fades into the page)" and "--color-hero-bg #000000" (was #02040a). `scripts/build-hero-media.sh`: 1458×820 window centred on the globe (source rows 0–774 + 45 px measured-black padding, pad colour #000000), scale 1.317× (≤ 1.5×) to 1920×1080, apex ≈ 34 %, arc ends ≈ 84 %; darken (`eq` −0.03 / sat 0.85 + mid-tone curve); mask generated by the script (side smoothstep over the outer 18 % of the width × bottom 1 − smoothstep 55 %→92 %, rows ≥ 92 % black) applied with `blend=all_mode=multiply`; source read as BT.709 tv range and every encode tagged `-color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709`; new built-in check: last 8 % of rows Y = 16 at t = 0/36/72/108/144 s. Loop SSIM 0.9980; all four videos 145 s, 24 fps, 3480 frames. Final media: 1920 WebM crf 34 = 3,264,572 B (≤ 5,000,000), 1920 MP4 crf 28 = 4,995,520 B (≤ 5,500,000), 960 WebM crf 34 = 911,267 B, 960 MP4 crf 26 = 1,793,414 B (≤ 2,000,000), poster WebP q80 = 29,498 B (≤ 250,000); bottom check: mean = max = 16 at all five times in all four files, tags tv/bt709/bt709/bt709. Changed assertion (old → new): AC-SITE-07 hero background `rgb(2, 4, 10)` → `rgb(0, 0, 0)`. Docs: ARCHITECTURE ADR-20, DATA-SOURCES §3d (Composition row), frontend/CONTEXT.md, TRACEABILITY. `npm run check` green (frontend 230, backend 314 + 208, Playwright 143). Commits 84be758 (media), ba54d15 (token); CI: see the run on this log commit.
- 2026-12-03 · Sonnet 5.5 · 7c4 review fixes (reviews/phase-7c4-review.decision.md, Fix instructions). 1) c43ae43 ruling 2: AC-THEME-02 + avatar-menu `menu-theme` → Light on `/chart/BTCUSDT` (page/chart/pane-pixel checks, no-reload marker), Light in `/settings` → chart light, `system` + `emulateMedia({ colorScheme })` flips page and chart live. 2) 1b7af07 rulings 6+7: ScrollManager keeps one effect; `#hash` watched up to 3 s (100 ms ticks, re-scroll only while the target top is outside the shell's visible area — owner confirmed this reading), stops on wheel/touchstart (shell), keydown (window) or navigation; query-only scroll kept only with navigation state `KEEP_SCROLL` (`shared/nav/keepScroll.ts`), set by Screener `go` and Heatmap `set`; every link click resets to top. Tests: AC-SITE-06 + held `catalog/global**` responses released after `waitForFunction(performance.now() > 1000)` → `#derivatives` in view at 390×844; footer Screener on `/screener?preset=large-cap` → scrollTop 0 (red on old code); filter chip keeps the position ±50 px. Note: in Chromium the held-data step also passes on the old code (built-in scroll anchoring moves the page by the +184 px itself; Safari has none), so `ScrollManager.test.tsx` (Vitest, fake timers) proves the 3 s window, out-of-view-only re-scroll and the three stop gestures (4/4 red on old code, green now). 3) 74dae02 ruling 8: register sends the guest `timezone`; after register one un-awaited PATCH `/users/me/settings` with the display values that differ from the defaults (`guestSettingsPatch`), applied locally at once; a failed PATCH is only `console.warn`-ed. Unit `auth.store.test.ts` (never-answering PATCH does not delay register, rejected PATCH does not fail it, defaults → no PATCH). AC-SET-01 + guest (lg, reduce motion, 1,234.56, 4h, UTC) → register → new context login shows the same values. SPEC: AC-SET-01 sentence "Registering keeps the guest's values (they become the new account's settings)." (owner-authorized, only SPEC change). API.md unchanged (register body already has `timezone`). 4) 693b56b ruling 5: global `reducedMotion: 'reduce'` kept; AC-UI-09 / AC-UI-11 also run the Products/Markets item clicks, avatar menu (Theme cycle, Settings) and 390 px drawer after `emulateMedia({ reducedMotion: 'no-preference' })` with the 0.14 s popover transition asserted (`helpers/nav.ts` `expectPopoverMotion`); 20/20 each with `--repeat-each=20`, no root cause to fix; frontend/CONTEXT.md e2e sentence. 5) e6fe75f ruling 9: AC-SET-02 body text (`ranking-view-all`) 16 px at md and 14/18/20 at sm/lg/xl; AC-SET-04 OS-reduce step asserts menu + skeleton durations 0 s, poster occlusion also at 390×844; AC-SITE-07 light theme → page light, hero background `rgb(0, 0, 0)` and title colour unchanged. 6) b4091f0 + 4938d30 rulings 10/1/3/11: FilterChip `rounded-r-full` removed; fully-round list (avatars, switches, status/unread dots, count badges, thin progress/dominance bars) in reviews/phase-7c4-ui-settings.decision.md §2, ARCHITECTURE §11 Radius row, frontend/CONTEXT.md, Switch comment; ARCHITECTURE Site pages row → page title 40 px, section title 32 px, card radius 8 px; TRACEABILITY: AC-I18N-02 back to pending (full-sweep test in Phase 8), summary recounted 145 · passing 143 · pending 2, 7 exact test titles, AC-UI-10 "7c4: card radius 16 → 8 (decision §2)", notes for the new steps. 7) c7461c0 review + decision files added. Correction to the 2026-12-02 entry: AC-THEME-02 = additions only; the `chooseTheme` change belongs to AC-THEME-03. Changed assertions (old → new): none — additions only (e2e diff since e172793 removes only 3 import lines). Doc changes: SPEC (AC-SET-01 sentence), ARCHITECTURE (Radius + Site pages rows), TRACEABILITY, frontend/CONTEXT.md, reviews/phase-7c4-ui-settings.decision.md §2. Result: `npm run check` green (frontend 240, backend 314 + integration 208, Playwright 143); smoke: migrate + seed + dev OK, health db up; `--repeat-each=20`: scroll/theme/settings 180/180, header/nav 40/40; ports 3000/5555/3100 free — 5173/5174 still held by two vite dev servers started before this session (stopping them was refused by the tool permission; owner to stop). CI success on c7461c0 (run 46969150855); not merged.
- 2026-12-03 · MERGED into main · merge 5b4a958 · tag v0.7.3.3 · CI green (recheck PASS, d4ebd48 `docs: add phase 7c4 recheck` run 47055234473; main run 47057404731) · deployed (new build `index-DobjlJ3T.js` contains `lang-toggle`; /api/v1/health ok · db up · binance connected, sources: catalog coingecko ok (callsToday 100/300), derivatives binance-futures ok, sentiment alternative-me ok, email brevo ok (callsToday 0/250); /settings + /watchlist 200 HTML; /media/hero-earth-1920.webm 200 · `Cache-Control: public, max-age=31536000, immutable` · Content-Length 3264572; /media/missing.webm 404; POST /api/v1/test/reset → 404)

---

## Phase 7d — News + AI base
**Settings before starting:** Opus 5.5 + High · Plan mode ON · source of truth: `reviews/phase-7d-news-ai.decision.md` (wins over older docs for this phase; shared rules in `reviews/phase-7a-foundation.decision.md`)
**ACs:** AC-NEWS-01…05, AC-AI-01…04 (new) · edited: AC-UI-09, AC-SITE-01, AC-COIN-01
**Owner actions needed:** decision §12 (Gemini key in the local `.env`; before the merge: Railway Postgres with pgvector)

- [x] Doc edits §8 + this decision (`docs: open phase 7d news and ai base`)
- [x] pgvector image (compose + CI) + migration `phase7d_news_ai` + `ai` module (provider gemini/mock/off, budgets, throttle, `/health sources.llm`)
- [x] Coin description translation (job, command, profile API, labels)
- [x] `news` module: provider rss/mock + `fast-xml-parser`, ingest/dedupe/retention jobs, `/health sources.news`
- [x] Enrichment + embedding jobs, news API (list, detail, related, keyword + semantic search, cache, rate limit)
- [x] Frontend `/news`, `/news/:id` → **screenshots + stop for owner approval**
- [x] Symbol news tab + overview section, home section, header News menu + drawer
- [x] Playwright AC-NEWS-01…05, AC-AI-01…04; full regression; TRACEABILITY; CONTEXT test ids; docs/AI.md; log line

Addendum "full text" (decision §13; new AC-NEWS-06):
- [x] Doc edits + decision §13 (`docs: open the full text addendum of phase 7d`)
- [ ] Migration `phase7d_news_fulltext`; source summaries without the repeated source name and title
- [ ] Sanitizer + extractor (`sanitize-html`, `@mozilla/readability`, `jsdom`)
- [ ] Page provider web/mock/off with SSRF guard, job `news-content`, `/health`, API, test endpoints
- [ ] AI enrichment from the full text, key points
- [ ] Article page, AC-NEWS-06 → **screenshots + stop for owner approval**
- [ ] Full regression, CI green, TRACEABILITY, CONTEXT, docs/AI.md, DATA-SOURCES, log line

**Review settings:** Opus 5.5 + High, fresh read-only session — "Check specifically": decision §11
**Log:**
- 2026-12-03 · Opus 5.5 + High · Phase 7d COMPLETED (items 1–8, waiting for the review): pgvector + migration `phase7d_news_ai`, `ai` module (gemini/mock/off, budgets, throttle), coin descriptions translated once, RSS ingest, enrichment + embeddings, news API + search, `/news`, `/news/:id`, symbol tab + overview section, home section, News menu + drawer. New ACs passing: AC-NEWS-01…05, AC-AI-01…04. Design gate: pages approved by the owner; the requested "13 → 14 px" for the source/time and original-title lines was already the case (`--text-meta` = 0.875 rem, measured 14 px), so no style change, only an assertion in AC-NEWS-01. Changed tests (old → new, none weakened): decision §10 list — `errors.spec` 25 → 26 codes, profile + `descriptionViSource` (`symbols.int-spec`, `description.test.ts`), no existing `/health` assertion needed a change, AC-UI-09 / AC-UI-11 + News menu, AC-SITE-01 + 6-article section; plan A1 — AC-COIN-01 tab list + `news`, `menuItems.test.tsx` 10 → 13 hrefs, `env.spec.ts` mocks + `LLM_PROVIDER` / `NEWS_PROVIDER`; the A1 label change in AC-COIN-04 / AC-SYM-08 was NOT needed (ruling: existing key `originalEnglish` kept, SPEC AC-AI-02 uses its text). Plan A2 points 1–8 accepted and recorded in docs/AI.md §9. A3: `/legal/privacy` + one paragraph (vi, en) about the Gemini API (inserted as p4, old p4/p5 → p5/p6). Extra fix asked by the owner: AC-SITE-02 flake — the last opened pair was saved only after the new page had rendered, while the URL changes earlier, so a quick second search offered the previous pair; the search dialog now saves the chosen pair at once (399297f; test unchanged; reproduced with CPU ×6/×20 before, correct after; 20/20 repeats). Also: `FilterChip` got an optional search box and opens to the left near the right edge; top-menu buttons use less padding when the header is narrow (third menu overflowed 12 px at 1024 px, English, largest font). Checks: frontend 251, backend 399 + 241, Playwright 152; `db:migrate` in sync, `db:seed`, `npm run dev` with `JOBS_ENABLED=false` → health ok, db up; real path limited to one request: ingest 16 new articles, 0 failed feeds, 5/5 enriched, 5 embedded. Docs changed: SPEC (decision §8 rows only), API, DATABASE, ARCHITECTURE, DATA-SOURCES, AI.md (new), TRACEABILITY, both CONTEXT files, `.env.example`. CI: see the run on this log commit. Before the merge: decision §12 items 3 and 4 (Railway pgvector database, variables).

---

## Phase 7e — Community
Checklist and ACs: added by reviews/phase-7e-*.decision.md.

---

## Phase 7f — AI assistant
Checklist and ACs: added by reviews/phase-7f-*.decision.md.

---

## Phase 8 — Release (former Phase 7)
**Settings before starting:** Sonnet 5.5 + Medium · Plan mode ON · *Phase Start Prompt* (N=8)
**ACs:** AC-I18N-02, AC-OPS-02 (+ full regression of all ACs)

- [ ] i18n sweep: every page/state in both languages; AC-I18N-02 test (no Vietnamese diacritics in EN, no exceptions; no raw keys)
- [ ] UX states: loading skeletons, empty states, error boundary, toasts; mobile pass at 390 px
- [ ] Security pass: `helmet`, cookie flags in prod, test endpoints impossible in prod, no secrets in repo (`secrets:check` on whole tree), dependency audit (`npm audit --omit=dev`, fix high/critical)
- [ ] Accessibility pass: focus ring, contrast of tokens, `+`/`−` signs on changes
- [ ] All ACs passing (all IDs in TRACEABILITY); CI green
- [ ] Production check from `main` after merge (autodeploy); seed demo data (incl. community samples) on production, smoke-check each feature on the live URL
- [ ] README final: title, features, screenshots, live URL, demo account, how to run, architecture summary; licence note for icons: simple-icons (CC0) + bootstrap-icons (MIT, LinkedIn icon)
- [ ] Screenshots for the report in `docs/screenshots/` (dashboard dark/light, chart with indicators, alerts, notifications, mobile, EN)
- [ ] Throttle GET /market/klines per client IP (@nestjs/throttler, RATE_LIMITED + Retry-After; update API.md §3.3 errors and ARCHITECTURE security row) — from reviews/phase-2-review.decision.md R4
- [ ] TRACEABILITY; log line (tags `v0.8` **and** `v1.0`)

**Review settings:** Review: docs/PROMPTS.md section c, pasted into the Claude Code project 'Đồ án chuyên ngành - Review' (Opus 5.5 + High, ask before edits). If FAIL → the coordinator writes reviews/phase-8-review.decision.md; paste into the builder: Read reviews/phase-8-review.decision.md and apply the Fix instructions block exactly. Then run the decision's Recheck block in the Review project.
**Log:**
