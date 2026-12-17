# API — Crypto Alert

> **Contract between frontend and backend. Follow it character by character.** Any change here must be made in the same commit as the code change on both sides. Types in §2 are canonical: mirror them in `frontend/src/shared/api/types.ts` and use them in backend response DTOs.

## 1. General rules

| Rule | Value |
|---|---|
| Base path | REST: `/api/v1`. Socket.IO: path `/socket.io`, default namespace `/`. Same origin in prod; Vite proxy in dev. |
| Format | JSON, UTF-8. Request bodies are strict: unknown fields → `VALIDATION_ERROR` (`UNKNOWN_FIELD`). |
| Field names | `camelCase`, exactly as written here. |
| IDs | JSON **number** (integer). |
| Prices / volumes | JSON **number** (never string). |
| Times | Records (`createdAt`, `triggeredAt`, `readAt`, …): ISO 8601 UTC string with ms and `Z`, e.g. `"2026-11-21T07:05:00.000Z"`. Market data (`openTime`, `closeTime`, `eventTime`, `at`): epoch **ms** number. |
| Symbols | Upper-case (`BTCUSDT`); path params are upper-cased by the server before lookup. Format `^[A-Z0-9]{2,20}$`. |
| Intervals | `"1m" \| "5m" \| "15m" \| "1h" \| "4h" \| "1d"`; `"1w"` is additionally accepted by `GET /market/klines` and `GET /symbols/:symbol/technicals` only (not by sockets or test endpoints) |
| Auth header | `Authorization: Bearer <accessToken>` |
| Refresh cookie | `refresh_token`; `HttpOnly; SameSite=Lax; Path=/api/v1/auth; Max-Age=604800`; `Secure` when `COOKIE_SECURE=true` |
| Google sign-in cookie | `oauth_google` (Phase 7c2, §3.1.1): signed (HMAC-SHA256), `HttpOnly; SameSite=Lax; Path=/api/v1/auth/google; Max-Age=600`; `Secure` when `COOKIE_SECURE=true`; cleared by the callback |
| Text | The backend **never** returns human-readable messages. Only codes. Frontend translates `errors.<CODE>` and `validation.<FIELD_CODE>`. |

### 1.1 Response envelope (all REST responses and Socket.IO acks)

```ts
type ApiSuccess<T> = { success: true; data: T };
type ApiError = {
  success: false;
  error: {
    code: ErrorCode;
    details?: FieldError[]; // only for VALIDATION_ERROR
  };
};
type FieldError = {
  field: string;               // body/query field name, e.g. "email", "targetPrice"
  code: FieldErrorCode;
  params?: { min?: number; max?: number };
};
```

Examples:
```json
{ "success": true, "data": { "id": 7, "symbol": "BTCUSDT" } }
{ "success": false, "error": { "code": "ALERT_NOT_FOUND" } }
{ "success": false, "error": { "code": "VALIDATION_ERROR", "details": [ { "field": "password", "code": "PASSWORD_WEAK" } ] } }
```

### 1.2 Error codes

| Code | HTTP | When |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Body/query/param invalid; see `details` |
| `UNAUTHENTICATED` | 401 | Missing/invalid access token on a protected route |
| `TOKEN_EXPIRED` | 401 | Access token expired → client should call `/auth/refresh` |
| `REFRESH_TOKEN_INVALID` | 401 | Refresh cookie missing, expired, revoked, or reused |
| `INVALID_CREDENTIALS` | 401 | Wrong email or password (same code for both) |
| `WRONG_CURRENT_PASSWORD` | 400 | Change-password with wrong current password |
| `DEMO_READ_ONLY` | 403 | The demo account (`users.is_demo`) tried a write that is switched off for it (§3.1.3) — Phase 8 |
| `FORBIDDEN` | 403 | Admin-only route (`/admin/*`) called by a non-admin, or reporting your own content (Phase 7e) |
| `NOT_FOUND` | 404 | Unknown API route |
| `SYMBOL_NOT_FOUND` | 404 | Well-formed symbol that is not a TRADING USDT spot pair |
| `ALERT_NOT_FOUND` | 404 | Alert does not exist **or belongs to another user** |
| `NOTIFICATION_NOT_FOUND` | 404 | Same rule as above |
| `NEWS_NOT_FOUND` | 404 | `GET /news/:id` for an article that does not exist (or was deleted by the 180-day retention) — Phase 7d |
| `NEWS_NOT_TRANSLATABLE` | 409 | `POST /news/:id/translate` on an article without full text, with `NEWS_FULLTEXT=off`, with AI off or with the `llm:news-translate` budget 0 — v0.7.5.3 |
| `IDEA_NOT_FOUND` / `MIND_NOT_FOUND` / `COMMENT_NOT_FOUND` | 404 | Does not exist, is deleted, is not visible to this viewer (hidden/removed), or — for edit and delete — belongs to another user (Phase 7e) |
| `USER_NOT_FOUND` | 404 | Unknown username (Phase 7e) |
| `USERNAME_TAKEN` | 409 | `PATCH /users/me` with a username of another user (Phase 7e) |
| `EMAIL_NOT_VERIFIED` | 403 | Posting an idea, mind, comment or report without a verified email (Phase 7e) |
| `CANNOT_FOLLOW_SELF` | 400 | Following yourself (Phase 7e) |
| `IMAGE_INVALID` | 400 | The snapshot of `POST /ideas` is missing, > 1 MB, not a PNG/WebP by its bytes, broken, or outside 200–2000 × 150–1400 px (Phase 7e) |
| `EMAIL_TAKEN` | 409 | Register with existing email (case-insensitive) |
| `PASSWORD_ALREADY_SET` | 409 | `POST /auth/set-password` on an account that already has a password |
| `PASSWORD_NOT_SET` | 409 | `POST /auth/change-password` on an account without a password (Google-only) |
| `EMAIL_TOKEN_INVALID` | 400 | Reset/verify token unknown, of the other purpose, already used or expired (one code, no detail) — Phase 7c3 |
| `EMAIL_ALREADY_VERIFIED` | 409 | `POST /auth/resend-verification` for an already verified account — Phase 7c3 |
| `EMAIL_UNAVAILABLE` | 503 | Account email is off (`EMAIL_PROVIDER=off`), or for resend also the daily budget is used up — Phase 7c3 |
| `WATCHLIST_LIMIT_REACHED` | 409 | Adding a 51st symbol |
| `ALERT_LIMIT_REACHED` | 409 | Creating a 21st ACTIVE alert |
| `ALERT_CONDITION_ALREADY_MET` | 422 | ABOVE with target ≤ last price, or BELOW with target ≥ last price |
| `RATE_LIMITED` | 429 | Throttled (`Retry-After` header in seconds) |
| `INTERNAL_ERROR` | 500 | Unexpected; details logged server-side only |
| `MARKET_DATA_UNAVAILABLE` | 503 | Provider unreachable / no current price for the symbol; for `kline:subscribe`: global cap of 200 upstream kline streams reached |
| `SOURCE_UNAVAILABLE` | 503 | An external data source (CoinGecko, Binance Futures, alternative.me) has no cached data yet |
| `AI_UNAVAILABLE` | 503 | `POST /news/:id/translate`: the provider failed or its answer was unusable (nothing stored) — v0.7.5.3; `POST /assistant/messages` and `POST /screener/parse`: outage, unusable or empty answer, a 4th round that still asks for a tool, or the 120 s deadline (nothing stored) — Phase 7f |
| `AI_BUDGET_EXHAUSTED` | 503 | `POST /news/:id/translate`: today's `llm:news-translate` budget cannot pay for every request of this article (nothing spent) — v0.7.5.3; `POST /assistant/messages`: a round could not reserve a unit of `llm:assistant` (units of earlier rounds stay counted, nothing stored); `POST /screener/parse`: `llm:screener-nl` used up today — Phase 7f |
| `CONVERSATION_NOT_FOUND` | 404 | An assistant conversation that does not exist **or belongs to another user** (also when it was deleted while its answer was being made) — Phase 7f |
| `ASSISTANT_MESSAGE_NOT_FOUND` | 404 | Confirm/dismiss of a message that does not exist, belongs to another user, or has no alert draft — Phase 7f |
| `ACTION_ALREADY_DONE` | 409 | Confirm/dismiss of an alert draft that is no longer `pending` — Phase 7f |
| `ASSISTANT_BUSY` | 409 | This user already has an assistant message in progress — Phase 7f |
| `ASSISTANT_OFF` | 503 | AI is off (`LLM_PROVIDER=off`, `POST /test/ai/enabled {false}`) or the budget of that task (`llm:assistant`, `llm:screener-nl`) is 0 — Phase 7f |
| `SUBSCRIPTION_LIMIT_REACHED` | — (socket ack only) | `kline:subscribe` when this socket already holds 2 kline subscriptions |

Redirect error codes (Phase 7c2): the Google flow (§3.1.1) answers with **302 `/login?error=<CODE>`**, never a JSON envelope. Codes: `GOOGLE_AUTH_FAILED`, `GOOGLE_EMAIL_UNVERIFIED`, `GOOGLE_NOT_CONFIGURED` and the existing `RATE_LIMITED`, `DEMO_READ_ONLY` (Phase 8). They have no HTTP status; the frontend translates them with `errors.<CODE>` (§5) and removes the query parameter.

### 1.3 Field error codes (`details[].code`)

| Code | Meaning |
|---|---|
| `REQUIRED` | Missing or empty |
| `INVALID_TYPE` | Wrong JSON type |
| `INVALID_EMAIL` | Not a valid email |
| `TOO_SHORT` / `TOO_LONG` | Length outside `params.min` / `params.max` |
| `PASSWORD_WEAK` | Missing a letter or a digit |
| `OUT_OF_RANGE` | Number outside `params.min` / `params.max` (or not > 0) |
| `TOO_MANY_DECIMALS` | More than 8 decimals |
| `INVALID_ENUM` | Not one of the allowed values |
| `INVALID_SYMBOL_FORMAT` | Does not match `^[A-Z0-9]{2,20}$` |
| `INVALID_TIMEZONE` | Not a valid IANA timezone name (rejected by `Intl.DateTimeFormat`; aliases such as `Asia/Ho_Chi_Minh` and `UTC` are valid) |
| `UNKNOWN_FIELD` | Field not allowed in this body |
| `INVALID_FORMAT` | Wrong format: a username that is not `^[a-z0-9_]{3,20}$`, an unusable `chartState` (Phase 7e) |
| `RESERVED` | Username that nobody may take (Phase 7e) |

