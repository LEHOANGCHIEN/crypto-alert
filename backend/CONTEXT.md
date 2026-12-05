# backend/CONTEXT.md — NestJS rules

Read with `CLAUDE.md`, `docs/API.md`, `docs/DATABASE.md`, `docs/ARCHITECTURE.md` §2–§9.

## Layering
| Layer | May | Must not |
|---|---|---|
| Controller / Gateway | Parse + validate DTOs, call one service method, return plain data (the interceptor wraps the envelope) | Touch Prisma, contain business rules, build envelopes by hand |
| Service | Business rules, transactions, throw `AppError(code)` | Know HTTP/Socket details, return Prisma `Decimal`/`Date` to clients without the serializer |
| Prisma (via `PrismaService`) | Data access | Be imported outside services |
| Provider (`MarketDataProvider`) | Talk to Binance / mock | Be used directly by controllers (go through `market.service`, `ticker-store`, `candle-cache.service`) |

Modules communicate through exported services or `PriceBus` events — never import another module's internals.

## Naming
- Files `kebab-case`: `alert-worker.service.ts`, `create-alert.dto.ts`; classes `PascalCase`; DTO suffix `Dto`; integration tests `*.int-spec.ts`, unit tests `*.spec.ts` next to the file.
- Error codes: `UPPER_SNAKE` in `common/error-codes.ts` — exactly the list in API.md §1.2; field codes in API.md §1.3.
- Socket event names and rooms: constants in `realtime/events.ts`, values exactly as API.md §4.

