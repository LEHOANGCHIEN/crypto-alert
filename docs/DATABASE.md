# DATABASE — Crypto Alert

> PostgreSQL 16 with the **pgvector** extension (Phase 7d; image `pgvector/pgvector:pg16` locally and in CI) + Prisma. The Prisma schema in §3 is **authoritative**: copy it verbatim into `backend/prisma/schema.prisma` in Phase 0. JSON field names in `API.md` are the camelCase Prisma field names below.

## 1. Conventions

| Rule | Value |
|---|---|
| Table / column names | `snake_case` in DB (via `@@map` / `@map`); `camelCase` in Prisma and JSON |
| Primary keys | `INTEGER` autoincrement (`Int @id @default(autoincrement())`). **Never BigInt** (ADR-03). |
| Money / prices | `DECIMAL(24,8)` (Binance max 8 decimals). Volumes `DECIMAL(36,8)`. Serialized to JSON as **number** (global serializer, ADR-04). |
| Timestamps | `TIMESTAMPTZ(3)`, always UTC. API: records → ISO 8601 with `Z`; candle times → epoch ms (number). |
| Enums | Postgres enums via Prisma enums (values exactly as below). Interval is `VARCHAR(3)` + CHECK (Prisma enum values can't start with a digit). |
| Deletes | Deleting a user cascades to all their rows. Deleting an alert sets `notifications.alert_id` to NULL (history kept). |
| Market-data cache tables (Phase 7b) | Written only by jobs/providers, read by services; natural or composite primary keys (like `candles`). Money/supply in `coin_catalog` and `market_snapshots` use `DECIMAL(38,12)` (market caps reach 10¹³), percentages `DOUBLE PRECISION`, technical prices `DECIMAL(24,8)`. |
| Business limits | Watchlist ≤ 50, ACTIVE alerts ≤ 20 — enforced in services, not in DB. |
| Email | Stored trimmed + lower-cased (CHECK enforces lower case). |

## 2. Tables

### users
| Column | Type | Constraints |
|---|---|---|
| id | integer | PK, autoincrement |
| email | varchar(254) | NOT NULL, UNIQUE, CHECK `email = lower(email)` |
| password_hash | text | NULL (argon2id; NULL = Google-only account, Phase 7c2). **Never selected into API responses.** |
| email_verified_at | timestamptz(3) | NULL = address not proven yet (Phase 7c3; set by a used verify/reset link or by a Google sign-in; backfilled for accounts with a Google identity) |
| username | varchar(20) | NOT NULL, UNIQUE, CHECK `username ~ '^[a-z0-9_]{3,20}$'` (Phase 7e; made from the display name, never from the email; rules in API.md §3.2) |
| display_name | varchar(50) | NOT NULL |
| bio | varchar(160) | NULL (Phase 7e, public) |
| role | user_role (`user`,`admin`) | NOT NULL, default `user` |
| is_demo | boolean | NOT NULL, default false (Phase 8, migration `phase8_demo`: the public demo account `demo@example.com` created when `DEMO_ACCOUNT=on`; its writes are restricted, API.md §3.1.3. The local seed user stays `false`) |
| created_at | timestamptz(3) | NOT NULL, default now() |
| updated_at | timestamptz(3) | NOT NULL, auto-updated |

### user_identities (Phase 7c2 — linked sign-in providers)
| Column | Type | Constraints |
|---|---|---|
| id | integer | PK, autoincrement |
| user_id | integer | NOT NULL, FK → users.id ON DELETE CASCADE, INDEX |
| provider | identity_provider (`GOOGLE`) | NOT NULL |
| subject | varchar(255) | NOT NULL (the provider's stable user id, the ID token `sub`) |
| email | varchar(254) | NOT NULL (the provider's email at link time; informational) |
| created_at | timestamptz(3) | NOT NULL, default now() |

`UNIQUE (provider, subject)`. Google ID-token signature is not stored; no Google access/refresh tokens are ever stored. A user without a password has `users.password_hash = NULL` and at least one identity.

### email_tokens (Phase 7c3 — single-use account email links)
| Column | Type | Constraints |
|---|---|---|
| id | integer | PK, autoincrement |
| user_id | integer | NOT NULL, FK → users.id ON DELETE CASCADE |
| purpose | email_token_purpose (`VERIFY_EMAIL`, `RESET_PASSWORD`) | NOT NULL |
| token_hash | char(64) | NOT NULL, UNIQUE (SHA-256 hex of the raw token; the raw token is never stored) |
| expires_at | timestamptz(3) | NOT NULL (reset 30 min, verify 24 h) |
| used_at | timestamptz(3) | NULL = unused |
| created_at | timestamptz(3) | NOT NULL, default now() |

`INDEX (user_id, purpose)`. Valid token = `used_at IS NULL AND expires_at > now()`; consuming is one atomic `UPDATE … RETURNING user_id`. Issuing a token marks every earlier unused token of the same user + purpose as used and deletes that user's rows expired more than 7 days ago (no job).

### user_settings (1–1 with users, created together with the user)
| Column | Type | Constraints |
|---|---|---|
| user_id | integer | PK, FK → users.id ON DELETE CASCADE |
| locale | locale (`vi`,`en`) | NOT NULL, default `vi` |
| theme | theme (`dark`,`light`,`system`) | NOT NULL, default `dark` (`system` since 7c4) |
| timezone | varchar(64) | NOT NULL, default `Asia/Ho_Chi_Minh` (IANA name, validated in service) |
| font_size | font_size (`sm`,`md`,`lg`,`xl`) | NOT NULL, default `md` (7c4) |
| reduce_motion | boolean | NOT NULL, default `false` (7c4) |
| number_format | number_format (`comma_decimal`,`dot_decimal`) | NULL = follows the language (7c4) |
| default_interval | varchar(3) | NOT NULL, default `'1h'`, CHECK in (`1m`,`15m`,`1h`,`4h`,`1d`) (7c4) |
| updated_at | timestamptz(3) | NOT NULL, auto-updated |

### refresh_tokens
| Column | Type | Constraints |
|---|---|---|
| id | integer | PK |
| user_id | integer | NOT NULL, FK → users.id ON DELETE CASCADE, INDEX |
| token_hash | char(64) | NOT NULL, UNIQUE (SHA-256 hex of the raw token) |
| expires_at | timestamptz(3) | NOT NULL |
| revoked_at | timestamptz(3) | NULL = still valid |
| replaced_by_id | integer | NULL; id of the token issued on rotation (no FK) |
| created_at | timestamptz(3) | NOT NULL, default now() |

Valid token = `revoked_at IS NULL AND expires_at > now()`. Presenting a token that was **rotated** (`replaced_by_id` set) less than 10 s ago (`revoked_at > now() − 10 s`) is not reuse: issue a new token for that user and revoke nothing else (multi-tab grace window). Reuse detection (revoke ALL of that user's tokens) applies **only** to a rotated token (`replaced_by_id IS NOT NULL`) presented after the 10 s window. A token revoked by logout or change-password (`replaced_by_id IS NULL`) → `REFRESH_TOKEN_INVALID` (cookie cleared) and nothing else is revoked, so other sessions of the user stay valid. Uses existing columns only.

### watchlist_items
| Column | Type | Constraints |
|---|---|---|
| id | integer | PK |
| user_id | integer | NOT NULL, FK → users.id ON DELETE CASCADE |
| symbol | varchar(20) | NOT NULL (e.g. `BTCUSDT`) |
| created_at | timestamptz(3) | NOT NULL, default now() |

UNIQUE (user_id, symbol); INDEX (user_id, created_at). Order in UI = created_at ascending.

### alerts
| Column | Type | Constraints |
|---|---|---|
| id | integer | PK |
| user_id | integer | NOT NULL, FK → users.id ON DELETE CASCADE |
| symbol | varchar(20) | NOT NULL |
| condition | alert_condition (`ABOVE`,`BELOW`) | NOT NULL |
| target_price | decimal(24,8) | NOT NULL, CHECK `> 0` |
| status | alert_status (`ACTIVE`,`TRIGGERED`) | NOT NULL, default `ACTIVE` |
| triggered_price | decimal(24,8) | NULL until triggered |
| created_at | timestamptz(3) | NOT NULL, default now() |
| triggered_at | timestamptz(3) | NULL until triggered |

INDEX (status, symbol) — worker boot load; INDEX (user_id, created_at).
CHECK `alerts_trigger_consistency`: `(status='ACTIVE' AND triggered_at IS NULL AND triggered_price IS NULL) OR (status='TRIGGERED' AND triggered_at IS NOT NULL AND triggered_price IS NOT NULL)`.

### notifications
| Column | Type | Constraints |
|---|---|---|
| id | integer | PK |
| user_id | integer | NOT NULL, FK → users.id ON DELETE CASCADE |
| alert_id | integer | NULL, FK → alerts.id ON DELETE SET NULL |
| type | notification_type (`ALERT_TRIGGERED`; Phase 7e: `COMMUNITY_COMMENT`, `COMMUNITY_REPLY`, `COMMUNITY_LIKE`, `COMMUNITY_FOLLOW`, `COMMUNITY_NEW_IDEA`, `COMMUNITY_MODERATION`) | NOT NULL |
| payload | jsonb | NOT NULL — structured data, **no human sentences** (shape below) |
| read_at | timestamptz(3) | NULL = unread |
| created_at | timestamptz(3) | NOT NULL, default now() |

`dedupe_key` varchar(120) NULL (Phase 7e), UNIQUE (user_id, dedupe_key): NULL keys never collide, so alerts, comments and replies may repeat; `like:<type>:<id>:<actorId>` · `follow:<actorId>` · `idea:<id>` · `mod:<type>:<id>:<status>` are written once. Payload of the community types: API.md §2 `CommunityPayload` (the actor id is only in the key).

INDEX (user_id, created_at DESC); INDEX (user_id, read_at).

`payload` for `ALERT_TRIGGERED` (numbers stored as JSON numbers):
```json
{ "alertId": 12, "symbol": "BTCUSDT", "condition": "ABOVE", "targetPrice": 70000, "triggeredPrice": 70012.5 }
```

### candles (cache of **closed** candles only)
| Column | Type | Constraints |
|---|---|---|
| symbol | varchar(20) | PK part |
| interval | varchar(3) | PK part, CHECK `interval IN ('1m','5m','15m','1h','4h','1d','1w')` (`1w` since Phase 7c; weeks open Monday 00:00 UTC) |
| open_time | timestamptz(3) | PK part (UTC, aligned to interval) |
| close_time | timestamptz(3) | NOT NULL |
| open, high, low, close | decimal(24,8) | NOT NULL |
| volume | decimal(36,8) | NOT NULL (base asset) |
| quote_volume | decimal(36,8) | NOT NULL (USDT) |

PK (symbol, interval, open_time) also serves the range query `WHERE symbol=? AND interval=? AND open_time BETWEEN ? AND ? ORDER BY open_time`. Writes are upserts. No pruning in this project (small volume).

### coin_catalog (Phase 7b — CoinGecko coins, refreshed by jobs)
| Column | Type | Constraints |
|---|---|---|
| coingecko_id | varchar(100) | PK |
| symbol | varchar(30) | NOT NULL (as CoinGecko, lower-case) |
| name | varchar(100) | NOT NULL |
| binance_symbol | varchar(20) | NULL, UNIQUE (`BTCUSDT`; set by the symbol mapping rule, DATA-SOURCES.md) |
| market_cap_rank | integer | NULL, INDEX |
| price_usd, market_cap_usd, fdv_usd, volume_24h_usd, circulating_supply, total_supply, max_supply, ath_usd | decimal(38,12) | NULL |
| change_24h_pct, change_7d_pct, change_30d_pct, change_1y_pct | double precision | NULL |
| sparkline_7d | jsonb | NOT NULL, default `[]` (number[]) |
| categories | text[] | NULL allowed (Prisma list default `{}`); the app always writes an array (our category keys) |
| updated_at | timestamptz(3) | NOT NULL, auto-updated |

### market_snapshots (Phase 7b — own market history, one row per `/global` refresh, kept forever, ~17.5k rows/year)
| Column | Type | Constraints |
|---|---|---|
| id | integer | PK, autoincrement (ADR-03: never BigInt) |
| taken_at | timestamptz(3) | NOT NULL, UNIQUE |
| total_market_cap_usd, total_volume_usd | decimal(38,12) | NOT NULL |
| btc_dominance, eth_dominance, market_cap_change_24h_pct | double precision | NOT NULL |
| stablecoin_market_cap_usd | decimal(38,12) | NULL |

### fear_greed_daily (Phase 7b)
| Column | Type | Constraints |
|---|---|---|
| day | date | PK (UTC) |
| value | integer | NOT NULL, CHECK 0–100 |
| classification | fear_greed_class (`EXTREME_FEAR`,`FEAR`,`NEUTRAL`,`GREED`,`EXTREME_GREED`) | NOT NULL |

### liquidation_buckets (Phase 7b — hourly sample of futures force orders; rows older than 35 days are deleted by a daily job)
| Column | Type | Constraints |
|---|---|---|
| symbol | varchar(20) | PK part |
| hour_start | timestamptz(3) | PK part (UTC), INDEX |
| long_usd, short_usd | decimal(38,12) | NOT NULL, default 0 (a SELL force order = a long liquidated) |

### indicator_snapshots (Phase 7b — SPEC §4.2, one row per USDT pair, recomputed hourly)
| Column | Type | Constraints |
|---|---|---|
| symbol | varchar(20) | PK |
| computed_at | timestamptz(3) | NOT NULL |
| rsi14, ma_score, osc_score | double precision | NULL |
| sma50, sma200, high_52w, low_52w | decimal(24,8) | NULL |
| rating, ma_rating, osc_rating | tech_rating (`STRONG_SELL`,`SELL`,`NEUTRAL`,`BUY`,`STRONG_BUY`) | NULL (fewer than 50 candles → all null) |

### app_markers (v0.7.5.4 — one-time maintenance tasks)
| Column | Type | Constraints |
|---|---|---|
| key | varchar(100) | PK (`maintenance:resanitize-2026-12-05`: the stored article texts were cleaned with the header rule of reviews/news-ai-fixes.decision.md §4; `maintenance:vi-diacritics-2026-12-16`: finished articles whose Vietnamese AI text had no diacritics were queued again and such stored translations deleted, reviews/vi-diacritics.decision.md §4; `maintenance:vi-diacritics-failed-2026-12-16`: articles that had already given up for that reason lost their Vietnamese title, summary and key points, Phase 8 §6) |
| done_at | timestamptz(3) | NOT NULL, default now() |

Written by the server after a complete run of that task; never truncated by `POST /test/reset`. Seed: none.

### source_call_counters (Phase 7b — daily CoinGecko budget guard)
| Column | Type | Constraints |
|---|---|---|
| source | varchar(30) | PK part (`coingecko`; also `coingecko:coin-profiles`, the daily cap of the coin-profiles job; `email`, the daily account-email budget of Phase 7c3; `llm:news-enrich`, `llm:coin-translate` (requests) and `llm:embed`, `llm:search` (texts embedded), the AI budgets of Phase 7d) |
| day | date | PK part (UTC) |
| calls | integer | NOT NULL, default 0 |

Seed: no change (no sample data in the real market-data tables).

### coin_profiles (Phase 7c — CoinGecko project info, plain text, filled by job `coin-profiles`)
| Column | Type | Constraints |
|---|---|---|
| coingecko_id | varchar(100) | PK, FK → coin_catalog(coingecko_id) |
| description | text | NULL (HTML stripped on the server, ≤ 3000 chars, English) |
| description_vi | text | NULL (Phase 7c2: same rules, Vietnamese `description.vi` of CoinGecko; empty → NULL) |
| homepage_url, source_code_url, explorer_url, whitepaper_url | varchar(500) | NULL |
| hashing_algorithm | varchar(100) | NULL |
| genesis_date | date | NULL |
| updated_at | timestamptz(3) | NOT NULL |

### coin_market_cap_daily (Phase 7c — job `coin-market-cap-history`, top 20 coins with a Binance pair)
| Column | Type | Constraints |
|---|---|---|
| coingecko_id | varchar(100) | PK part, FK → coin_catalog |
| day | date | PK part (UTC) |
| market_cap_usd | decimal(38,12) | NOT NULL |

### derivatives_daily (Phase 7c — job `derivatives-daily`, top 100 perpetuals, Binance Futures)
| Column | Type | Constraints |
|---|---|---|
| symbol | varchar(20) | PK part |
| day | date | PK part (UTC) |
| open_interest_usd | decimal(38,12) | NULL |
| funding_rate_avg | double precision | NULL (daily mean of the funding rates) |
| long_short_ratio | double precision | NULL (global account ratio, period 1d) |

### coin_description_translations (Phase 7d — one AI translation per English text, job `ai-coin-translate`)
| Column | Type | Constraints |
|---|---|---|
| coingecko_id | varchar(100) | PK, FK → coin_catalog ON DELETE CASCADE |
| source_hash | char(64) | NOT NULL (SHA-256 hex of the exact `coin_profiles.description` that was sent) |
| text | text | NOT NULL (`''` while no attempt succeeded) |
| model | varchar(100) | NOT NULL |
| attempts | smallint | NOT NULL, default 0 (per `source_hash`, ≤ 3) |
| last_error | varchar(40) | NULL |
| translated_at | timestamptz(3) | NULL until the translation succeeded |

### news_articles (Phase 7d — headline, plain-text source summary, link and, since decision 7d §13, the sanitized full text)
| Column | Type | Constraints |
|---|---|---|
| id | integer | PK, autoincrement |
| source | varchar(40) | NOT NULL (feed id, DATA-SOURCES.md §3e) |
| url | varchar(1000) | NOT NULL, UNIQUE (canonical) |
| title | varchar(300) | NOT NULL |
| title_norm_hash | char(64) | NOT NULL, INDEX with `published_at` |
| source_summary | text | NOT NULL (≤ 600 chars, may be `''`) |
| published_at | timestamptz(3) | NOT NULL, INDEX desc |
| fetched_at | timestamptz(3) | NOT NULL |
| content_hash | char(64) | NOT NULL (SHA-256 of title + `\n` + source_summary) |
| ai_status | news_ai_status (`PENDING`,`DONE`,`FAILED`,`SKIPPED`) | NOT NULL, default `PENDING` |
| ai_attempts | smallint | NOT NULL, default 0 (≤ 3) |
| ai_last_error | varchar(60) | NULL; why the last attempt failed: code + validation path (`INVALID_RESPONSE:summaryEn.max`, `INVALID_RESPONSE:missing`, `INVALID_JSON`, `CUT_OFF`, `HTTP_400`); set on every failed attempt, cleared on success (v0.7.5.4) |
| ai_input_hash | char(64) | NULL = the AI works with title + source summary (`content_hash`); with full text SHA-256 of title + `\n` + its first 6000 characters |
| ai_content_hash | char(64) | NULL (the `ai_input_hash`, or `content_hash` when that is NULL, the AI text was made from) |
| title_vi | varchar(400) | NULL |
| summary_vi, summary_en | text | NULL |
| key_points_vi, key_points_en | text[] | default `{}` (3–5 each when the AI text was made from the full text) |
| sentiment | news_sentiment (`POSITIVE`,`NEUTRAL`,`NEGATIVE`) | NULL |
| ai_model | varchar(100) | NULL |
| ai_at | timestamptz(3) | NULL |
| embedding | vector(768) | NULL, partial HNSW index `vector_cosine_ops` |
| embedding_hash | char(64) | NULL (the `content_hash` that was embedded) |
| content_html | text | NULL (sanitized HTML, only when `content_status` = `OK`) |
| content_status | news_content_status (`PENDING`,`OK`,`UNAVAILABLE`,`FAILED`) | NOT NULL, default `PENDING` |
| content_attempts | smallint | NOT NULL, default 0 (page requests, ≤ 2; 0 when the text came with the feed) |
| content_fetched_at | timestamptz(3) | NULL until the first attempt |
| content_html_vi | text | NULL (Vietnamese translation of `content_html`, made on demand by `POST /news/:id/translate`, sanitized like `content_html`) |
| content_vi_hash | char(64) | NULL (SHA-256 of the `content_html` that was translated; the translation is valid only while it equals SHA-256 of the current `content_html`) |
| content_vi_model | varchar(100) | NULL |
| content_vi_at | timestamptz(3) | NULL |

### news_article_coins (Phase 7d)
| Column | Type | Constraints |
|---|---|---|
| article_id | integer | PK part, FK → news_articles ON DELETE CASCADE |
| coingecko_id | varchar(100) | PK part, FK → coin_catalog ON DELETE CASCADE, INDEX |

### ai_query_cache (Phase 7d — one row per distinct search text, rows older than 30 days are deleted daily)
| Column | Type | Constraints |
|---|---|---|
| query_hash | char(64) | PK (SHA-256 of the trimmed, lower-cased query; the text itself and the user are not stored) |
| embedding | vector(768) | NOT NULL |
| created_at | timestamptz(3) | NOT NULL, default now() |

Seed: no news rows.

### Community tables (Phase 7e)
**Moderation columns** on `ideas`, `minds` and `comments`:
| Column | Type | Meaning |
|---|---|---|
| status | post_status (`PUBLISHED`,`HIDDEN`,`REMOVED`,`DELETED`) | Who may see it: API.md §3.15. Default `PUBLISHED` |
| hidden_by | hidden_by (`AI`,`REPORTS`,`ADMIN`) | NULL unless hidden |
| content_hash | char(64) | SHA-256 of the whole moderated text (idea: title + `\n` + body; the title alone when the body is empty) |
| mod_status | mod_status (`PENDING`,`ALLOW`,`REVIEW`,`BLOCK`,`SKIPPED`) | AI verdict; `SKIPPED` after 3 unusable answers |
| mod_input_hash | char(64) | `content_hash` the verdict was made from; different = moderate again |
| mod_categories · mod_attempts · mod_at | text[] · smallint · timestamptz(3) | AI categories, failed attempts for this text, time of the verdict |
| reviewed_at | timestamptz(3) | Admin decision on this text; an edit clears it |
| created_at · updated_at · edited_at | timestamptz(3) | `edited_at` NULL = never edited by the author |

| Table | Columns (besides the moderation columns) | Constraints |
|---|---|---|
| ideas | author_id, symbol, interval, direction (`LONG`,`SHORT`,`NEUTRAL`), title varchar(120), body text (`''` when the author wrote none), chart_state jsonb (API.md `ChartState`), like_count, comment_count | CHECK body ≤ 5000 chars, counters ≥ 0 |
| idea_images | idea_id PK, mime, width, height, bytes bytea, sha256 | 1–1 with ideas; CHECK mime PNG/WebP, ≤ 1,048,576 bytes. Read only by the image route, never in a list |
| minds | author_id, symbol, body text, like_count, comment_count | CHECK body ≤ 1000 chars, counters ≥ 0 |
| comments | author_id, idea_id / mind_id, parent_id, body text | CHECK exactly one target, body ≤ 2000 chars; the service guarantees that a parent is a top-level comment of the same target |
| likes | user_id, idea_id / mind_id, created_at | CHECK exactly one target; UNIQUE (user_id, idea_id), (user_id, mind_id) |
| follows | follower_id, followee_id, created_at | PK both; CHECK not yourself |
| community_votes | user_id, symbol, day date (UTC), side (`BULL`,`BEAR`), updated_at | PK (user_id, symbol, day) |
| reports | reporter_id, idea_id / mind_id / comment_id, reason, note varchar(300), created_at, resolved_at | CHECK exactly one target; UNIQUE (reporter, target) |

Every foreign key is `ON DELETE CASCADE`. `like_count` and `comment_count` change in the same transaction as the row they count; `comment_count` counts `PUBLISHED` comments only.

### Assistant tables (Phase 7f — reviews/phase-7f-assistant.decision.md §1)
| Table | Columns | Constraints |
|---|---|---|
| assistant_conversations | id serial, user_id, title varchar(80) (the first user message, one line, cut at a word), created_at, updated_at | FK users ON DELETE CASCADE; index (user_id, updated_at DESC). At most **50** per user: creating the 51st deletes the least recently updated ones in the same transaction |
| assistant_messages | id serial, conversation_id, role `"AssistantRole"` (`USER`, `ASSISTANT`), text text (user ≤ 1000 chars; assistant ≤ 6000, stored after post-processing), tool_calls jsonb default `'[]'` (`{ name, args, ok, code? }[]`, args as validated), citations jsonb default `'[]'` (`{ n, newsId }[]`), action jsonb NULL (`AlertDraftAction` / `ScreenAction`, API.md §2), data_at timestamptz(3) NULL (oldest data time of the answer's tool results), model varchar(60) NULL, requests smallint default 0, tokens_in int NULL, tokens_out int NULL, created_at | FK assistant_conversations ON DELETE CASCADE; index (conversation_id, id). A user message and its answer are inserted together in one transaction, only after the answer succeeded; a failed message stores nothing |
| screener_nl_cache | query_hash char(64) PK (SHA-256 of the trimmed, lower-cased, whitespace-collapsed description; the text is never stored), result jsonb (validated `ScreenerQuery` without `cached`), model varchar(60), created_at, last_used_at | Rows unused for 30 days are deleted by the daily job `news-retention` (with `ai_query_cache`) |

The daily limit of 30 messages per user counts the stored `USER` rows of the user's conversations since UTC midnight.

## 3. Prisma schema (authoritative)

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

enum UserRole {
  user
  admin

  @@map("user_role")
}

enum Locale {
  vi
  en

  @@map("locale")
}

enum Theme {
  dark
  light
  system

  @@map("theme")
}

enum FontSize {
  sm
  md
  lg
  xl

  @@map("font_size")
}

enum NumberFormat {
  comma_decimal
  dot_decimal

  @@map("number_format")
}

enum AlertCondition {
  ABOVE
  BELOW

  @@map("alert_condition")
}

enum AlertStatus {
  ACTIVE
  TRIGGERED

  @@map("alert_status")
}

enum NotificationType {
  ALERT_TRIGGERED
  COMMUNITY_COMMENT
  COMMUNITY_REPLY
  COMMUNITY_LIKE
  COMMUNITY_FOLLOW
  COMMUNITY_NEW_IDEA
  COMMUNITY_MODERATION

  @@map("notification_type")
}

model User {
  id                     Int                     @id @default(autoincrement())
  email                  String                  @unique @db.VarChar(254)
  passwordHash           String?                 @map("password_hash")
  emailVerifiedAt        DateTime?               @map("email_verified_at") @db.Timestamptz(3)
  username               String                  @unique @db.VarChar(20)
  displayName            String                  @map("display_name") @db.VarChar(50)
  bio                    String?                 @db.VarChar(160)
  role                   UserRole                @default(user)
  createdAt              DateTime                @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt              DateTime                @updatedAt @map("updated_at") @db.Timestamptz(3)
  settings               UserSettings?
  refreshTokens          RefreshToken[]
  watchlistItems         WatchlistItem[]
  alerts                 Alert[]
  notifications          Notification[]
  identities             UserIdentity[]
  emailTokens            EmailToken[]
  ideas                  Idea[]
  minds                  Mind[]
  comments               Comment[]
  likes                  Like[]
  following              Follow[]                @relation("Following")
  followers              Follow[]                @relation("Followers")
  votes                  CommunityVote[]
  reports                Report[]
  assistantConversations AssistantConversation[]

  @@map("users")
}

enum EmailTokenPurpose {
  VERIFY_EMAIL
  RESET_PASSWORD

  @@map("email_token_purpose")
}

model EmailToken {
  id        Int               @id @default(autoincrement())
  userId    Int               @map("user_id")
  purpose   EmailTokenPurpose
  tokenHash String            @unique @map("token_hash") @db.Char(64)
  expiresAt DateTime          @map("expires_at") @db.Timestamptz(3)
  usedAt    DateTime?         @map("used_at") @db.Timestamptz(3)
  createdAt DateTime          @default(now()) @map("created_at") @db.Timestamptz(3)
  user      User              @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, purpose])
  @@map("email_tokens")
}

enum IdentityProvider {
  GOOGLE

  @@map("identity_provider")
}

model UserIdentity {
  id        Int              @id @default(autoincrement())
  userId    Int              @map("user_id")
  provider  IdentityProvider
  subject   String           @db.VarChar(255)
  email     String           @db.VarChar(254)
  createdAt DateTime         @default(now()) @map("created_at") @db.Timestamptz(3)
  user      User             @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([provider, subject])
  @@index([userId])
  @@map("user_identities")
}

model UserSettings {
  userId    Int      @id @map("user_id")
  locale    Locale   @default(vi)
  theme     Theme    @default(dark)
  timezone  String   @default("Asia/Ho_Chi_Minh") @db.VarChar(64)
  fontSize        FontSize      @default(md) @map("font_size")
  reduceMotion    Boolean       @default(false) @map("reduce_motion")
  numberFormat    NumberFormat? @map("number_format")
  defaultInterval String        @default("1h") @map("default_interval") @db.VarChar(3)
  updatedAt DateTime @updatedAt @map("updated_at") @db.Timestamptz(3)
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@map("user_settings")
}

model RefreshToken {
  id           Int       @id @default(autoincrement())
  userId       Int       @map("user_id")
  tokenHash    String    @unique @map("token_hash") @db.Char(64)
  expiresAt    DateTime  @map("expires_at") @db.Timestamptz(3)
  revokedAt    DateTime? @map("revoked_at") @db.Timestamptz(3)
  replacedById Int?      @map("replaced_by_id")
  createdAt    DateTime  @default(now()) @map("created_at") @db.Timestamptz(3)
  user         User      @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@map("refresh_tokens")
}

model WatchlistItem {
  id        Int      @id @default(autoincrement())
  userId    Int      @map("user_id")
  symbol    String   @db.VarChar(20)
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz(3)
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([userId, symbol])
  @@index([userId, createdAt])
  @@map("watchlist_items")
}

model Alert {
  id             Int            @id @default(autoincrement())
  userId         Int            @map("user_id")
  symbol         String         @db.VarChar(20)
  condition      AlertCondition
  targetPrice    Decimal        @map("target_price") @db.Decimal(24, 8)
  status         AlertStatus    @default(ACTIVE)
  triggeredPrice Decimal?       @map("triggered_price") @db.Decimal(24, 8)
  createdAt      DateTime       @default(now()) @map("created_at") @db.Timestamptz(3)
  triggeredAt    DateTime?      @map("triggered_at") @db.Timestamptz(3)
  user           User           @relation(fields: [userId], references: [id], onDelete: Cascade)
  notifications  Notification[]

  @@index([status, symbol])
  @@index([userId, createdAt])
  @@map("alerts")
}

model Notification {
  id        Int              @id @default(autoincrement())
  userId    Int              @map("user_id")
  alertId   Int?             @map("alert_id")
  type      NotificationType
  payload   Json             @db.JsonB
  dedupeKey String?          @map("dedupe_key") @db.VarChar(120)
  readAt    DateTime?        @map("read_at") @db.Timestamptz(3)
  createdAt DateTime         @default(now()) @map("created_at") @db.Timestamptz(3)
  user      User             @relation(fields: [userId], references: [id], onDelete: Cascade)
  alert     Alert?           @relation(fields: [alertId], references: [id], onDelete: SetNull)

  @@unique([userId, dedupeKey])
  @@index([userId, createdAt(sort: Desc)])
  @@index([userId, readAt])
  @@map("notifications")
}

model Candle {
  symbol      String   @db.VarChar(20)
  interval    String   @db.VarChar(3)
  openTime    DateTime @map("open_time") @db.Timestamptz(3)
  closeTime   DateTime @map("close_time") @db.Timestamptz(3)
  open        Decimal  @db.Decimal(24, 8)
  high        Decimal  @db.Decimal(24, 8)
  low         Decimal  @db.Decimal(24, 8)
  close       Decimal  @db.Decimal(24, 8)
  volume      Decimal  @db.Decimal(36, 8)
  quoteVolume Decimal  @map("quote_volume") @db.Decimal(36, 8)

  @@id([symbol, interval, openTime])
  @@map("candles")
}

enum FearGreedClass {
  EXTREME_FEAR
  FEAR
  NEUTRAL
  GREED
  EXTREME_GREED

  @@map("fear_greed_class")
}

enum TechRating {
  STRONG_SELL
  SELL
  NEUTRAL
  BUY
  STRONG_BUY

  @@map("tech_rating")
}

model CoinCatalog {
  coingeckoId       String   @id @map("coingecko_id") @db.VarChar(100)
  symbol            String   @db.VarChar(30)
  name              String   @db.VarChar(100)
  binanceSymbol     String?  @unique @map("binance_symbol") @db.VarChar(20)
  marketCapRank     Int?     @map("market_cap_rank")
  priceUsd          Decimal? @map("price_usd") @db.Decimal(38, 12)
  marketCapUsd      Decimal? @map("market_cap_usd") @db.Decimal(38, 12)
  fdvUsd            Decimal? @map("fdv_usd") @db.Decimal(38, 12)
  volume24hUsd      Decimal? @map("volume_24h_usd") @db.Decimal(38, 12)
  circulatingSupply Decimal? @map("circulating_supply") @db.Decimal(38, 12)
  totalSupply       Decimal? @map("total_supply") @db.Decimal(38, 12)
  maxSupply         Decimal? @map("max_supply") @db.Decimal(38, 12)
  athUsd            Decimal? @map("ath_usd") @db.Decimal(38, 12)
  change24hPct      Float?   @map("change_24h_pct") @db.DoublePrecision
  change7dPct       Float?   @map("change_7d_pct") @db.DoublePrecision
  change30dPct      Float?   @map("change_30d_pct") @db.DoublePrecision
  change1yPct       Float?   @map("change_1y_pct") @db.DoublePrecision
  sparkline7d       Json     @default("[]") @map("sparkline_7d") @db.JsonB
  categories        String[] @default([])
  updatedAt         DateTime @updatedAt @map("updated_at") @db.Timestamptz(3)

  @@index([marketCapRank])
  profile     CoinProfile?
  marketCaps  CoinMarketCapDaily[]
  translation CoinDescriptionTranslation?
  news        NewsArticleCoin[]

  @@map("coin_catalog")
}

model MarketSnapshot {
  id                     Int      @id @default(autoincrement())
  takenAt                DateTime @unique @map("taken_at") @db.Timestamptz(3)
  totalMarketCapUsd      Decimal  @map("total_market_cap_usd") @db.Decimal(38, 12)
  totalVolumeUsd         Decimal  @map("total_volume_usd") @db.Decimal(38, 12)
  btcDominance           Float    @map("btc_dominance") @db.DoublePrecision
  ethDominance           Float    @map("eth_dominance") @db.DoublePrecision
  stablecoinMarketCapUsd Decimal? @map("stablecoin_market_cap_usd") @db.Decimal(38, 12)
  marketCapChange24hPct  Float    @map("market_cap_change_24h_pct") @db.DoublePrecision

  @@map("market_snapshots")
}

model FearGreedDaily {
  day            DateTime       @id @db.Date
  value          Int
  classification FearGreedClass

  @@map("fear_greed_daily")
}

model LiquidationBucket {
  symbol    String   @db.VarChar(20)
  hourStart DateTime @map("hour_start") @db.Timestamptz(3)
  longUsd   Decimal  @default(0) @map("long_usd") @db.Decimal(38, 12)
  shortUsd  Decimal  @default(0) @map("short_usd") @db.Decimal(38, 12)

  @@id([symbol, hourStart])
  @@index([hourStart])
  @@map("liquidation_buckets")
}

model IndicatorSnapshot {
  symbol     String      @id @db.VarChar(20)
  computedAt DateTime    @map("computed_at") @db.Timestamptz(3)
  rsi14      Float?      @db.DoublePrecision
  sma50      Decimal?    @db.Decimal(24, 8)
  sma200     Decimal?    @db.Decimal(24, 8)
  maScore    Float?      @map("ma_score") @db.DoublePrecision
  oscScore   Float?      @map("osc_score") @db.DoublePrecision
  rating     TechRating?
  maRating   TechRating? @map("ma_rating")
  oscRating  TechRating? @map("osc_rating")
  high52w    Decimal?    @map("high_52w") @db.Decimal(24, 8)
  low52w     Decimal?    @map("low_52w") @db.Decimal(24, 8)

  @@map("indicator_snapshots")
}

model CoinProfile {
  coingeckoId      String    @id @map("coingecko_id") @db.VarChar(100)
  description      String?
  descriptionVi    String?   @map("description_vi")
  homepageUrl      String?   @map("homepage_url") @db.VarChar(500)
  sourceCodeUrl    String?   @map("source_code_url") @db.VarChar(500)
  explorerUrl      String?   @map("explorer_url") @db.VarChar(500)
  whitepaperUrl    String?   @map("whitepaper_url") @db.VarChar(500)
  hashingAlgorithm String?   @map("hashing_algorithm") @db.VarChar(100)
  genesisDate      DateTime? @map("genesis_date") @db.Date
  updatedAt        DateTime  @map("updated_at") @db.Timestamptz(3)
  coin             CoinCatalog @relation(fields: [coingeckoId], references: [coingeckoId], onDelete: Cascade)

  @@map("coin_profiles")
}

model CoinMarketCapDaily {
  coingeckoId  String   @map("coingecko_id") @db.VarChar(100)
  day          DateTime @db.Date
  marketCapUsd Decimal  @map("market_cap_usd") @db.Decimal(38, 12)
  coin         CoinCatalog @relation(fields: [coingeckoId], references: [coingeckoId], onDelete: Cascade)

  @@id([coingeckoId, day])
  @@map("coin_market_cap_daily")
}

model DerivativesDaily {
  symbol          String   @db.VarChar(20)
  day             DateTime @db.Date
  openInterestUsd Decimal? @map("open_interest_usd") @db.Decimal(38, 12)
  fundingRateAvg  Float?   @map("funding_rate_avg") @db.DoublePrecision
  longShortRatio  Float?   @map("long_short_ratio") @db.DoublePrecision

  @@id([symbol, day])
  @@map("derivatives_daily")
}

/// One-time maintenance tasks that ran on this database, e.g. `maintenance:resanitize-2026-12-05` (news-ai-fixes §4).
model AppMarker {
  key    String   @id @db.VarChar(100)
  doneAt DateTime @default(now()) @map("done_at") @db.Timestamptz(3)

  @@map("app_markers")
}

model SourceCallCounter {
  source String   @db.VarChar(30)
  day    DateTime @db.Date
  calls  Int      @default(0)

  @@id([source, day])
  @@map("source_call_counters")
}

enum NewsAiStatus {
  PENDING
  DONE
  FAILED
  SKIPPED

  @@map("news_ai_status")
}

enum NewsSentiment {
  POSITIVE
  NEUTRAL
  NEGATIVE

  @@map("news_sentiment")
}

enum NewsContentStatus {
  PENDING
  OK
  UNAVAILABLE
  FAILED

  @@map("news_content_status")
}

model CoinDescriptionTranslation {
  coingeckoId  String      @id @map("coingecko_id") @db.VarChar(100)
  sourceHash   String      @map("source_hash") @db.Char(64)
  text         String
  model        String      @db.VarChar(100)
  attempts     Int         @default(0) @db.SmallInt
  lastError    String?     @map("last_error") @db.VarChar(40)
  translatedAt DateTime?   @map("translated_at") @db.Timestamptz(3)
  coin         CoinCatalog @relation(fields: [coingeckoId], references: [coingeckoId], onDelete: Cascade)

  @@map("coin_description_translations")
}

model NewsArticle {
  id               Int                         @id @default(autoincrement())
  source           String                      @db.VarChar(40)
  url              String                      @unique @db.VarChar(1000)
  title            String                      @db.VarChar(300)
  titleNormHash    String                      @map("title_norm_hash") @db.Char(64)
  sourceSummary    String                      @map("source_summary")
  publishedAt      DateTime                    @map("published_at") @db.Timestamptz(3)
  fetchedAt        DateTime                    @map("fetched_at") @db.Timestamptz(3)
  contentHash      String                      @map("content_hash") @db.Char(64)
  aiStatus         NewsAiStatus                @default(PENDING) @map("ai_status")
  aiAttempts       Int                         @default(0) @map("ai_attempts") @db.SmallInt
  aiLastError      String?                     @map("ai_last_error") @db.VarChar(60)
  aiInputHash      String?                     @map("ai_input_hash") @db.Char(64)
  aiContentHash    String?                     @map("ai_content_hash") @db.Char(64)
  titleVi          String?                     @map("title_vi") @db.VarChar(400)
  summaryVi        String?                     @map("summary_vi")
  summaryEn        String?                     @map("summary_en")
  keyPointsVi      String[]                    @default([]) @map("key_points_vi")
  keyPointsEn      String[]                    @default([]) @map("key_points_en")
  sentiment        NewsSentiment?
  aiModel          String?                     @map("ai_model") @db.VarChar(100)
  aiAt             DateTime?                   @map("ai_at") @db.Timestamptz(3)
  embedding        Unsupported("vector(768)")?
  embeddingHash    String?                     @map("embedding_hash") @db.Char(64)
  contentHtml      String?                     @map("content_html")
  contentStatus    NewsContentStatus           @default(PENDING) @map("content_status")
  contentAttempts  Int                         @default(0) @map("content_attempts") @db.SmallInt
  contentFetchedAt DateTime?                   @map("content_fetched_at") @db.Timestamptz(3)
  contentHtmlVi    String?                     @map("content_html_vi")
  contentViHash    String?                     @map("content_vi_hash") @db.Char(64)
  contentViModel   String?                     @map("content_vi_model") @db.VarChar(100)
  contentViAt      DateTime?                   @map("content_vi_at") @db.Timestamptz(3)
  coins            NewsArticleCoin[]

  @@index([publishedAt(sort: Desc)])
  @@index([titleNormHash, publishedAt])
  @@map("news_articles")
}

model NewsArticleCoin {
  articleId   Int         @map("article_id")
  coingeckoId String      @map("coingecko_id") @db.VarChar(100)
  article     NewsArticle @relation(fields: [articleId], references: [id], onDelete: Cascade)
  coin        CoinCatalog @relation(fields: [coingeckoId], references: [coingeckoId], onDelete: Cascade)

  @@id([articleId, coingeckoId])
  @@index([coingeckoId])
  @@map("news_article_coins")
}

model AiQueryCache {
  queryHash String                     @id @map("query_hash") @db.Char(64)
  embedding Unsupported("vector(768)")
  createdAt DateTime                   @default(now()) @map("created_at") @db.Timestamptz(3)

  @@map("ai_query_cache")
}

// Phase 7e — community
enum PostStatus {
  PUBLISHED
  HIDDEN
  REMOVED
  DELETED

  @@map("post_status")
}

enum HiddenBy {
  AI
  REPORTS
  ADMIN

  @@map("hidden_by")
}

enum ModStatus {
  PENDING
  ALLOW
  REVIEW
  BLOCK
  SKIPPED

  @@map("mod_status")
}

enum IdeaDirection {
  LONG
  SHORT
  NEUTRAL

  @@map("idea_direction")
}

enum VoteSide {
  BULL
  BEAR

  @@map("vote_side")
}

enum ReportReason {
  SPAM
  SCAM
  ABUSE
  SEXUAL
  OTHER

  @@map("report_reason")
}

model Idea {
  id            Int           @id @default(autoincrement())
  authorId      Int           @map("author_id")
  symbol        String        @db.VarChar(20)
  interval      String        @db.VarChar(3)
  direction     IdeaDirection
  title         String        @db.VarChar(120)
  body          String
  chartState    Json          @map("chart_state") @db.JsonB
  likeCount     Int           @default(0) @map("like_count")
  commentCount  Int           @default(0) @map("comment_count")
  status        PostStatus    @default(PUBLISHED)
  hiddenBy      HiddenBy?     @map("hidden_by")
  contentHash   String        @map("content_hash") @db.Char(64)
  modStatus     ModStatus     @default(PENDING) @map("mod_status")
  modInputHash  String?       @map("mod_input_hash") @db.Char(64)
  modCategories String[]      @default([]) @map("mod_categories")
  modAttempts   Int           @default(0) @map("mod_attempts") @db.SmallInt
  modAt         DateTime?     @map("mod_at") @db.Timestamptz(3)
  reviewedAt    DateTime?     @map("reviewed_at") @db.Timestamptz(3)
  createdAt     DateTime      @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt     DateTime      @updatedAt @map("updated_at") @db.Timestamptz(3)
  editedAt      DateTime?     @map("edited_at") @db.Timestamptz(3)
  author        User          @relation(fields: [authorId], references: [id], onDelete: Cascade)
  image         IdeaImage?
  comments      Comment[]
  likes         Like[]
  reports       Report[]

  @@index([status, createdAt(sort: Desc)])
  @@index([symbol, createdAt(sort: Desc)])
  @@index([authorId, createdAt(sort: Desc)])
  @@map("ideas")
}

model IdeaImage {
  ideaId Int    @id @map("idea_id")
  mime   String @db.VarChar(20)
  width  Int    @db.SmallInt
  height Int    @db.SmallInt
  bytes  Bytes
  sha256 String @db.Char(64)
  idea   Idea   @relation(fields: [ideaId], references: [id], onDelete: Cascade)

  @@map("idea_images")
}

model Mind {
  id            Int        @id @default(autoincrement())
  authorId      Int        @map("author_id")
  symbol        String     @db.VarChar(20)
  body          String
  likeCount     Int        @default(0) @map("like_count")
  commentCount  Int        @default(0) @map("comment_count")
  status        PostStatus @default(PUBLISHED)
  hiddenBy      HiddenBy?  @map("hidden_by")
  contentHash   String     @map("content_hash") @db.Char(64)
  modStatus     ModStatus  @default(PENDING) @map("mod_status")
  modInputHash  String?    @map("mod_input_hash") @db.Char(64)
  modCategories String[]   @default([]) @map("mod_categories")
  modAttempts   Int        @default(0) @map("mod_attempts") @db.SmallInt
  modAt         DateTime?  @map("mod_at") @db.Timestamptz(3)
  reviewedAt    DateTime?  @map("reviewed_at") @db.Timestamptz(3)
  createdAt     DateTime   @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt     DateTime   @updatedAt @map("updated_at") @db.Timestamptz(3)
  editedAt      DateTime?  @map("edited_at") @db.Timestamptz(3)
  author        User       @relation(fields: [authorId], references: [id], onDelete: Cascade)
  comments      Comment[]
  likes         Like[]
  reports       Report[]

  @@index([status, createdAt(sort: Desc)])
  @@index([symbol, createdAt(sort: Desc)])
  @@index([authorId, createdAt(sort: Desc)])
  @@map("minds")
}

model Comment {
  id            Int        @id @default(autoincrement())
  authorId      Int        @map("author_id")
  ideaId        Int?       @map("idea_id")
  mindId        Int?       @map("mind_id")
  parentId      Int?       @map("parent_id")
  body          String
  status        PostStatus @default(PUBLISHED)
  hiddenBy      HiddenBy?  @map("hidden_by")
  contentHash   String     @map("content_hash") @db.Char(64)
  modStatus     ModStatus  @default(PENDING) @map("mod_status")
  modInputHash  String?    @map("mod_input_hash") @db.Char(64)
  modCategories String[]   @default([]) @map("mod_categories")
  modAttempts   Int        @default(0) @map("mod_attempts") @db.SmallInt
  modAt         DateTime?  @map("mod_at") @db.Timestamptz(3)
  reviewedAt    DateTime?  @map("reviewed_at") @db.Timestamptz(3)
  createdAt     DateTime   @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt     DateTime   @updatedAt @map("updated_at") @db.Timestamptz(3)
  editedAt      DateTime?  @map("edited_at") @db.Timestamptz(3)
  author        User       @relation(fields: [authorId], references: [id], onDelete: Cascade)
  idea          Idea?      @relation(fields: [ideaId], references: [id], onDelete: Cascade)
  mind          Mind?      @relation(fields: [mindId], references: [id], onDelete: Cascade)
  parent        Comment?   @relation("CommentReplies", fields: [parentId], references: [id], onDelete: Cascade)
  replies       Comment[]  @relation("CommentReplies")
  reports       Report[]

  @@index([ideaId, createdAt])
  @@index([mindId, createdAt])
  @@index([parentId])
  @@map("comments")
}

model Like {
  id        Int      @id @default(autoincrement())
  userId    Int      @map("user_id")
  ideaId    Int?     @map("idea_id")
  mindId    Int?     @map("mind_id")
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz(3)
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  idea      Idea?    @relation(fields: [ideaId], references: [id], onDelete: Cascade)
  mind      Mind?    @relation(fields: [mindId], references: [id], onDelete: Cascade)

  @@unique([userId, ideaId])
  @@unique([userId, mindId])
  @@index([ideaId, createdAt])
  @@map("likes")
}

model Follow {
  followerId Int      @map("follower_id")
  followeeId Int      @map("followee_id")
  createdAt  DateTime @default(now()) @map("created_at") @db.Timestamptz(3)
  follower   User     @relation("Following", fields: [followerId], references: [id], onDelete: Cascade)
  followee   User     @relation("Followers", fields: [followeeId], references: [id], onDelete: Cascade)

  @@id([followerId, followeeId])
  @@index([followeeId])
  @@map("follows")
}

model CommunityVote {
  userId    Int      @map("user_id")
  symbol    String   @db.VarChar(20)
  day       DateTime @db.Date
  side      VoteSide
  updatedAt DateTime @updatedAt @map("updated_at") @db.Timestamptz(3)
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@id([userId, symbol, day])
  @@index([symbol, day])
  @@map("community_votes")
}

model Report {
  id         Int          @id @default(autoincrement())
  reporterId Int          @map("reporter_id")
  ideaId     Int?         @map("idea_id")
  mindId     Int?         @map("mind_id")
  commentId  Int?         @map("comment_id")
  reason     ReportReason
  note       String?      @db.VarChar(300)
  createdAt  DateTime     @default(now()) @map("created_at") @db.Timestamptz(3)
  resolvedAt DateTime?    @map("resolved_at") @db.Timestamptz(3)
  reporter   User         @relation(fields: [reporterId], references: [id], onDelete: Cascade)
  idea       Idea?        @relation(fields: [ideaId], references: [id], onDelete: Cascade)
  mind       Mind?        @relation(fields: [mindId], references: [id], onDelete: Cascade)
  comment    Comment?     @relation(fields: [commentId], references: [id], onDelete: Cascade)

  @@unique([reporterId, ideaId])
  @@unique([reporterId, mindId])
  @@unique([reporterId, commentId])
  @@map("reports")
}

// ─── Phase 7f — AI assistant (reviews/phase-7f-assistant.decision.md §1) ───

enum AssistantRole {
  USER
  ASSISTANT
}

/// At most 50 per user: creating the 51st deletes the least recently updated one in the same transaction.
model AssistantConversation {
  id        Int                @id @default(autoincrement())
  userId    Int                @map("user_id")
  /// The first user message, one line, cut at a word.
  title     String             @db.VarChar(80)
  createdAt DateTime           @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt DateTime           @updatedAt @map("updated_at") @db.Timestamptz(3)
  user      User               @relation(fields: [userId], references: [id], onDelete: Cascade)
  messages  AssistantMessage[]

  @@index([userId, updatedAt(sort: Desc)])
  @@map("assistant_conversations")
}

/// A user message and its answer are inserted together, only after the answer succeeded.
model AssistantMessage {
  id             Int                   @id @default(autoincrement())
  conversationId Int                   @map("conversation_id")
  role           AssistantRole
  text           String
  /// `{ name, args, ok, code? }[]`, args as validated
  toolCalls      Json                  @default("[]") @map("tool_calls")
  /// `{ n, newsId }[]`
  citations      Json                  @default("[]")
  /// AlertDraftAction | ScreenAction (API.md §2)
  action         Json?
  /// Oldest data time of the tool results of this answer
  dataAt         DateTime?             @map("data_at") @db.Timestamptz(3)
  model          String?               @db.VarChar(60)
  requests       Int                   @default(0) @db.SmallInt
  tokensIn       Int?                  @map("tokens_in")
  tokensOut      Int?                  @map("tokens_out")
  createdAt      DateTime              @default(now()) @map("created_at") @db.Timestamptz(3)
  conversation   AssistantConversation @relation(fields: [conversationId], references: [id], onDelete: Cascade)

  @@index([conversationId, id])
  @@map("assistant_messages")
}

/// One row per distinct description (SHA-256 of the trimmed, lower-cased, whitespace-collapsed text; the text is never stored).
model ScreenerNlCache {
  queryHash  String   @id @map("query_hash") @db.Char(64)
  result     Json
  model      String   @db.VarChar(60)
  createdAt  DateTime @default(now()) @map("created_at") @db.Timestamptz(3)
  lastUsedAt DateTime @default(now()) @map("last_used_at") @db.Timestamptz(3)

  @@map("screener_nl_cache")
}
```

### 3.1 Raw SQL appended to the `init` migration
Create the migration with `prisma migrate dev --name init --create-only`, append this to its `migration.sql`, then apply:

```sql
ALTER TABLE "users"   ADD CONSTRAINT "users_email_lowercase" CHECK ("email" = lower("email"));
ALTER TABLE "alerts"  ADD CONSTRAINT "alerts_target_price_positive" CHECK ("target_price" > 0);
ALTER TABLE "alerts"  ADD CONSTRAINT "alerts_trigger_consistency" CHECK (
  ("status" = 'ACTIVE'    AND "triggered_at" IS NULL     AND "triggered_price" IS NULL) OR
  ("status" = 'TRIGGERED' AND "triggered_at" IS NOT NULL AND "triggered_price" IS NOT NULL));
ALTER TABLE "candles" ADD CONSTRAINT "candles_interval_valid" CHECK ("interval" IN ('1m','5m','15m','1h','4h','1d'));
```

### 3.2 Raw SQL appended to the `phase7b_market_data` migration
```sql
ALTER TABLE "fear_greed_daily" ADD CONSTRAINT "fear_greed_daily_value_range" CHECK ("value" BETWEEN 0 AND 100);
```

### 3.3 Raw SQL in the `phase7c_symbol` migration
The `candles_interval_valid` constraint of §3.1 is replaced so the candle cache accepts weekly candles (the two foreign keys written here as raw SQL are replaced by Prisma-declared relations in the `phase7c_relations` migration, §3.4):
```sql
ALTER TABLE "candles" DROP CONSTRAINT "candles_interval_valid";
ALTER TABLE "candles" ADD CONSTRAINT "candles_interval_valid" CHECK ("interval" IN ('1m','5m','15m','1h','4h','1d','1w'));
ALTER TABLE "coin_profiles" ADD CONSTRAINT "coin_profiles_coin_fk" FOREIGN KEY ("coingecko_id") REFERENCES "coin_catalog"("coingecko_id") ON DELETE CASCADE;
ALTER TABLE "coin_market_cap_daily" ADD CONSTRAINT "coin_market_cap_daily_coin_fk" FOREIGN KEY ("coingecko_id") REFERENCES "coin_catalog"("coingecko_id") ON DELETE CASCADE;
```

### 3.4 `phase7c_relations` migration
Drops the two raw foreign keys of §3.3 and recreates them from the Prisma relations `CoinProfile.coin` / `CoinMarketCapDaily.coin` (`ON DELETE CASCADE`), so `prisma migrate dev` sees no drift. Generated by Prisma, no hand-written SQL.

### 3.5 Phase 7c2 migrations
- `phase7c2_google_auth` (Prisma-generated, no hand-written SQL): `users.password_hash` becomes nullable; enum `identity_provider`; table `user_identities` with `UNIQUE (provider, subject)`, index on `user_id`, FK to `users` `ON DELETE CASCADE`. `POST /test/reset` needs no change: `TRUNCATE users … CASCADE` also empties `user_identities`.
- `phase7c2_profile_vi` (Prisma-generated `ALTER TABLE coin_profiles ADD COLUMN description_vi`, plus one appended statement): `UPDATE coin_profiles SET updated_at = '1970-01-01';` so the normal job (`coin-profiles`, ≤ 25 calls per UTC day, budget guard unchanged) refetches every existing row and fills the Vietnamese text.

### 3.6 Phase 7c3 migration
`phase7c3_email` (Prisma-generated, plus one hand-written statement at the end): `users.email_verified_at`; enum `email_token_purpose`; table `email_tokens` (`UNIQUE (token_hash)`, index `(user_id, purpose)`, FK to `users` `ON DELETE CASCADE`). Backfill, same migration — Google already verified these addresses; every other existing user stays unverified:
```sql
UPDATE "users" SET "email_verified_at" = now() WHERE "id" IN (SELECT "user_id" FROM "user_identities");
```
`POST /test/reset` needs no change: `TRUNCATE users … CASCADE` also empties `email_tokens`.

### 3.7 Phase 7c4 migration
`phase7c4_settings` (Prisma-generated with `--create-only`, plus one hand-written statement): `ALTER TYPE "theme" ADD VALUE 'system'` (not used inside the same migration, so it is safe in one transaction on PostgreSQL 16); enums `font_size` and `number_format`; `user_settings` gains `font_size` (default `md`), `reduce_motion` (default `false`), `number_format` (NULL), `default_interval` (VARCHAR(3), default `'1h'`). Appended by hand (Prisma does not model CHECK constraints):
```sql
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_default_interval_check" CHECK ("default_interval" IN ('1m','15m','1h','4h','1d'));
```
Existing rows take the column defaults. The seed demo user needs no change (defaults).

### 3.8 Phase 7d migration
`phase7d_news_ai` (Prisma-generated with `--create-only`, plus two hand-written statements: the first and the last). It needs a PostgreSQL 16 that ships pgvector, so the database server is changed **before** this migration runs (locally `docker compose up -d --force-recreate postgres`, the volume is kept; production: decision 7d §12):
```sql
CREATE EXTENSION IF NOT EXISTS vector;                                        -- first statement
CREATE INDEX "news_articles_embedding_hnsw_idx" ON "news_articles"            -- last statement
  USING hnsw ("embedding" vector_cosine_ops) WHERE "embedding" IS NOT NULL;
```
- Prisma has no vector type and cannot declare an HNSW index: the columns are `Unsupported("vector(768)")` and are read and written only with `$queryRaw` / `$executeRaw` in `modules/news/news-vector.repository.ts` and `modules/ai/query-cache.repository.ts`. The index is **partial** (its condition changes nothing for our queries), because Prisma ignores partial indexes when it compares the schema with the database and therefore never proposes to drop it.
- Vectors of different embedding models cannot be compared: changing `GEMINI_EMBED_MODEL` needs a migration that clears `embedding`, `embedding_hash` and `ai_query_cache`.

### 3.9 Phase 7d full text migration
`phase7d_news_fulltext` (Prisma-generated, no hand-written SQL): enum `news_content_status` and the new columns of `news_articles`. Existing articles start as `PENDING`; their AI text stays and is made again once, when their full text arrives.

### 3.10 Phase 7e migration
`phase7e_community` (Prisma-generated with `--create-only`, plus hand-written parts): the enums and tables above, `users.username` / `users.bio`, the new `notification_type` values (added but not used in the same migration) and `notifications.dedupe_key`.
- **Username backfill** (hand-written; between the comments `-- backfill:start` and `-- backfill:end`, which the integration test uses): the column is added as NULL, every existing user gets a name from `display_name` with the rules of API.md §3.2 (`normalize(…, NFD)`, so the database encoding must be **UTF8**), duplicates and reserved names get `_<id>`, then `NOT NULL`, the format CHECK and the UNIQUE index follow. `backend/src/modules/users/username.ts` has the same steps for new users.
- **CHECK constraints** (hand-written, Prisma does not model them): `users_username_format`, `ideas_body_length`, `ideas_counts`, `idea_images_mime`, `idea_images_size`, `minds_body_length`, `minds_counts`, `comments_body_length`, `comments_one_target`, `likes_one_target`, `follows_not_self`, `reports_one_target`.

### 3.11 News translation migration (v0.7.5.3)
`news_translate` (Prisma-generated, no hand-written SQL): the four nullable `content_*vi*` columns of `news_articles` (reviews/news-translate.decision.md). Nothing is backfilled; retention is unchanged (the translation is deleted with its article). `npm run news:resanitize` also cleans `content_html_vi` and, when that translation was valid for the old `content_html`, moves `content_vi_hash` to the hash of the cleaned text.

### 3.12 News AI fixes migrations (v0.7.5.4)
`news_ai_last_error` (reviews/news-ai-fixes.decision.md §2): adds `news_articles.ai_last_error` VARCHAR(60) NULL, then a one-time recovery, hand-written:
```sql
UPDATE "news_articles" SET "ai_status" = 'PENDING', "ai_attempts" = 0, "ai_last_error" = NULL
WHERE "ai_status" = 'FAILED' AND "published_at" > now() - interval '14 days';
```
(tested in `test/integration/news-ai-recovery.int-spec.ts`). Locally it touched 41 rows.

`app_markers` (Prisma-generated): the table `app_markers` (key, done_at). Startup task `NewsMaintenanceService` runs `resanitizeArticles` once per database (marker `maintenance:resanitize-2026-12-05`), which also moves `content_vi_hash` of a valid translation, as `npm run news:resanitize` does. Startup task `repairViDiacritics` (marker `maintenance:vi-diacritics-2026-12-16`, vi-diacritics §4, no migration): `ai_status = 'DONE'` rows whose `title_vi`, `summary_vi` or `key_points_vi` lack Vietnamese diacritics → `ai_status = 'PENDING'`, `ai_attempts = 0`, `ai_last_error = 'INVALID_RESPONSE:vi_no_diacritics'`; a `content_html_vi` without diacritics → `content_html_vi` and `content_vi_hash` NULL.

### 3.13 Phase 7f migration
`phase7f_assistant` (Prisma-generated with `--create-only`, no hand-written SQL): the enum `AssistantRole`, the tables `assistant_conversations`, `assistant_messages` and `screener_nl_cache`, the indexes `assistant_conversations_user_id_updated_at_idx` (user_id, updated_at DESC) and `assistant_messages_conversation_id_id_idx`, both foreign keys `ON DELETE CASCADE`. Nothing is backfilled; the seed is unchanged (no demo conversations). `POST /test/reset` truncates the three tables.

## 4. Relations

```mermaid
erDiagram
  users ||--|| user_settings : has
  users ||--o{ refresh_tokens : has
  users ||--o{ user_identities : "linked sign-in (Phase 7c2)"
  users ||--o{ email_tokens : "reset / verify links (Phase 7c3)"
  users ||--o{ watchlist_items : has
  users ||--o{ alerts : has
  users ||--o{ notifications : has
  alerts |o--o{ notifications : "source (SET NULL on delete)"
  candles }o..o{ alerts : "no FK (symbol only)"
  coin_catalog ||--o| coin_profiles : "project info (Phase 7c)"
  coin_catalog ||--o| coin_description_translations : "AI translation (Phase 7d)"
  news_articles ||--o{ news_article_coins : "tagged with (Phase 7d)"
  coin_catalog ||--o{ news_article_coins : ""
  users ||--o{ ideas : "writes (Phase 7e)"
  users ||--o{ minds : "writes (Phase 7e)"
  ideas ||--|| idea_images : snapshot
  ideas |o--o{ comments : ""
  minds |o--o{ comments : ""
  comments |o--o{ comments : "reply to"
  ideas |o--o{ likes : ""
  minds |o--o{ likes : ""
  users ||--o{ follows : "follower / followee"
  users ||--o{ community_votes : ""
  users ||--o{ reports : "reports ideas, minds, comments"
  users ||--o{ assistant_conversations : "AI assistant (Phase 7f)"
  assistant_conversations ||--o{ assistant_messages : ""
```

The other Phase 7b market-data tables (`market_snapshots`, `fear_greed_daily`, `liquidation_buckets`, `indicator_snapshots`, `source_call_counters`) `ai_query_cache` (Phase 7d) and `screener_nl_cache` (Phase 7f) have no relations: they are caches keyed by symbol / day / hash.

## 5. Migration policy

| Rule | Detail |
|---|---|
| First migration | Phase 0 creates **one** migration `init` with the full schema of §3 + §3.1 (all tables exist from day one, even if features come later). |
| Every change | Edit `schema.prisma` → `npx prisma migrate dev --name <snake_case_description>` → commit the schema **and** the new `prisma/migrations/<timestamp>_<name>/` folder together. Update this file in the same commit. |
| Forbidden | `prisma db push` (anywhere), editing or deleting an already-committed migration, manual DDL on the deployed DB. |
| Local dev DB | `crypto_alert` (docker-compose). `prisma migrate dev` allowed. |
| Test DB | `crypto_alert_test`. The integration-test script and the Playwright `webServer` run `prisma migrate deploy` against the test `DATABASE_URL` before running (locally and in CI). Between tests: `TRUNCATE users, candles, coin_catalog, coin_profiles, coin_market_cap_daily, derivatives_daily, market_snapshots, fear_greed_daily, liquidation_buckets, indicator_snapshots, source_call_counters, coin_description_translations, news_articles, news_article_coins, ai_query_cache RESTART IDENTITY CASCADE` (via `POST /api/v1/test/reset`; the community tables of Phase 7e go with `users … CASCADE`), then seed and load the mock fixtures (Phase 7b). |
| Production | `prisma migrate deploy` runs in the start command before the app boots. |
| Rollback | Never "down" migrate. Fix forward with a new migration. |

## 6. Seed policy (`backend/prisma/seed.ts`, run with `npm run db:seed -w backend`)

**Community demo data (Phase 7e, local databases only, never through `/test/reset`):** 3 verified users and 6 ideas with snapshots (`backend/prisma/seed-assets/`), plus minds, comments, likes, follows and votes; created once, a second run changes nothing. The people are `lan.demo@example.com`, `huy.demo@example.com` and `tri.demo@example.com` with the password of the demo user. "Local" = the host of `DATABASE_URL` is `localhost`, `127.0.0.1` or `::1`; any other database gets only the demo user. The texts count as reviewed, so `ai-moderate` sends none of them. Code: `backend/src/seed/seed-community.ts`.

Idempotent: upserts the demo user, then **deletes and recreates** only the demo user's watchlist, alerts and notifications. Never touches other users. The triggered demo alert is created 2 h before the reset and triggered 1 h before it.

**Community samples (any database, explicit switch; reviews/community-samples.decision.md):** env `COMMUNITY_SAMPLES` = `off` (default) | `load` | `remove`, applied by `modules/community-samples` once after the app is listening (background; never blocks or fails the start). `load` writes in ONE interactive transaction (`timeout 60 s`, `maxWait 10 s`): 5 users (emails `<username>@samples.crypto-alert.invalid`, `password_hash` NULL, no identity, verified, bio ending " · Tài khoản minh hoạ của đồ án"), 8 ideas with real Binance snapshots + their real `chart_state` (`backend/prisma/community-samples/*.webp` + `charts.json`, captured by `scripts/capture-community-samples.mjs`; 2 ideas without body), 14 minds, 20 comments (5 replies), likes, follows between them, votes for the UTC day of the load; `created_at` spread over the 5 days before the load; every item `status` PUBLISHED, `mod_status` ALLOW, `mod_input_hash` = `content_hash`, `reviewed_at` set (no AI request); counters consistent; rows written directly (no notification row, no socket event). A second `load` does nothing while any `@samples.crypto-alert.invalid` user exists. `remove` deletes those users; CASCADE removes their settings, ideas (+ images), minds, comments, likes, follows, votes, reports and everything attached to their posts, including real users' likes, comments and reports on them; notifications of real users stay. The local `db:seed` path and its local-only guard are unchanged.

| Data | Value |
|---|---|
| User | email `demo@example.com`, password `Demo@123456`, display name `Demo User`, username `demo` (Phase 7e), role `user`, **email verified** (`email_verified_at` = seed time; Phase 7c3) |
| Settings | `vi`, `dark`, `Asia/Ho_Chi_Minh`, font size `md`, reduce motion off, number format `null`, default interval `1h` (the column defaults, Phase 7c4) |
| Watchlist | `BTCUSDT`, `ETHUSDT`, `SOLUSDT` (in this order) |
| Active alerts | `BTCUSDT ABOVE 1000000`; `ETHUSDT BELOW 100` (far from real prices so they don't fire during a demo) |
| Triggered alert | `SOLUSDT ABOVE 100`, `triggered_price 101.5`, `triggered_at` = seed time − 1 h |
| Notification | 1 unread `ALERT_TRIGGERED` for the triggered alert (payload per §2) |

Satisfies AC-OPS-02. The seed never creates candles.