## 2. Canonical types

```ts
type Locale = "vi" | "en";
type Theme = "dark" | "light" | "system"; // `system` follows the OS scheme (Phase 7c4); a first visit is still dark
type FontSize = "sm" | "md" | "lg" | "xl";
type NumberFormat = "comma_decimal" | "dot_decimal"; // 1.234,56 / 1,234.56; null = follows the language
type DefaultInterval = "1m" | "15m" | "1h" | "4h" | "1d";
type Role = "user" | "admin";
type Interval = "1m" | "5m" | "15m" | "1h" | "4h" | "1d";
type KlineInterval = Interval | "1w"; // klines endpoint and symbol technicals only
type AlertCondition = "ABOVE" | "BELOW";
type AlertStatus = "ACTIVE" | "TRIGGERED";
type NotificationType = "ALERT_TRIGGERED" | CommunityNotificationType;
type CommunityNotificationType = "COMMUNITY_COMMENT" | "COMMUNITY_REPLY" | "COMMUNITY_LIKE" | "COMMUNITY_FOLLOW" | "COMMUNITY_NEW_IDEA" | "COMMUNITY_MODERATION"; // Phase 7e

type UserSettings = {
  locale: Locale;
  theme: Theme;
  timezone: string;
  fontSize: FontSize;                 // default "md" (Phase 7c4)
  reduceMotion: boolean;              // default false
  numberFormat: NumberFormat | null;  // default null
  defaultInterval: DefaultInterval;   // default "1h"
};

type UserMe = {
  id: number;
  email: string;
  username: string;            // Phase 7e; ^[a-z0-9_]{3,20}$, unique
  displayName: string;
  bio: string | null;          // Phase 7e; ≤ 160
  role: Role;
  createdAt: string;           // ISO
  settings: UserSettings;
  hasPassword: boolean;        // false for Google-only accounts (Phase 7c2)
  identities: "google"[];      // linked sign-in providers (Phase 7c2)
  emailVerified: boolean;      // Phase 7c3; true for Google-created and Google-linked users
  isDemo: boolean;             // Phase 8; the public demo account (§3.1.3)
};                              // NEVER contains password / passwordHash
type Providers = { google: boolean; email: boolean }; // GET /auth/providers: the Google button renders only when `google`; "Forgot password?" and the verification banner only when `email` (Phase 7c3)

type AuthResult = { accessToken: string; expiresIn: number; user: UserMe }; // expiresIn = seconds
type RefreshResult = { accessToken: string; expiresIn: number };

type SymbolInfo = {
  symbol: string;              // "BTCUSDT"
  baseAsset: string;           // "BTC"
  quoteAsset: "USDT";
  tickSize: number;            // 0.01
  pricePrecision: number;      // 2  (decimals derived from tickSize)
};

type Ticker = {
  symbol: string;
  lastPrice: number;
  openPrice: number;           // 24h open
  highPrice: number;
  lowPrice: number;
  priceChangePercent: number;  // (last - open) / open * 100, not rounded
  volume: number;              // 24h base volume
  quoteVolume: number;         // 24h USDT volume
  eventTime: number;           // epoch ms
};

type Candle = {
  openTime: number;            // epoch ms
  closeTime: number;           // epoch ms
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  quoteVolume: number;
  isClosed: boolean;
};

type WatchlistItem = { symbol: string; createdAt: string };

type Alert = {
  id: number;
  symbol: string;
  condition: AlertCondition;
  targetPrice: number;
  status: AlertStatus;
  triggeredPrice: number | null;
  createdAt: string;
  triggeredAt: string | null;
};

type AlertTriggeredPayload = {
  alertId: number;
  symbol: string;
  condition: AlertCondition;
  targetPrice: number;
  triggeredPrice: number;
};

type CommunityPayload = {       // Phase 7e: structured data only, the frontend writes the sentence
  actor?: Author;              // who did it; absent for COMMUNITY_MODERATION
  target?: { type: 'idea'|'mind'; id: number; title?: string /* ideas */; symbol: string; commentId?: number /* link to #comment-<id> */ }; // absent for COMMUNITY_FOLLOW (link to the actor's profile)
  excerpt?: string;            // ≤ 80 chars, plain text
  status?: 'hidden'|'removed'; // COMMUNITY_MODERATION only
};
type Notification =
  | { id: number; type: "ALERT_TRIGGERED"; payload: AlertTriggeredPayload; readAt: string | null; createdAt: string }
  | { id: number; type: CommunityNotificationType; payload: CommunityPayload; readAt: string | null; createdAt: string };

type NotificationList = { items: Notification[]; unreadCount: number };

type MarketStatus = "connected" | "reconnecting";

type SourceStatus = { provider: string; status: 'ok'|'stale'|'unavailable'|'unconfigured'|'budget_exhausted'|'starting'; lastSuccessAt: string|null; lastErrorCode: string|null }; // 'starting' (Phase 8): no job of this source has finished a run since the process started; neutral, never affects Health.status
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

type PairTicker = { symbol: string; quoteAsset: string; lastPrice: number; change24hPct: number; quoteVolume: number; quoteVolumeUsdt: number | null };
type SymbolOverview = Ticker & { name: string|null; rank: number|null; category: string|null; marketCapUsd: number|null; fdvUsd: number|null; circulatingSupply: number|null; maxSupply: number|null; athUsd: number|null; athChangePct: number|null; high52w: number|null; low52w: number|null; openInterestUsd: number|null; fundingRate: number|null; nextFundingTime: number|null /* epoch ms */; hasMarketCapHistory: boolean; volumeTodayQuote: number|null; volumeAvg30dQuote: number|null };
type SymbolProfile = { coingeckoId: string|null; homepageUrl: string|null; sourceCodeUrl: string|null; explorerUrl: string|null; whitepaperUrl: string|null; description: string|null /* plain text, English */; descriptionVi: string|null /* plain text, Vietnamese: CoinGecko's own text, else the stored AI translation of the CURRENT English text, else null (Phase 7d) */; descriptionViSource: 'coingecko'|'ai'|null /* where descriptionVi comes from (Phase 7d) */; hashingAlgorithm: string|null; genesisDate: string|null; updatedAt: string|null };
type MarketCapPoint = { t: number /* epoch ms */; marketCapUsd: number };
type TechAction = 'BUY'|'NEUTRAL'|'SELL';
type TechGroup = { score: number|null /* −1…1: mean of the group's signals; summary = (MA score + oscillator score) / 2 */; rating: TechRating|null; buy: number; neutral: number; sell: number; items: { name: string; params: string; value: number|null; action: TechAction|null }[] };
type Technicals = { interval: '1h'|'4h'|'1d'|'1w'; summary: TechGroup; movingAverages: TechGroup; oscillators: TechGroup; computedAt: number /* epoch ms */ };
type Seasonals = { years: { year: number; months: (number|null)[] /* 12, % */; partialMonth: number|null /* 0-based index of the current month, else null */ }[] /* newest first, ≤ 5 */; average: (number|null)[]; positiveShare: (number|null)[] };
type SymbolDerivatives = { hasPerp: boolean; openInterestUsd: number|null; oiChange30dPct: number|null; fundingRate: number|null; nextFundingTime: number|null; oiHistory: { t: number; value: number }[]; fundingHistory: { t: number; value: number }[]; longShortHistory: { t: number; value: number }[]; liquidations24hHourly: { t: number; longUsd: number; shortUsd: number }[]; liquidations7dDaily: { t: number; longUsd: number; shortUsd: number }[] };

// News (Phase 7d, §3.14)
type NewsSentiment = 'positive'|'neutral'|'negative';
type NewsItem = { id: number; source: string /* feed id, e.g. "coindesk" */; sourceName: string; url: string /* the original article */; title: string /* original */; titleVi: string|null; summaryVi: string|null; summaryEn: string|null; sentiment: NewsSentiment|null; coins: { symbol: string /* pair, "BTCUSDT" */; name: string }[]; publishedAt: string /* ISO */ }; // the AI fields (titleVi, summaryVi, summaryEn, sentiment) are null and coins is [] until the article was enriched
type NewsListItem = NewsItem & { sourceSummary: string /* plain text, ≤ 600 chars, "" when the feed has none */ };
type NewsList = { items: NewsListItem[]; nextCursor: string|null; searchMode: 'none'|'keyword'|'semantic' };
type NewsContentStatus = 'pending'|'ok'|'unavailable'|'failed';
type NewsArticle = NewsItem & { sourceSummary: string; contentStatus: NewsContentStatus; contentHtml: string|null /* sanitized on the server; set only when contentStatus is 'ok' */; contentHtmlVi: string|null /* v0.7.5.3: stored Vietnamese translation, sanitized like contentHtml; only when it was made from exactly the current contentHtml */; translatable: boolean /* v0.7.5.3: contentStatus 'ok' AND NEWS_FULLTEXT on AND AI on AND the llm:news-translate budget > 0 */; keyPoints: { vi: string[]; en: string[] } /* 3–5 each, [] when the AI summary was made from the source summary only */; related: NewsItem[] /* ≤ 5 */ };

// Community (Phase 7e, §3.15). Every text is plain text and is rendered as text.
type Author = { username: string; displayName: string };
type ProfileCard = Author & { bio: string|null };
type PublicProfile = ProfileCard & { joinedAt: string /* "2026-12", month precision */; followers: number; following: number; ideas: number; minds: number; followedByMe: boolean }; // NEVER email, id or role
type PostStatus = 'published'|'hidden'|'removed'; // others than the author and admins only ever receive 'published', with one exception: a hidden or removed top-level comment that has replies is returned to everyone with its real status ('hidden'|'removed') and author/body null (see Comment)
type IdeaDirection = 'long'|'short'|'neutral';
type ChartState = {
  v: 1; symbol: string; interval: KlineInterval; chartType: 'candles'|'bars'|'line'|'area';
  indicators: { ma: { period: number; enabled: boolean }[] /* exactly 3, period 2–200 */; rsi: boolean; macd: boolean; volume: boolean };
  range: { from: number; to: number }; // unix SECONDS of the visible range, from < to
};
type IdeaCard = { id: number; symbol: string; interval: KlineInterval; direction: IdeaDirection; title: string; author: Author; likeCount: number; commentCount: number; status: PostStatus; createdAt: string; editedAt: string|null };
type Idea = IdeaCard & { body: string; chartState: ChartState; likedByMe: boolean; canEdit: boolean };
type Mind = { id: number; symbol: string; body: string; author: Author; likeCount: number; commentCount: number; likedByMe: boolean; canEdit: boolean; status: PostStatus; createdAt: string; editedAt: string|null };
type Comment = { id: number; parentId: number|null; author: Author|null; body: string|null /* author and body are null when this viewer may not read it: deleted, hidden or removed, kept in place for its replies */; status: PostStatus|'deleted' /* such a placeholder keeps its real status for every viewer: 'hidden'|'removed'|'deleted' (the UI shows "Bình luận không còn hiển thị") */; canEdit: boolean; createdAt: string; editedAt: string|null };
type CommentThread = Comment & { replies: Comment[] /* oldest first, all of them */ };
type Page<T> = { items: T[]; nextCursor: string|null };
type Votes = { day: string /* "2026-12-04", UTC */; bull: number; bear: number; myVote: 'bull'|'bear'|null };
type ReportReason = 'spam'|'scam'|'abuse'|'sexual'|'other';
type ModerationCategory = 'spam'|'scam'|'hate'|'harassment'|'sexual'|'violence'|'personal_data'|'illegal'|'other';
type ModerationItem = {
  targetType: 'idea'|'mind'|'comment'; id: number; status: PostStatus; hiddenBy: 'ai'|'reports'|'admin'|null; author: Author; title: string|null; body: string;
  parent: { type: 'idea'|'mind'; id: number } | null /* the page of a comment */;
  modStatus: 'pending'|'allow'|'review'|'block'|'skipped'; categories: ModerationCategory[];
  reports: { count: number /* unresolved */; reasons: { reason: ReportReason; count: number }[]; notes: string[] }; createdAt: string;
};
type ConversationCard = { id: number; title: string /* the first user message, one line, ≤ 80 chars */; updatedAt: string }; // Phase 7f
type Conversation = { id: number; title: string; messages: AssistantMessage[] /* oldest first, all */ };
type AssistantMessage = {
  id: number; role: 'user'|'assistant'; text: string /* plain text; an answer uses only paragraphs, "- " / "1. " lists, **bold** and [n] */;
  toolCalls: { name: string; args: Record<string, unknown> /* as validated */; ok: boolean; code: string|null }[];
  citations: { n: number; news: NewsItem|null /* null when the article was deleted by retention */ }[];
  action: AlertDraftAction|ScreenAction|null; dataAt: string|null /* oldest data time of the tool results */; createdAt: string;
};
type AlertDraftAction = { type: 'alert'; symbol: string; condition: AlertCondition; targetPrice: number; priceAtDraft: number; status: 'pending'|'created'|'dismissed'; alertId: number|null };
type ScreenAction = { type: 'screen'; filters: ScreenerFilters; sort: string /* SortId */; dir: 'asc'|'desc'; total: number; rows: ScreenRow[] /* ≤ 10, snapshot at answer time */ };
type ScreenerFilters = { cap?: string; ch24?: string; ch7d?: string; price?: string; vol?: string; rsi?: string; funding?: string; near?: string; rating?: TechRating[] }; // exactly the URL values of /screener (§3.12)
type ScreenRow = { symbol: string; name: string|null; lastPrice: number; change24hPct: number; marketCapUsd: number|null; quoteVolume: number; rsi14: number|null }; // the ScreenerRow fields, live price overlay
type AssistantStatus = { enabled: boolean; remainingToday: number };

type Health = {
  status: "ok" | "degraded";   // degraded if db down or market data not connected
  db: "up" | "down";
  marketData: {
    provider: "binance" | "mock";
    connected: boolean;
    lastMessageAt: string | null; // ISO
    activeStreams: number;
  };
  sources: {                   // Phase 7b; does not affect `status`
    catalog: SourceStatus & { callsToday: number; dailyBudget: number };
    derivatives: SourceStatus;
    sentiment: SourceStatus;
    email: { provider: "brevo" | "mock" | "off"; status: "ok" | "unconfigured" | "budget_exhausted" | "unavailable"; callsToday: number; dailyBudget: number; lastErrorCode: string | null; lastSuccessAt: string | null }; // Phase 7c3
    news: SourceStatus & { content: { pending: number; ok: number; unavailable: number; failed: number } };        // Phase 7d: the RSS ingest; lastErrorCode = "<feed>:<code>", e.g. "decrypt:HTTP_503"; content = stored articles per full-text status (zeros when the db is down)
    llm: { provider: "gemini" | "mock" | "off"; status: "ok" | "unconfigured" | "budget_exhausted" | "unavailable"; callsToday: number; dailyBudget: number; lastErrorCode: string | null; lastSuccessAt: string | null }; // Phase 7d: sums of the five AI budgets (AI.md); a budget of 0 = task switched off, it never makes the status `budget_exhausted` (Phase 7e)
  };
  version: string;             // "version" of the root package.json
  commit: string | null;       // Phase 8: first 7 characters of RAILWAY_GIT_COMMIT_SHA; null when unset
  time: string;                // ISO, server now
};
```