## Errors & validation
```ts
// ✅
if (!alert) throw new AppError('ALERT_NOT_FOUND');          // filter maps to 404 + envelope
// ❌
throw new HttpException('Alert not found', 404);
```
- Global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })` with a custom `exceptionFactory` producing `VALIDATION_ERROR` + `details[{ field, code, params }]`.
- Unknown exceptions → `INTERNAL_ERROR`; log stack server-side; never leak messages.
- Resource owned by another user → same `*_NOT_FOUND` code as missing (no existence leaks).

## Data rules
- Never select `passwordHash` except inside `AuthService`/`PasswordService`; define reusable `userPublicSelect`.
- `Decimal` → `number` and `Date` → ISO string by the global serializer; candle times → epoch ms in the market mapper.
- Multi-row writes that must succeed together (alert trigger + notification, token rotation) use `prisma.$transaction`.
- Business limits (watchlist 50, alerts 20) checked in services. Email lower-cased before any query.
- Timestamps UTC; the backend never formats dates or numbers for display and never returns sentences.

## Real-time & worker
- One upstream connection, owned by `BinanceProvider`. All upstream (un)subscribes go through `SubscriptionManager`.
- Caps: ≤ 2 kline subscriptions per socket (else ack `SUBSCRIPTION_LIMIT_REACHED`); ≤ 200 upstream kline streams globally (else ack `MARKET_DATA_UNAVAILABLE`).
- AlertWorker consumes `PriceBus` `ticker` events; dispatches via `NotificationService` only (never emits sockets directly).
- Notification payloads are structured (`type` + `payload`), never text.

## Config & security
- All config through `ConfigService`; schema-validated at boot; new var → `.env.example` + ARCHITECTURE §10.1.
- Refuse to start if `NODE_ENV=production` and `ENABLE_TEST_ENDPOINTS=true`.
- Never log passwords, tokens, cookies, or `DATABASE_URL`.

## Testing
| Kind | Rule |
|---|---|
| Unit (`*.spec.ts`, Jest) | Pure logic: alert matching, backoff, subscription ref-count, candle window/gap logic, validation mapping. No DB, no network. |
| Integration (`test/integration/*.int-spec.ts`) | **Real Postgres test DB** (`crypto_alert_test`), real Nest app via `supertest`, `MockProvider`. Mandatory for **auth** (register, login, refresh rotation + reuse — both cases explicitly: (a) a rotated token presented again within 10 s → new tokens issued, no other tokens revoked; (b) presented after 10 s → all tokens of that user revoked; never remove the 10 s grace window to make a test pass — logout, change password) and **alert flow** (create → tick → triggered + notification, one-shot under bursts, delete, isolation, worker reload). Truncate tables before each test file; never mock Prisma here. |
| E2E | Lives in `/e2e` (Playwright). Backend only provides test endpoints of API.md §3.8. |

## Phase 7c3 — account email (decision `reviews/phase-7c3-email.decision.md`)
- Account email only through `EmailProvider` (`modules/email/`: `brevo` with `fetch`, `mock`, `off`); services never call Brevo directly. Tests and CI use `EMAIL_PROVIDER=mock`; the app refuses `mock` in production.
- Sending never blocks or fails the request that triggered it: write the token row in the request, then `void send(...).catch(log)`. Log only `{ purpose, userId, provider, result }` — never the token, link, body or `BREVO_API_KEY`.
- Tokens: raw 32 random bytes base64url, only the SHA-256 hex in `email_tokens`; consume with one atomic `UPDATE … WHERE used_at IS NULL AND expires_at > now() RETURNING user_id` inside the transaction of its effect; issuing marks earlier unused tokens of the same user + purpose as used. Links carry the token in the URL fragment only.
- `forgot-password` answers `200 null` for every valid-format address (existing, unknown, Google-only); the 60 s windows and the `email` rate-limit bucket (`EmailRateLimitGuard`) are separate from the login bucket.

## Phase 7d — news + AI base (docs/AI.md, decision `reviews/phase-7d-news-ai.decision.md`)
- **Once-only rule:** every AI output is stored with the SHA-256 of its input and recomputed only when that input changes. No request handler calls the LLM, except the cached embedding of a logged-in news search and `POST /news/:id/translate` (v0.7.5.3, `news/news-translate.service.ts`: once per article and full text, single flight, own budget and rate limit; docs/AI.md §5c).
- The LLM is reached only through `AiService` (budget → queue → `LlmProvider` → validation); nobody injects a provider directly. Tests and CI use `LLM_PROVIDER=mock`, `NEWS_PROVIDER=mock` and `NEWS_FULLTEXT=mock`; a test never calls Gemini, a feed or an article page.
- Never send personal data to the provider and never log prompts, answers or the key (log task, provider, result, token counts).
- Feed text and AI text are plain text: HTML is removed on the server before storing, `<`/`>` are stripped from AI text. **One exception:** `news_articles.content_html`, written only with the result of `articleHtml()` (`news/article-html.ts`, fixed tag list), and its translation `content_html_vi`, written only with the result of `sanitizeArticle()` after the tag / link check. Every change of that list needs a test with an attack in `article-html.spec.ts`. The sanitizer must stay stable on its own output: after a change of its rules `npm run news:resanitize -w backend` cleans the stored texts (DATA-SOURCES.md §3e).
- Article pages only through `ArticlePageProvider` (`web` / `mock` / `off`), only in the job `news-content`, once per article. `web` refuses every address that is not public (`public-address.ts`), also after a redirect; do not add a second way to fetch an address that came from a feed.
- `ai_input_hash` = hash of the text the AI reads when there is a full text, else NULL (= `content_hash`). Whoever writes `content_html` or the title writes it too (`fullTextData()`, `aiInputHashOf()`).
- `jsdom` stays on 26 in `backend/` (CommonJS). `sanitize-html` uses packages that are ES modules only: Jest reads them through `jest.esm.js`.
- `vector` columns only with `$queryRaw` / `$executeRaw` in `news/news-vector.repository.ts` and `ai/query-cache.repository.ts`.

## Phase 7e — community (decision `reviews/phase-7e-community.decision.md`, API.md §3.15)
- **One place for visibility:** `community/visibility.ts`. Every query for ideas, minds and comments (lists, detail, image, likes, reports, search, profiles, counts) uses its helpers; never write `status: 'PUBLISHED'` somewhere else. Content a viewer may not see answers the `*_NOT_FOUND` code.
- User text is plain text: normalised by `community/text.ts`, never HTML. Public profile queries select only `username`, `displayName`, `bio` and the month of joining: never email, id or role.
- `like_count` / `comment_count` change in the transaction of the row they count, by the number of rows really changed.
- The snapshot type and size come from the bytes (`community/image-info.ts`), never from the file name or the declared type. PNG and WebP only, never SVG. No list query selects `idea_images.bytes`.
- Community notifications only through `community/community-notifier.service.ts`: the row is written in the transaction of the event, sent by Socket.IO after the commit, with a `dedupe_key` where the event can repeat, never for the user's own action and never to somebody who cannot open the post.
- A status changes only through `changeStatus` (`community/targets.ts`) on a row locked with `lockTarget`: it also keeps `comment_count` right and removes the text from other people's notifications.
- Usernames come from the display name (`users/username.ts`), never from the email. The SQL of the migration has the same steps.
- AI: a budget of 0 disables its task. Ask `ai.isEnabled(key)`, not only `isEnabled()`. Moderation runs only in the job `ai-moderate`. Its code is in `ModerationModule`, which has no routes: a job must never import `CommunityModule`, because `/users/:username` would then be registered before `/users/me`.

- Community samples (`modules/community-samples`, reviews/community-samples.decision.md): the only code that writes community rows without the services. It runs from `main.ts` after `listen` (`start()` returns at once; errors logged as `{"communitySamples":<mode>,"error":<code>}`, never a message or content), one transaction with `LOAD_TX_OPTIONS`, every item already reviewed (ALLOW), never through `CommunityNotifier` or a socket. The data folder is found by walking up from the module (`samplesDir()`), so `src/` and the compiled `dist/` both work. New sample texts: plain technical analysis, invented people, ideas with a body end with "Không phải lời khuyên đầu tư."; snapshots only from `scripts/capture-community-samples.mjs` with real Binance data, never the mock chart. `samples.data.spec.ts` checks every text and file.
- Assistant (Phase 7f, `modules/assistant`, reviews/phase-7f-assistant.decision.md): the model only reaches our data through the tools in `tools/` (zod-checked before running, results ≤ 8,000 characters with `at`); `draft_alert` never writes, alerts are created only by `confirm-alert` through `AlertsService.insert` in the same transaction as the message lock. Nothing is stored for a failed message. No user or account data in a prompt or a tool result (the only exception is the `activeAlerts` count of a draft). Evaluation: `eval/cases.json` (40 cases) + `eval/eval-metrics.ts`, runner `src/cli/assistant-eval.ts` (`npm run ai:eval -w backend -- --provider mock|gemini …`; runs from `dist` because Nest DI needs decorator metadata, which `tsx` does not emit). The mock run must stay at 100 % (CI step); a new mock rule or case changes `cases.json`, the mock and docs/AI.md §5d together.

## Phase 7b — market-wide data (docs/DATA-SOURCES.md)
- Sources: `catalog` (CoinGecko), `derivatives` (Binance Futures), `sentiment` (alternative.me), each behind a provider interface with a real and a mock implementation (mock fixtures are raw source JSON that goes through the same parsers). Tests and CI use the mocks only (`*_PROVIDER=mock`, `JOBS_ENABLED=false`).
- A request handler **never** calls a source: it reads the DB / memory (`CatalogService`, `DerivativesService`, `SentimentService`, `ScreenerService`). Only jobs (`jobs/`, one class per job, registered with `JobsService`) and the test endpoint `POST /test/jobs/run` refresh the caches.
- Every CoinGecko HTTP call goes through `CallBudgetService.consume()` (inside `CoinGeckoProvider`); an empty `COINGECKO_API_KEY` makes the provider throw `UNCONFIGURED` without any call. Never log or return the key.
- Jobs report to `SourceStatusRegistry` by job key (`success(name, at, key)` / `failure(name, error, hasCache, key)`): a source is `ok` again only when every failing job has succeeded. A failing source with a cache is `stale` and still served; without one, endpoints throw `AppError('SOURCE_UNAVAILABLE')`.
- A new source module registers (a) a cache clearer (`registry.registerCacheClearer`) and (b) a test-reset hook (`TestResetRegistry`) that loads its mock fixture; `/test/reset` runs them and then resets the mock REST call counters.
- Mock fixtures live in `modules/<source>/providers/mock/fixtures/*.json` and `fixtures/pages/*.html` (copied to `dist` by `nest-cli.json` assets).