## 3. REST endpoints

Auth column: **public** = no token needed; **user** = valid access token required (else `UNAUTHENTICATED`/`TOKEN_EXPIRED`); **cookie** = refresh cookie required.

### 3.1 Auth — `/api/v1/auth`

| Method & path | Auth | Request body | Success | Errors |
|---|---|---|---|---|
| `POST /auth/register` | public (rate-limited) | `{ email: string, password: string, displayName: string, locale?: Locale, theme?: Theme, timezone?: string }` (`theme` may be `system`) | **201** `AuthResult` + sets `refresh_token` cookie. After the commit, when account email is enabled, a `VERIFY_EMAIL` token is issued and the email is sent without blocking the response (a failure never fails the registration). | `VALIDATION_ERROR`, `EMAIL_TAKEN`, `RATE_LIMITED` |
| `POST /auth/login` | public (rate-limited) | `{ email: string, password: string }` | **200** `AuthResult` + sets cookie | `VALIDATION_ERROR`, `INVALID_CREDENTIALS`, `RATE_LIMITED` |
| `POST /auth/refresh` | cookie | — | **200** `RefreshResult` + **rotated** cookie | `REFRESH_TOKEN_INVALID` (cookie cleared) |
| `POST /auth/logout` | cookie (optional) | — | **200** `null`; revokes current refresh token, clears cookie. Always succeeds. | — |
| `POST /auth/change-password` | user + cookie | `{ currentPassword: string, newPassword: string }` | **200** `null`; revokes all other refresh tokens of the user; current session stays valid | `VALIDATION_ERROR`, `WRONG_CURRENT_PASSWORD`, `PASSWORD_NOT_SET`, `UNAUTHENTICATED` |
| `POST /auth/set-password` | user + cookie | `{ newPassword: string }` | **200** `null`; only when the account has no password; revokes all other refresh tokens of the user (like change-password); current session stays valid | `VALIDATION_ERROR`, `PASSWORD_ALREADY_SET`, `UNAUTHENTICATED` |
| `GET /auth/providers` | public | — | **200** `Providers` | — |
| `GET /auth/demo` (Phase 8) | public | — | **200** `{ enabled: boolean }` | — |
| `POST /auth/demo` (Phase 8) | public (rate-limited) | — | **200** `AuthResult` of the demo account + sets cookie, exactly like `login` | `NOT_FOUND` (demo switched off), `RATE_LIMITED` |
| `POST /auth/forgot-password` | public, bucket `email` (§3.1.2) | `{ email: string }` | **200** `null` always (valid format), whether or not the account exists. If it exists (any account, Google-only included) and no `RESET_PASSWORD` token was issued for that address in the last 60 s: issue a token and send (after the response) | `VALIDATION_ERROR`, `RATE_LIMITED`, `EMAIL_UNAVAILABLE` (only when the provider is off) |
| `POST /auth/reset-password` | public, bucket `email` | `{ token: string, newPassword: string }` | **200** `null`: one transaction = consume token, set the password (argon2id), set `emailVerifiedAt` if NULL, revoke **all** refresh tokens of the user. Does not log in | `VALIDATION_ERROR` (same `newPassword` rules), `EMAIL_TOKEN_INVALID`, `RATE_LIMITED` |
| `POST /auth/verify-email` | public, bucket `email` | `{ token: string }` | **200** `null`: consume token + set `emailVerifiedAt` (an existing value is kept) | `VALIDATION_ERROR`, `EMAIL_TOKEN_INVALID`, `RATE_LIMITED` |
| `POST /auth/resend-verification` | user | — | **200** `null`: issue a `VERIFY_EMAIL` token + send | `EMAIL_ALREADY_VERIFIED`, `RATE_LIMITED` (one per user per 60 s, `Retry-After`), `EMAIL_UNAVAILABLE` (provider off or daily budget reached), `UNAUTHENTICATED` |
| `GET /auth/google/start` | public (rate-limited) | query `returnTo?: string` | **302** (§3.1.1) | redirect errors only |
| `GET /auth/google/callback` | public | query `code`, `state` (or `error`) | **302** (§3.1.1) | redirect errors only |

Validation: `email` valid, ≤ 254, trimmed + lower-cased; `password`/`newPassword` 8–72 chars + ≥1 letter + ≥1 digit (`TOO_SHORT`/`TOO_LONG`/`PASSWORD_WEAK`); `displayName` trimmed 2–50. Confirm-password is **client-only**. Login does not validate password strength (only `REQUIRED`). Rate limit: `LOGIN_RATE_LIMIT_PER_MINUTE` requests per client IP per minute, shared by `register`, `login`, `POST /auth/demo` and `GET /auth/google/start`. Client IP (every per-IP limit): with `TRUST_PROXY_HOPS=0` the socket address, forwarded headers ignored; behind a proxy (`> 0`; 1 on Railway) the `X-Real-IP` header when it is a valid address (Railway's edge sets it), else `req.ip` from `X-Forwarded-For` for that many hops.

Refresh rotation grace window: a refresh token that was rotated less than 10 seconds ago and is presented again (e.g. two tabs refreshing at once) is **not** treated as reuse — the server issues a new refresh token + access token for that user and revokes nothing else. Reuse detection (revoke all of the user's tokens → `REFRESH_TOKEN_INVALID`) applies only to a *rotated* token presented after this 10 s window. A token revoked by logout or change-password (never rotated) → `REFRESH_TOKEN_INVALID`, cookie cleared, nothing else revoked.

Password login for an account without a password (`hasPassword=false`) → `INVALID_CREDENTIALS`, identical to a wrong password (no existence leak); an Argon2 verification still runs against a dummy hash so the timing path is the same as for an unknown email. `set-password` uses the same `newPassword` validation as above.

### 3.1.1 Google sign-in (Phase 7c2) — redirect flow, no JSON

Only the backend talks to Google (OAuth 2.0 authorization code + PKCE, OpenID Connect ID token, scopes `openid email profile`); the browser only follows redirects. No token, code, secret or ID token ever appears in a URL (except Google's own single-use `code` on the callback), a log line or a response body.

| Step | Behaviour |
|---|---|
| `GET /auth/google/start?returnTo=<path>` | Counts toward the login/register rate limit (same bucket; limited → 302 `/login?error=RATE_LIMITED`). Provider off → 302 `/login?error=GOOGLE_NOT_CONFIGURED`. Otherwise sets the signed cookie `oauth_google` (`{state, codeVerifier, nonce, returnTo}`, §1) and 302s to the provider's authorization URL. |
| `GET /auth/google/callback?code&state` | Always clears `oauth_google`. Failure (cookie missing / bad signature / expired, `state` mismatch, `?error=` from the provider, token exchange failure, ID-token check failure) → 302 `/login?error=GOOGLE_AUTH_FAILED`, no session, nothing written. `email_verified` not true → 302 `/login?error=GOOGLE_EMAIL_UNVERIFIED`, nothing written. Success → account resolution (one transaction), `refresh_token` cookie exactly as login, 302 to `returnTo`. |
| `returnTo` | Must start with `/` and not with `//` or `/\`, length ≤ 512, otherwise `/`. Never an absolute URL. |
| Account resolution | Identity `(GOOGLE, sub)` exists → that user · else a user with the same email (trimmed, lower-cased) → link the identity (when that account has a password, every existing refresh token of it is revoked in the same transaction; the new Google session is issued after commit) · else create the user (`passwordHash` NULL, `displayName` = Google name, locale `vi`, `emailVerifiedAt` = now) and the identity. Phase 7c3: when the existing account has **no verified email** (`emailVerifiedAt` NULL), the link also sets `passwordHash` = NULL, revokes every refresh token of it and sets `emailVerifiedAt` = now (the address was never proven, so whoever set that password may not own the mailbox; the real owner can set a password later or use "Forgot password"); a verified account keeps its password. |
| After the redirect | The frontend restores the session with the normal refresh flow (ARCHITECTURE §3.4). |

### 3.1.2 Account email (Phase 7c3)

| Topic | Rule |
|---|---|
| Provider | `EmailProvider` (`brevo` · `mock` · `off`, env `EMAIL_PROVIDER`); Brevo through `POST https://api.brevo.com/v3/smtp/email` (header `api-key`, 10 s timeout). The send never blocks or fails the request that triggered it |
| Tokens | Raw = 32 random bytes base64url (43 chars); only its SHA-256 hex is stored in `email_tokens`. TTL: `RESET_PASSWORD` 30 min, `VERIFY_EMAIL` 24 h. Issuing a token marks every earlier unused token of the same user + purpose as used (only the newest link works). Consuming is one atomic `UPDATE … WHERE used_at IS NULL AND expires_at > now()` in the same transaction as its effect |
| Links | `<APP_PUBLIC_URL>/reset-password#token=<raw>` and `<APP_PUBLIC_URL>/verify-email#token=<raw>`. The token is in the URL **fragment**, never in a query string, log line or response body; the page reads it, removes it with `history.replaceState` and POSTs it in a JSON body |
| `token` validation | string, exactly 43 chars, `[A-Za-z0-9_-]` (else `VALIDATION_ERROR`: `INVALID_TYPE` / `TOO_SHORT` / `TOO_LONG`) |
| Rate limits | `forgot-password`, `reset-password`, `verify-email` share their own bucket `email` (`EMAIL_RATE_LIMIT_PER_MINUTE` per client IP, default 5), separate from the login bucket. `forgot-password` also skips silently (same answer, no email) when that address already got a reset email in the last 60 s; `resend-verification` answers `RATE_LIMITED` + `Retry-After` for a second request of the same user within 60 s |
| Daily budget | `EMAIL_DAILY_BUDGET` (default 250) emails per UTC day (`source_call_counters`, source `email`); when reached the email is skipped (`resend-verification` → `EMAIL_UNAVAILABLE`) and `/health` `sources.email.status` is `budget_exhausted` |
| Content | Language = the user's `settings.locale`; subjects vi "Đặt lại mật khẩu Crypto Alert" / "Xác minh email Crypto Alert", en "Reset your Crypto Alert password" / "Verify your Crypto Alert email". No token, link or body is ever logged (only `{ purpose, userId, provider, result }`) |

### 3.1.3 Demo account (Phase 8)

`DEMO_ACCOUNT=on`: after start-up (in the background) and daily at 00:00 UTC the account `demo@example.com` (`is_demo = true`, display name "Demo", email verified) is created or restored: watchlist BTCUSDT, ETHUSDT, SOLUSDT; two ACTIVE alerts far from the live price (BTCUSDT above 2×, ETHUSDT below 0.5×); one TRIGGERED SOLUSDT alert with one unread notification; default settings; no other alerts, notifications or assistant conversations. `off`: nothing runs and an existing demo account is left as it is.

A session of an account with `isDemo` is read-only by default: **every** request other than GET / HEAD / OPTIONS answers `DEMO_READ_ONLY` and stores nothing, except this list. (So every community write, password, profile and e-mail changes are refused.)

| Allowed for the demo account | Note |
|---|---|
| `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/demo` | the session itself |
| `PATCH /users/me/settings` | |
| `POST /alerts`, `DELETE /alerts/:id` | |
| `PUT /watchlist/:symbol`, `DELETE /watchlist/:symbol` | |
| `POST /notifications/:id/read`, `POST /notifications/read-all` | |
| `POST /news/:id/translate` | |
| `POST /assistant/messages` | **5 per UTC day** (deleting a conversation gives nothing back) |
| `POST /assistant/messages/:id/confirm-alert`, `…/dismiss`, `DELETE /assistant/conversations/:id` | |
| `POST /screener/parse` | **5 per UTC day**, cached answers included |

Without a session: `POST /auth/forgot-password` for the demo address answers the usual 200 and sends nothing; `POST /auth/reset-password` with a token of the demo account → `DEMO_READ_ONLY`; a Google sign-in that would link to the demo account → `/login?error=DEMO_READ_ONLY`. The two daily limits are shared by everybody who uses the demo account.

### 3.2 Users — `/api/v1/users`

| Method & path | Auth | Request body | Success | Errors |
|---|---|---|---|---|
| `GET /users/me` | user | — | **200** `UserMe` | `UNAUTHENTICATED`, `TOKEN_EXPIRED` |
| `PATCH /users/me` | user | `{ displayName?: string, username?: string, bio?: string \| null }` (≥ 1 field; Phase 7e) — `username` is trimmed and lower-cased; `bio` trimmed ≤ 160, empty = `null` | **200** `UserMe` | `VALIDATION_ERROR` (`REQUIRED` if empty, `INVALID_FORMAT`, `RESERVED`, `TOO_LONG`), `USERNAME_TAKEN` |
| `PATCH /users/me/settings` | user | `{ locale?: Locale, theme?: Theme, timezone?: string, fontSize?: FontSize, reduceMotion?: boolean, numberFormat?: NumberFormat \| null, defaultInterval?: DefaultInterval }` (≥ 1 field; `numberFormat: null` resets it to "follow the language") | **200** `UserSettings` | `VALIDATION_ERROR` (`INVALID_ENUM`, `INVALID_TYPE`, `INVALID_TIMEZONE`, `REQUIRED` if empty) |

Public profiles, followers and follows (`/users/:username…`, Phase 7e) are in §3.15.

Usernames (Phase 7e): a new account (password or Google) gets one from its **display name**, never from the email: lower case → NFD without combining marks → `đ` → `d` → every run outside `[a-z0-9]` → `_` → trimmed, ≤ 16 characters; shorter than 3 → `user`; taken or reserved → the smallest free `_<n>` is appended. Reserved: admin, administrator, moderator, mod, me, api, new, settings, support, system, crypto, cryptoalert, root, null, undefined.

### 3.3 Market — `/api/v1/market` (public)

| Method & path | Query | Success | Errors |
|---|---|---|---|
| `GET /market/symbols` | — | **200** `SymbolInfo[]` (all TRADING USDT spot pairs, sorted by `symbol`) | `MARKET_DATA_UNAVAILABLE` |
| `GET /market/tickers` | — | **200** `Ticker[]` (USDT pairs only, sorted by `quoteVolume` desc) | `MARKET_DATA_UNAVAILABLE` |
| `GET /market/klines` | `symbol` (required), `interval` (required, `KlineInterval`), `limit` (int 1–1000, default 1000) | **200** `Candle[]` ascending by `openTime`; last item is the open candle (`isClosed: false`) | `VALIDATION_ERROR`, `SYMBOL_NOT_FOUND`, `MARKET_DATA_UNAVAILABLE`, `RATE_LIMITED` |

`GET /market/klines` is limited to **120 requests per client IP per minute** (Phase 8, bucket `klines`): `RATE_LIMITED` + `Retry-After`.

### 3.4 Watchlist — `/api/v1/watchlist` (user)

| Method & path | Body | Success | Errors |
|---|---|---|---|
| `GET /watchlist` | — | **200** `WatchlistItem[]` ordered by `createdAt` asc | — |
| `PUT /watchlist/:symbol` | — | **200** `WatchlistItem` (idempotent: existing item returned unchanged) | `VALIDATION_ERROR` (`INVALID_SYMBOL_FORMAT`), `SYMBOL_NOT_FOUND`, `WATCHLIST_LIMIT_REACHED` |
| `DELETE /watchlist/:symbol` | — | **200** `{ symbol: string }` (idempotent: also 200 if not in list) | `VALIDATION_ERROR` |

### 3.5 Alerts — `/api/v1/alerts` (user)

| Method & path | Body / query | Success | Errors |
|---|---|---|---|
| `GET /alerts` | `status?: AlertStatus` | **200** `Alert[]` ordered by `createdAt` desc | `VALIDATION_ERROR` |
| `POST /alerts` | `{ symbol: string, condition: AlertCondition, targetPrice: number }` | **201** `Alert` (status `ACTIVE`) | `VALIDATION_ERROR` (`targetPrice`: `REQUIRED`, `INVALID_TYPE`, `OUT_OF_RANGE` if ≤ 0 or > 1e15 (DATABASE.md `DECIMAL(24,8)` column limit; `params.max`), `TOO_MANY_DECIMALS`), `SYMBOL_NOT_FOUND`, `ALERT_LIMIT_REACHED`, `ALERT_CONDITION_ALREADY_MET`, `MARKET_DATA_UNAVAILABLE` |
| `DELETE /alerts/:id` | — | **200** `{ id: number }` (ACTIVE or TRIGGERED) | `VALIDATION_ERROR` (non-integer id), `ALERT_NOT_FOUND` |

Check order for `POST /alerts`: validation → symbol exists → active-alert limit → current price available → condition already met.

### 3.6 Notifications — `/api/v1/notifications` (user)

| Method & path | Body / query | Success | Errors |
|---|---|---|---|
| `GET /notifications` | `limit?: int 1–100` (default 50) | **200** `NotificationList` (newest first; `unreadCount` counts **all** unread, not only returned items) | `VALIDATION_ERROR` |
| `POST /notifications/:id/read` | — | **200** `Notification` (idempotent) | `NOTIFICATION_NOT_FOUND` |
| `POST /notifications/read-all` | — | **200** `{ updated: number }` | — |

Both read endpoints also emit `notification:read` to room `user:{id}` — all of the user's sockets, as in the §4.3 table; the tab that made the request applies it idempotently — whenever at least one notification became read (§4.3).

### 3.7 Health — `/api/v1/health` (public)

| Method & path | Success |
|---|---|
| `GET /health` | **200** `Health` (always 200 while the process runs; `status` shows degradation) |

Phase 8: `version` is read from the root `package.json` on disk (not from the environment of the start command); `commit` comes from `RAILWAY_GIT_COMMIT_SHA`. A data source (`catalog`, `derivatives`, `sentiment`, `news`) whose jobs have neither succeeded nor failed since the process started reports `starting` (mock providers report `ok`).

### 3.8 Test-support — `/api/v1/test` (only when `ENABLE_TEST_ENDPOINTS=true` **and** every provider is `mock` (`MARKET_DATA_PROVIDER`, `CATALOG_PROVIDER`, `DERIVATIVES_PROVIDER`, `SENTIMENT_PROVIDER`, `AUTH_GOOGLE_PROVIDER`, `EMAIL_PROVIDER`, `LLM_PROVIDER`, `NEWS_PROVIDER`, `NEWS_FULLTEXT`); otherwise routes do not exist → `NOT_FOUND`)

| Method & path | Body | Success `data` | Effect |
|---|---|---|---|
| `POST /test/reset` | — | `{ ok: true }` | Truncate all tables, run seed, reset mock (prices, open candles, counters, disconnect state), disconnect all Socket.IO clients, drop all kline subscriptions (upstream unsubscribed immediately) and the pending/last-sent `tickers:update` state, reset rate-limit storage, reload alert worker, release the assistant's in-progress messages (7f: the assistant tables and `screener_nl_cache` are emptied with the others) |
| `POST /test/market/tick` | `{ symbol: string, price: number, quoteVolume?: number }` | `{ ticker: Ticker }` | Set last price; adjust 24h high/low; update the open candle (close/high/low) of every interval of that symbol; emit through PriceBus (→ `tickers:update`, `kline:update`, AlertWorker) |
| `POST /test/market/close-candle` | `{ symbol: string, interval: Interval }` | `{ closed: Candle, opened: Candle }` | Emit current open candle with `isClosed: true` (and cache it), then open the next one (`openTime = closed.closeTime + 1`, O=H=L=C=previous close) |
| `POST /test/market/disconnect` | `{ durationMs?: number }` (default 3000) | `{ ok: true }` | Mock goes `reconnecting` for `durationMs`, then `connected` and resumes |
| `GET /test/market/stats` | — | `{ upstreamStreams: string[], restCalls: { symbols: number, tickers: number, klines: { symbol: string, interval: Interval, limit: number }[] } }` | Inspect subscriptions (e.g. `["!miniTicker@arr","ethusdt@kline_15m"]`, sorted) and provider REST calls since last reset. Note: unsubscribe happens 5 s after a room empties. |
| `POST /test/worker/reload` | — | `{ activeAlerts: number }` | Clear AlertWorker memory and reload ACTIVE alerts from DB (simulates restart) |
| `POST /test/sources/state` | `{ source: 'catalog' \| 'derivatives' \| 'sentiment' \| 'news', failing: boolean, clearCache?: boolean }` | `{ ok: true }` | The mock provider of that source throws `HTTP_503` while `failing` is true; `clearCache` deletes that source's cached rows / memory |
| `POST /test/jobs/run` | `{ job: string }` (names in DATA-SOURCES.md) | `{ ok: true, status: SourceStatus }` | Runs one job now and awaits it; `status` = status of that job's source afterwards |
| `POST /test/market/liquidation` | `{ symbol: string, side: 'BUY' \| 'SELL', usd: number }` | `{ ok: true }` | Pushes one mock futures force order (a SELL order = a long liquidated) |

Mock Google identity provider (Phase 7c2, §3.1.1):

| Method & path | Body / query | Success | Effect |
|---|---|---|---|
| `GET /test/oauth/google/authorize` | query `state` | **302** | Stands in for Google's authorization page: immediately redirects to `/api/v1/auth/google/callback?code=mock-<random>&state=<state>` (the code is single-use) |
| `POST /test/oauth/google/next-identity` | `{ sub: string, email: string, emailVerified: boolean, name?: string }` | `{ ok: true }` | What the next token exchange returns (one-shot; email is kept exactly as given) |
| `POST /test/oauth/google/fail-next` | — | `{ ok: true }` | The next token exchange fails |
| `POST /test/oauth/google/enabled` | `{ enabled: boolean }` | `{ ok: true }` | Switches the mock between on (`GET /auth/providers` → `{google:true}`) and off |

Demo account switches (Phase 8, §3.1.3):

| Method & path | Body | Success | Effect |
|---|---|---|---|
| `POST /test/demo/enabled` | `{ enabled: boolean }` | `{ ok: true }` | Overrides `DEMO_ACCOUNT` until the next `/test/reset` |
| `POST /test/demo/flag` | `{ email: string, isDemo: boolean }` | `{ ok: true }` | Sets `users.is_demo`; unknown email → `USER_NOT_FOUND` |
| `POST /test/demo/reset` | — | `{ ok: true }` | Runs the demo reset once (creates the account if missing) |

Mock account email (Phase 7c3, §3.1.2):

| Method & path | Body | Success | Effect |
|---|---|---|---|
| `GET /test/email/outbox` | — | `{ messages: { to, subject, text, purpose, link, sentAt }[] }` newest first (max 50) | What the mock "sent"; `link` = the URL found in the body |
| `POST /test/email/enabled` | `{ enabled: boolean }` | `{ ok: true }` | Mock on/off (`GET /auth/providers` → `email`) |
| `POST /test/email/expire-tokens` | `{ email: string }` | `{ ok: true }` | Sets `expires_at` of that user's tokens to the past |
| `POST /test/email/reset-limits` | — | `{ ok: true }` | Clears the 60 s per-address / per-user send windows and the `email` rate-limit bucket (not tokens, not the outbox) so a test never has to wait |

Mock AI and mock news feeds (Phase 7d, AI.md):

| Method & path | Body | Success | Effect |
|---|---|---|---|
| `GET /test/ai/calls` | — | `{ counts: { 'news-enrich': number, 'coin-translate': number, moderate: number, 'news-translate': number, assistant: number, 'screener-nl': number, embed: number }, payloads: { task, input }[] }` (7f: `assistant` counts model rounds; its payload is the JSON of `{ system, contents, tools }` as the real provider would send it) | Generation counts are **requests**, `embed` counts **texts** (documents and search queries); `payloads` = the last 50 requests exactly as the provider received them |
| `POST /test/ai/enabled` | `{ enabled: boolean }` | `{ ok: true }` | `false` = behaves like `LLM_PROVIDER=off` |
| `POST /test/ai/fail-next` | `{ task: 'news-enrich' \| 'coin-translate' \| 'moderate' \| 'news-translate' \| 'assistant' \| 'screener-nl' \| 'embed', count: number, mode?: 'invalid-json' \| 'error' \| 'rate-limit' \| 'unknown-coin' \| 'too-long' \| 'html' \| 'link' \| 'cut-off' }` (default `invalid-json`) | `{ ok: true }` | The next `count` requests of that task answer badly: unusable JSON, `HTTP_400`, `HTTP_429`, or a well-formed answer with an unknown coin / an over-long summary / HTML. For `news-translate`: `html` adds a tag, `link` changes the first `href`, `too-long` drops every tag (v0.7.5.3). `invalid-json` fails with `INVALID_JSON`, `cut-off` with `CUT_OFF` (what Gemini's `MAX_TOKENS` becomes; v0.7.5.4) |
| `POST /test/ai/budget` | `{ key: 'llm:news-enrich' \| 'llm:coin-translate' \| 'llm:moderate' \| 'llm:embed' \| 'llm:search' \| 'llm:news-translate' \| 'llm:assistant' \| 'llm:screener-nl', limit: number }` | `{ ok: true }` | Overrides one daily budget until the next reset; `0` switches the task off (Phase 7e) |
| `POST /test/ai/hold` | `{ hold: boolean }` | `{ ok: true }` | 7f: while `true`, every mock assistant round waits after it was recorded (a message stays in progress, e.g. for `ASSISTANT_BUSY`) until `{ hold: false }` or a reset |
| `POST /test/news/feed` | `{ source: string, items: { title: string, link: string, description?: string, content?: string, publishedAt?: string \| null }[], error?: string \| null }` | `{ ok: true }` | Replaces the items of that mock feed (`content` = HTML of `content:encoded`); `error` (e.g. `HTTP_503`) makes that one feed fail |
| `GET /test/news/content-calls` | — | `{ urls: string[] }` | Every article page the mock page provider was asked for since the last reset. A URL without a page fixture answers like a blocked page (`HTTP_403`) |
| `POST /test/catalog/profile-description` | `{ coingeckoId: string, description: string \| null }` | `{ ok: true }` | Changes the stored English description of one coin profile |

Community users (Phase 7e):

| Method & path | Body | Success | Effect |
|---|---|---|---|
| `POST /test/users/role` | `{ email: string, role: Role }` | `{ ok: true }` | Sets the role; it reaches the access token with the next login or refresh. Unknown email → `USER_NOT_FOUND` |
| `POST /test/users/verify-email` | `{ email: string }` | `{ ok: true }` | Marks the address as verified without an email |

Assistant (Phase 7f):

| Method & path | Body | Success | Effect |
|---|---|---|---|
| `POST /test/assistant/seed` | `{ email: string, count: number (1–50) }` | `{ conversationId: number }` | Stores one new conversation of that user with `count` question/answer pairs created now (they count towards the 30 per UTC day, e.g. for `RATE_LIMITED` in AC-ASST-07); no AI call. Unknown email → `USER_NOT_FOUND` |

`POST /test/reset` additionally: clears the mock outbox, switches the mock email provider on, resets the `email` rate-limit bucket and the 60 s windows; restores the mock Google provider (on, no queued identity, no pending codes); resets source states and call counters, loads the catalog / sentiment / derivatives mock fixtures into their tables and memory, loads the `market-snapshots` fixture (timestamps shifted so the last point is "now"; covers 35 days at 30-minute steps) and recomputes the indicator snapshots of the mock symbols. Phase 7d: also truncates `news_articles`, `news_article_coins`, `coin_description_translations` and `ai_query_cache`, resets the mock feeds to their fixtures (times relative to the reset), clears the recorded page requests, and resets the AI mock (on, counters and payloads cleared, queued failures dropped, budgets back to the env values) and the `ai-search` rate-limit bucket. The fixtures are **not** ingested: tests run the jobs. Phase 7e: also empties every community table (`ideas`, `idea_images`, `minds`, `comments`, `likes`, `follows`, `community_votes`, `reports`) and the `community-*` rate-limit buckets; there is no community content after a reset.

### 3.9 Catalog — `/api/v1/catalog` (public; reads the DB / memory only, never calls a source inside a request)

| Method & path | Query | Success | Errors |
|---|---|---|---|
| `GET /catalog/global` | — | **200** `GlobalMarket` | `SOURCE_UNAVAILABLE` |
| `GET /catalog/global/history` | `range` = `1D` \| `1W` \| `1M` \| `ALL` (required) | **200** `GlobalHistoryPoint[]` ascending; ≤ 400 points (bucket-average when more) | `VALIDATION_ERROR` |
| `GET /catalog/coins` | `limit` int 1–250 (default 100) | **200** `CatalogCoin[]` by rank ascending (coins with a rank only) | `VALIDATION_ERROR`, `SOURCE_UNAVAILABLE` |
| `GET /catalog/trending` | — | **200** `TrendingCoin[]` (≤ 6, only coins with a Binance pair) | `SOURCE_UNAVAILABLE` |

For coins with a Binance pair, `CatalogCoin.priceUsd` and `change24hPct` are filled from the `TickerStore` at request time (the frontend then overlays live ticks); CoinGecko values are used only for coins without a pair. `GlobalMarket.volumeChange24hPct` compares with a snapshot 23–25 h old, else `null`.

### 3.10 Sentiment — `/api/v1/sentiment` (public)

| Method & path | Query | Success | Errors |
|---|---|---|---|
| `GET /sentiment/fear-greed` | `days` int 1–60 (default 30) | **200** `FearGreed` (`history` ascending) | `VALIDATION_ERROR`, `SOURCE_UNAVAILABLE` |

### 3.11 Derivatives — `/api/v1/derivatives` (public)

| Method & path | Success | Errors |
|---|---|---|
| `GET /derivatives/summary` | **200** `DerivativesSummary` | `SOURCE_UNAVAILABLE` |

`liquidations24h.sampled` is always `true`: the Binance force-order stream pushes at most one order per symbol per second, so totals are a sample.

### 3.12 Screener — `/api/v1/screener` (public)

| Method & path | Success | Errors |
|---|---|---|
| `GET /screener` | **200** `{ rows: ScreenerRow[]; updatedAt: string }` — one row per TRADING USDT pair; works even when every non-Binance source is down (their fields are `null`); cached in memory 30 s | `MARKET_DATA_UNAVAILABLE` |
| `POST /screener/parse` (Phase 7f, **user**) — body `{ text: string (3–300 after cleaning, one line), locale: 'vi'\|'en' }` | **200** `ScreenerQuery` = `{ filters: ScreenerFilters, sort: string, dir: 'asc'\|'desc', unmatched: string[], cached: boolean }` — the description converted into exactly the URL values of `/screener` (never `cat`; `sort`/`dir` default `marketCap`/`desc`); `unmatched` lists, in the user's words, the conditions the values cannot express exactly (≤ 5 × 80 characters); a text seen before (same SHA-256 of the trimmed, lower-cased, whitespace-collapsed text) is answered from the cache with `cached: true`, without an AI call and without counting for the rate limit | `VALIDATION_ERROR`, `ASSISTANT_OFF` (AI off or `llm:screener-nl` budget 0), `RATE_LIMITED` (bucket `screener-parse`: 20 AI requests per user and hour, `Retry-After`; demo account: 5 requests per UTC day, cached ones included), `AI_UNAVAILABLE`, `AI_BUDGET_EXHAUSTED` |

### 3.13 Symbols — `/api/v1/symbols/:symbol` (public, Phase 7c)

`:symbol` is validated like the market endpoints (`SYMBOL_NOT_FOUND` for unknown or non-USDT symbols). No handler calls CoinGecko or Binance Futures: data comes from the DB or memory (and Binance spot klines only through the candle cache, except the one older 1d page of seasonals (`endTime`, cached 1 h in memory)). Fields unavailable for an unmapped pair are `null`.

| Method & path | Query | Success | Errors |
|---|---|---|---|
| `GET /symbols/:symbol/overview` | — | **200** `SymbolOverview` | `SYMBOL_NOT_FOUND` |
| `GET /symbols/:symbol/profile` | — | **200** `SymbolProfile` (all fields `null` when unmapped or not yet fetched; a coin CoinGecko does not know has `updatedAt` set and every other field `null`) | `SYMBOL_NOT_FOUND` |
| `GET /symbols/:symbol/market-cap-history` | `range` = `1M` \| `3M` \| `6M` \| `YTD` \| `1Y` (required) | **200** `MarketCapPoint[]` ascending (`[]` when none) | `VALIDATION_ERROR`, `SYMBOL_NOT_FOUND` |
| `GET /symbols/:symbol/technicals` | `interval` = `1h` \| `4h` \| `1d` \| `1w` (required) | **200** `Technicals` — SPEC §4.2 on 1000 klines of that interval (same code as the screener); cached 60 s per (symbol, interval) | `VALIDATION_ERROR`, `SYMBOL_NOT_FOUND`, `MARKET_DATA_UNAVAILABLE` |
| `GET /symbols/:symbol/seasonals` | — | **200** `Seasonals` (month return in %, = last daily close of the month / last daily close of the previous month − 1, UTC months; first listed month from its first open; the month in progress is flagged in `partialMonth` and left out of `average` / `positiveShare`; cached 1 h) | `SYMBOL_NOT_FOUND`, `MARKET_DATA_UNAVAILABLE` |
| `GET /symbols/:symbol/derivatives` | — | **200** `SymbolDerivatives` (`hasPerp=false` → everything else `null`/empty) | `SYMBOL_NOT_FOUND` |
| `GET /symbols/:symbol/votes` (Phase 7e) | — | **200** `Votes` of today (UTC); `myVote` needs the optional access token | `SYMBOL_NOT_FOUND` |
| `PUT /symbols/:symbol/vote` (Phase 7e, **user**) | body `{ side: 'bull' \| 'bear' }` | **200** `Votes`; a second vote on the same day replaces the first | `VALIDATION_ERROR`, `SYMBOL_NOT_FOUND`, `RATE_LIMITED` |
| `DELETE /symbols/:symbol/vote` (Phase 7e, **user**) | — | **200** `Votes` without today's vote of the user (idempotent) | `SYMBOL_NOT_FOUND`, `RATE_LIMITED` |
| `GET /symbols/:symbol/pairs` | — | **200** `PairTicker[]` — every TRADING spot pair with the same base asset, sorted by `quoteVolumeUsdt` desc (null last); `quoteVolumeUsdt` = own volume for USDT quote, else volume × last price of the `<QUOTE>USDT` pair, `null` when no such pair | `SYMBOL_NOT_FOUND` |

### 3.14 News — `/api/v1/news` (public, Phase 7d)

Reads the DB only: no handler fetches a feed or an article page, and no handler calls the LLM except the semantic search and the translation (`POST /news/:id/translate`) below.

| Method & path | Query | Success | Errors |
|---|---|---|---|
| `GET /news` | `cursor?` (opaque, from `nextCursor`), `limit` int 1–50 (default 20), `coin?` (pair symbol), `sentiment?` = `positive` \| `neutral` \| `negative`, `source?` (id of `GET /news/sources`), `q?` (2–200 chars, trimmed) | **200** `NewsList`, newest first (semantic search: most similar first) | `VALIDATION_ERROR`, `SYMBOL_NOT_FOUND`, `RATE_LIMITED` (search of a logged-in user only) |
| `GET /news/sources` | — | **200** `{ id: string, name: string }[]` in the fixed feed order | — |
| `GET /news/:id` | — | **200** `NewsArticle` | `NEWS_NOT_FOUND` |
| `POST /news/:id/translate` (user; v0.7.5.3) | — | **200** `{ contentHtmlVi: string, titleVi: string \| null }` (`titleVi` since v0.7.5.4) | `UNAUTHENTICATED`, `NEWS_NOT_FOUND`, `NEWS_NOT_TRANSLATABLE`, `RATE_LIMITED`, `AI_BUDGET_EXHAUSTED`, `AI_UNAVAILABLE` |

| Topic | Rule |
|---|---|
| Access token | Optional: no `Authorization` header = guest; an invalid or expired token answers `UNAUTHENTICATED` / `TOKEN_EXPIRED` as everywhere (the client refreshes and retries) |
| `searchMode` | `none` without `q`; with `q`: `keyword` for guests, when AI is off, when the `llm:search` budget is used up or the provider fails; else `semantic` |
| Keyword | Every word of `q` must occur (case-insensitive, `%` and `_` literal) in the title, the Vietnamese title, the source summary or an AI summary; newest first |
| Semantic | The trimmed, lower-cased query is embedded **once** and kept in `ai_query_cache` for 30 days; a cached query costs no provider call. Cosine order over the stored embeddings, at most the 50 nearest articles, filters applied |
| Rate limit | Own bucket `ai-search`: 20 searches per minute per logged-in user (`RATE_LIMITED` + `Retry-After`); requests without `q` and guests are not counted |
| `coin` | Unknown pair → `SYMBOL_NOT_FOUND`; a valid pair without a CoinGecko coin → empty list |
| `cursor` | Keyset on (`publishedAt`, `id`), so a page never repeats an item when new articles arrive; a malformed cursor → `VALIDATION_ERROR`. Semantic pages use a position in the ranked result. A list keeps the `searchMode` of its first page; if AI goes off between two semantic pages, the next page is empty with `nextCursor: null` |
| `contentStatus`, `contentHtml` | The full text is stored by the jobs `news-ingest` / `news-content` (DATA-SOURCES.md §3e), already sanitized. `pending` = not tried yet, `failed` = one network failure, tried once more, `unavailable` = final. With `NEWS_FULLTEXT=off` a stored text is not served: `contentHtml` is `null` and `ok` becomes `unavailable` |
| `related` | ≤ 5 nearest articles by the **stored** embeddings, without the article itself and without copies (same normalised title); `[]` until the article is embedded |

| Translation (v0.7.5.3, reviews/news-translate.decision.md) | `POST /news/:id/translate` is the second exception to "no handler calls the LLM": an explicit click of a logged-in user (verified email not needed). A valid stored translation is returned at once: no provider call, no budget, no rate-limit count. Otherwise the sanitized `contentHtml` is split into its top-level blocks, grouped into ≤ 4 requests of ≤ 6,000 characters (a longer article: the rest stays English after "Phần còn lại chưa được dịch."; a single block longer than 6,000 characters stays English in its place); the budget of all requests is reserved before the first is sent; an answer whose tag sequence or `href`/`src` values differ from its part fails the request (`AI_UNAVAILABLE`, no retry, nothing stored); the joined result is sanitized with the rules of `contentHtml` and stored with the SHA-256 of the text it was made from. Concurrent requests for the same article and text share one translation (in-process map + advisory lock across instances). **Title (v0.7.5.4, reviews/news-ai-fixes.decision.md §3):** when the article has no `titleVi`, the first request carries the title too (input `{ title, html }`, output `{ title, html }`, no extra provider call); a plain-text title of 1–200 characters (angle brackets stripped) is stored only while `title_vi` is still NULL; `titleVi` in the response is the article's Vietnamese title after the call (also for a stored translation), or null |
| Translation rate limit | Own bucket `news-translate`: 10 requests per hour per user that need a translation (`RATE_LIMITED` + `Retry-After`); returning a stored translation, or joining one that is running, is not counted |

### 3.15 Community — ideas, minds, comments, likes, follows, reports (Phase 7e)

No handler calls the LLM. Auth: **verified** = user with a verified email (else `EMAIL_NOT_VERIFIED`); **public** routes accept an optional access token (§3.14 rule). Every list answers `Page<T>` with `cursor?` and `limit` int 1–50 (default 20).

| Method & path | Auth | Query / body | Success | Errors |
|---|---|---|---|---|
| `GET /ideas` | public | `sort?` = `latest` (default) \| `popular` \| `following`; `symbol?`, `author?` (username), `mine?` = `true` | **200** `Page<IdeaCard>` | `VALIDATION_ERROR`, `SYMBOL_NOT_FOUND`, `USER_NOT_FOUND`, `UNAUTHENTICATED` (`following` and `mine` for guests) |
| `GET /ideas/:id` | public | — | **200** `Idea` | `IDEA_NOT_FOUND` |
| `GET /ideas/:id/image` | public | — | **200** the image bytes (no envelope) | `IDEA_NOT_FOUND` |
| `POST /ideas` | verified | `multipart/form-data`: file `image` + text `data` = JSON `{ symbol, interval, direction, title, body?, chartState }` | **201** `Idea` | `VALIDATION_ERROR`, `SYMBOL_NOT_FOUND`, `IMAGE_INVALID`, `EMAIL_NOT_VERIFIED`, `RATE_LIMITED` |
| `PATCH /ideas/:id` | author | `{ title?, direction?, body? }` (≥ 1) | **200** `Idea` | `VALIDATION_ERROR`, `IDEA_NOT_FOUND` |
| `DELETE /ideas/:id` | author | — | **200** `null` | `IDEA_NOT_FOUND` |
| `GET /minds` | public | `sort?` = `latest` \| `following`; `symbol?`, `author?`, `mine?` | **200** `Page<Mind>` | as `GET /ideas` |
| `GET /minds/:id` | public | — | **200** `Mind` | `MIND_NOT_FOUND` |
| `POST /minds` | verified | `{ symbol, body }` | **201** `Mind` | `VALIDATION_ERROR`, `SYMBOL_NOT_FOUND`, `EMAIL_NOT_VERIFIED`, `RATE_LIMITED` |
| `PATCH /minds/:id`, `DELETE /minds/:id` | author | `{ body }` / — | **200** `Mind` / `null` | `VALIDATION_ERROR`, `MIND_NOT_FOUND` |
| `GET /ideas/:id/comments`, `GET /minds/:id/comments` | public | — | **200** `Page<CommentThread>`, top-level oldest first | `IDEA_NOT_FOUND` / `MIND_NOT_FOUND` |
| `POST /ideas/:id/comments`, `POST /minds/:id/comments` | verified | `{ body, parentId? }` | **201** `Comment` | `VALIDATION_ERROR`, `IDEA_NOT_FOUND` / `MIND_NOT_FOUND`, `COMMENT_NOT_FOUND` (parent), `EMAIL_NOT_VERIFIED`, `RATE_LIMITED` |
| `PATCH /comments/:id`, `DELETE /comments/:id` | author | `{ body }` / — | **200** `Comment` / `null` | `VALIDATION_ERROR`, `COMMENT_NOT_FOUND` |
| `PUT` / `DELETE` `/ideas/:id/like`, `/minds/:id/like` | user | — | **200** `{ liked: boolean, likeCount: number }` (idempotent) | `IDEA_NOT_FOUND` / `MIND_NOT_FOUND`, `RATE_LIMITED` |
| `GET /users/:username` | public | — | **200** `PublicProfile` | `USER_NOT_FOUND` |
| `GET /users/:username/followers`, `/following` | public | — | **200** `Page<ProfileCard>`, newest follow first | `USER_NOT_FOUND` |
| `PUT` / `DELETE` `/users/:username/follow` | user | — | **200** `{ following: boolean, followers: number }` (idempotent) | `USER_NOT_FOUND`, `CANNOT_FOLLOW_SELF`, `RATE_LIMITED` |
| `POST /reports` | verified | `{ targetType: 'idea' \| 'mind' \| 'comment', targetId: number, reason: ReportReason, note?: string }` (note ≤ 300) | **201** `{ reported: true }`; a second report of the same item by the same user → **200**, unchanged | `VALIDATION_ERROR`, `*_NOT_FOUND`, `FORBIDDEN` (own content), `EMAIL_NOT_VERIFIED`, `RATE_LIMITED` |
| `GET /community/search` | public | `q` 2–50 chars (trimmed) | **200** `{ ideas: IdeaCard[] /* ≤ 5, title contains q */, users: ProfileCard[] /* ≤ 5, username or display name starts with q */ }` | `VALIDATION_ERROR` |
| `GET /admin/moderation` | admin | — | **200** `Page<ModerationItem>`, newest first | `UNAUTHENTICATED`, `FORBIDDEN` |
| `POST /admin/moderation/:targetType/:id` | admin | `{ action: 'restore' \| 'remove' }` | **200** `{ status: PostStatus }` | `VALIDATION_ERROR`, `FORBIDDEN`, `*_NOT_FOUND` (missing or deleted by its author) |

| Topic | Rule |
|---|---|
| Text | Plain text only. Trimmed, line breaks `\n`, other control characters removed. Title 3–120 (one line), idea body optional 0–5000 (left out or only spaces = `""`), mind 1–1000, comment 1–2000 characters |
| Visibility | `PUBLISHED`: everyone. `HIDDEN` (AI block, 3 reports, admin hold) and `REMOVED` (admin): only the author and admins, everyone else gets the `*_NOT_FOUND` code — also for the image, comments, likes and reports of that item. `DELETED`: nobody. Lists, counts, search and profiles contain `PUBLISHED` only; `mine=true` lists the caller's own published, hidden and removed items |
| Comments | One reply level: replying to a reply attaches to its top-level comment. A deleted top-level comment stays in place (`author` and `body` null) while it has visible replies, else it disappears; a hidden one behaves the same for everybody but its author and admins. `commentCount` counts published comments only |
| Editing | Sets `editedAt`; a changed text is moderated again. The snapshot, symbol, interval and chart state never change. Editing does not make a hidden item visible again |
| `popular` | Ideas of the last 30 days by likes received in the last 7 days, then newest |
| `cursor` | Opaque keyset cursor; malformed → `VALIDATION_ERROR`. A `popular` cursor also fixes the time both windows end |
| Image | The type is read from the bytes (PNG or WebP; the declared type and the file name are ignored), served with that `Content-Type`, `X-Content-Type-Options: nosniff`, `Content-Disposition: inline`; `Cache-Control: public, max-age=31536000, immutable` for a published idea, `private, no-store` for the author/admin view of a hidden one |
| `chartState` | `symbol` and `interval` equal the fields next to it; an unusable state → `VALIDATION_ERROR` (`chartState`, `INVALID_FORMAT`) |
| Rate limits | Per user, own buckets: `community-post` 5 ideas per hour and 20 minds per hour · `community-comment` 30 per 10 min · `community-react` (likes, follows, votes) 120 per min · `community-report` 20 per day. Only accepted requests count; over the limit → `RATE_LIMITED` + `Retry-After` |
| Reports | 3 unresolved reports of different users hide the item (`hiddenBy: 'reports'`) until an admin decides |
| Admin queue | Items that are `HIDDEN`, or whose AI verdict is `review`/`block` without an admin decision, or with unresolved reports. `restore` → `PUBLISHED`, `remove` → `REMOVED` + `COMMUNITY_MODERATION` to the author; both resolve the reports |
| Notifications | Never for your own actions. `COMMUNITY_COMMENT` → author of the idea/mind · `COMMUNITY_REPLY` → author of the top-level comment (and `COMMUNITY_COMMENT` → author of the idea/mind if different) · `COMMUNITY_LIKE` and `COMMUNITY_FOLLOW` once per actor and target, also after undoing and repeating · `COMMUNITY_NEW_IDEA` → ≤ 1000 followers, in the background after the commit · `COMMUNITY_MODERATION` → author, AI block or admin remove |

### 3.16 Assistant — `/api/v1/assistant` (user only, never public; Phase 7f, reviews/phase-7f-assistant.decision.md)

| Method & path | Body / query | Success `data` | Errors |
|---|---|---|---|
| `GET /assistant/status` | — | **200** `AssistantStatus` — `enabled` = AI on and `llm:assistant` budget > 0; `remainingToday` = 30 − the user's stored messages since UTC midnight (≥ 0); demo account: 5 − the messages it sent since UTC midnight (≥ 0). No AI call | — |
| `GET /assistant/conversations` | `limit?` 1–50 (20), `cursor?` | **200** `Page<ConversationCard>`, newest `updatedAt` first (keyset cursor) | `VALIDATION_ERROR` |
| `GET /assistant/conversations/:id` | — | **200** `Conversation` | `CONVERSATION_NOT_FOUND` |
| `DELETE /assistant/conversations/:id` | — | **200** `{ id }` (its messages are deleted with it) | `CONVERSATION_NOT_FOUND` |
| `POST /assistant/messages` | `{ conversationId?: number, text: string (1–1000 after cleaning, plain user text), locale: 'vi'\|'en', context?: { symbol?: string } }` | **201** `{ conversation: ConversationCard, userMessage: AssistantMessage, assistantMessage: AssistantMessage }`; without `conversationId` a new conversation is created | `VALIDATION_ERROR`, `ASSISTANT_OFF`, `CONVERSATION_NOT_FOUND`, `ASSISTANT_BUSY`, `RATE_LIMITED`, `AI_UNAVAILABLE`, `AI_BUDGET_EXHAUSTED` |
| `POST /assistant/messages/:id/confirm-alert` | — | **201** `{ alert: Alert, message: AssistantMessage }` — the draft becomes an alert through the same checks and insert as `POST /alerts` (§3.5), the action becomes `created` with `alertId` | `VALIDATION_ERROR` (id), `ASSISTANT_MESSAGE_NOT_FOUND`, `ACTION_ALREADY_DONE`, then every error of `POST /alerts` in its check order (`VALIDATION_ERROR`, `SYMBOL_NOT_FOUND`, `ALERT_LIMIT_REACHED`, `MARKET_DATA_UNAVAILABLE`, `ALERT_CONDITION_ALREADY_MET`) |
| `POST /assistant/messages/:id/dismiss` | — | **200** `AssistantMessage` with the action `dismissed` | `VALIDATION_ERROR` (id), `ASSISTANT_MESSAGE_NOT_FOUND`, `ACTION_ALREADY_DONE` |

| Rule | Value |
|---|---|
| Check order of `POST /assistant/messages` | body → AI on and budget > 0 (`ASSISTANT_OFF`) → conversation of this user (`CONVERSATION_NOT_FOUND`) → no other message of this user in progress (`ASSISTANT_BUSY`) → 30 per UTC day, demo account 5 (`RATE_LIMITED`, `Retry-After` = seconds to the next UTC midnight) → 6 per minute (bucket `assistant`, `RATE_LIMITED` + `Retry-After`) → the answer (docs/AI.md §5d) |
| Storage | The user message and the answer are inserted together in one transaction **only after the answer succeeded**; a failed message stores nothing and does not count for the day. A new conversation is titled with the first message; a user keeps at most 50 conversations (creating the 51st deletes the least recently updated one). Sending to a conversation moves it to the top |
| Sent to the model | The question, the last 10 stored messages of that conversation as text, the time, and `context.symbol` when it is a TRADING pair (an unknown pair is ignored); never the user's email, username, display name, id, settings, alerts or watchlist |
| Answer text | `<` and `>` are stripped; `[n]` markers refer to `citations` (only articles that the news search returned for this answer); ≤ 6,000 characters |
| Alert drafts | The model can only draft (`action.type = 'alert'`, `status: 'pending'`); nothing is created until the user's `confirm-alert`. Confirm and dismiss lock the message row in one transaction: only a `pending` draft of this user's answer can change, once (two confirms at once → one `201`, one `ACTION_ALREADY_DONE`). A `POST /alerts` error rolls everything back, so the draft stays `pending` and can be retried; after the commit the AlertWorker watches the new alert as after `POST /alerts` |
| Page views | `status`, the lists and a conversation make no AI call |

## 4. Socket.IO

### 4.1 Connection

```ts
io(window.location.origin, {
  path: "/socket.io",
  auth: { token: accessToken ?? undefined },   // omit for guests
  transports: ["websocket", "polling"],
});
```

| Case | Server behaviour |
|---|---|
| No token | Connected as guest (public events only). |
| Valid token | Connected; joins room `user:{id}`. |
| Invalid / expired token | Connection rejected: `connect_error` with `err.data = { code: "UNAUTHENTICATED" \| "TOKEN_EXPIRED" }`. Client calls `/auth/refresh` then reconnects; if refresh fails → reconnect as guest. |
| On every successful connect | Server immediately emits `market:status` with the current status. |

Client must reconnect the socket after login, logout and every token refresh (new `auth.token`). After any reconnect the client re-emits its current `tickers:subscribe` and `kline:subscribe`.

Rooms (server-internal names): `tickers`, `kline:{SYMBOL}:{interval}` (e.g. `kline:BTCUSDT:1h`), `user:{id}`.

### 4.2 Client → server (all with ack callback; ack is the §1.1 envelope)

| Event | Payload | Ack `data` | Ack errors |
|---|---|---|---|
| `tickers:subscribe` | `{}` | `null` | — |
| `tickers:unsubscribe` | `{}` | `null` | — |
| `kline:subscribe` | `{ symbol: string, interval: Interval }` | `null` | `VALIDATION_ERROR`, `SYMBOL_NOT_FOUND`, `SUBSCRIPTION_LIMIT_REACHED` (socket already holds 2 kline subscriptions), `MARKET_DATA_UNAVAILABLE` (200 upstream kline streams already active) |
| `kline:unsubscribe` | `{ symbol: string, interval: Interval }` | `null` | `VALIDATION_ERROR` |

### 4.3 Server → client

| Event | Room / target | Payload |
|---|---|---|
| `tickers:update` | `tickers` | `{ tickers: Ticker[] }` — only symbols that changed, ≤ 1 batch/second |
| `kline:update` | `kline:{SYMBOL}:{interval}` | `{ symbol: string, interval: Interval, candle: Candle }` |
| `market:status` | all sockets | `{ status: MarketStatus, at: number }` |
| `notification:new` | `user:{id}` | `{ notification: Notification, unreadCount: number }` |
| `notification:read` | `user:{id}` | `{ ids: number[], unreadCount: number }` (ids that became read) |

Phase 7e: `notification:new` also carries the community types (§2 `CommunityPayload`); only one event per row that was really written (duplicates by dedupe key send nothing).

Frontend reactions: `notification:new` → toast + update bell + invalidate `notifications` (and `alerts` for `ALERT_TRIGGERED`) queries. `market:status = reconnecting` → "Market data delayed" badge. Socket `disconnect` → "Reconnecting…" banner; `connect` → hide banner, refetch klines for the open chart.

Missed notifications: on every socket `connect` (first connect and every reconnect, including after login/token refresh) a logged-in client invalidates `['notifications']` and `['alerts']`; for unread notifications newer than the newest one already shown in this tab it shows the same toast as `notification:new` and updates the bell. (On a tab's first load the newest fetched notification becomes the baseline; older unread ones are covered by the login summary toast, AC-NOTIF-04.)

## 5. Frontend translation keys tied to this contract

| Source | i18n key |
|---|---|
| `error.code` | `errors.<CODE>` (e.g. `errors.ALERT_NOT_FOUND`); unknown code → `errors.UNKNOWN` |
| `/login?error=<CODE>` (Google redirect errors, §1.2) | `errors.<CODE>` for `GOOGLE_AUTH_FAILED`, `GOOGLE_EMAIL_UNVERIFIED`, `GOOGLE_NOT_CONFIGURED`, `RATE_LIMITED`; any other value is ignored |
| `details[].code` | `validation.<CODE>` with interpolation `{{min}}`, `{{max}}`; field label from `fields.<field>` |
| Notification `ALERT_TRIGGERED` | `notifications.ALERT_TRIGGERED.ABOVE` / `.BELOW` with `{{symbol}}`, `{{targetPrice}}`, `{{triggeredPrice}}` (numbers pre-formatted by locale helpers) |
| Community notifications (Phase 7e) | `notifications.<TYPE>` with `{{actor}}`, `{{title}}` / `{{symbol}}`; `COMMUNITY_MODERATION` + `.hidden` / `.removed` |
| Community pages with `IDEA_NOT_FOUND`, `MIND_NOT_FOUND`, `USER_NOT_FOUND`, and `/me/moderation` for non-admins (Phase 7e) | the translated 404 page; elsewhere `errors.<CODE>` |
| `EMAIL_NOT_VERIFIED` (Phase 7e) | `errors.EMAIL_NOT_VERIFIED` + the "Resend verification email" action |
| `market:status` | `market.status.connected` / `market.status.reconnecting` |
| `SOURCE_UNAVAILABLE` | `errors.SOURCE_UNAVAILABLE` (sections use the translated "Temporarily unavailable" state, `data-testid="source-unavailable"`) |
| `/forgot-password`, `/reset-password`, `/verify-email` errors (Phase 7c3) | `errors.EMAIL_TOKEN_INVALID`, `errors.EMAIL_ALREADY_VERIFIED`, `errors.EMAIL_UNAVAILABLE`, `errors.RATE_LIMITED` |
| `/news/:id` with `NEWS_NOT_FOUND` (Phase 7d) | the translated 404 page; elsewhere `errors.NEWS_NOT_FOUND` |
| `NewsSentiment` | `news.sentiment.positive` / `.neutral` / `.negative` |
| `SourceStatus.status` | `sources.status.ok` / `.stale` / `.unavailable` / `.unconfigured` / `.budget_exhausted` |
| `FearGreedClass`, `TechRating` | `sentiment.class.<CLASS>`, `screener.rating.<RATING>` |
