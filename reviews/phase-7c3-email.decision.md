# Decision — Phase 7c3 "Forgot password + email verification" (owner request)

Date: 2026-12-02 · Decided by: project coordinator (on behalf of the owner) · Owner approval: build forgot/reset password and email verification as a small phase after 7c2, before 7d (2026-12-02 04:03).
Direct owner request (coordination rule 5). Parents: `reviews/phase-7a-foundation.decision.md` (shared rules), `reviews/phase-7c2-google-auth.decision.md` (identity/auth patterns). Where this file and an older doc/decision differ for this phase, this file wins.

## 0. Scope
**Build:** "Forgot password?" → email with a single-use reset link → set a new password; email verification after register (soft: nothing is locked for unverified users) with a banner and "Resend"; an `EmailProvider` abstraction (`brevo` | `mock` | `off`) sending through Brevo's HTTPS API; closing the pre-account-takeover residual risk of ADR-18; docs.
**Do NOT build:** email/Telegram/push **alert** notifications (still out of scope), changing the email address, magic-link login, email templates stored in Brevo, marketing email, open/click tracking, any new dependency (Node `crypto` + `fetch` only — stop and ask if one seems needed).
Phase plan: branch `phase-7c3-email`, tag **`v0.7.3.2`**, settings **Sonnet 5.5 + High** (security-sensitive, like 7c2), review Opus 5.5 + High. Later phases keep their names and tags.
Why Brevo over SMTP: Railway Hobby blocks outbound SMTP; Brevo's API is HTTPS (`POST https://api.brevo.com/v3/smtp/email`, header `api-key`), free tier 300 emails/day.

## 1. Email provider and config
- `backend/src/modules/email/`: interface `EmailProvider { name: 'brevo'|'mock'|'off'; isEnabled(): boolean; send(msg: { to: string; subject: string; html: string; text: string; purpose: EmailTokenPurpose }): Promise<void> }`; implementations `brevo` (fetch, 10 s timeout, JSON body `{ sender: {name, email}, to: [{email}], subject, htmlContent, textContent }`, non-2xx → throws `HTTP_<status>`), `mock` (in-memory outbox, newest first, max 50), `off`. Services never call Brevo directly. CLAUDE.md MUST 7: add "account email (`EmailProvider`)" to the provider list.
- Sending never blocks or fails the HTTP request that triggered it: the token row is written in the request; the send runs after the response is produced (`void this.mailer.send(...).catch(log)`), so the response time does not depend on whether the account exists or on Brevo.
- Daily budget guard: `source_call_counters` row with `source = 'email'` (no migration needed); `EMAIL_DAILY_BUDGET` (default 250, below Brevo's 300). Budget reached → the email is skipped and logged once per day; `/health` `sources.email` = `{ provider, status: ok|unconfigured|budget_exhausted|unavailable, callsToday, dailyBudget, lastErrorCode, lastSuccessAt }` (same `SourceStatus` shape; does not affect `status`).
- Logs: never the token, the link, the email body or `BREVO_API_KEY`; log only `{ purpose, userId, provider, result }`.
- Env (`.env.example`, ARCHITECTURE §10.1, CI + Playwright env = `mock`):
  - `EMAIL_PROVIDER` = `brevo` | `mock` | `off` (default `off`; the app refuses `mock` when `NODE_ENV=production`).
  - `BREVO_API_KEY` (never commit, print or log), `EMAIL_FROM` (the sender address verified in Brevo), `EMAIL_FROM_NAME` (default `Crypto Alert`), `APP_PUBLIC_URL` (origin used in links, no trailing slash: local `http://localhost:5173`, production `https://web-production-49fda79f.up.railway.app`), `EMAIL_DAILY_BUDGET` (250). With `brevo`, an empty key/from/url means `off` + one warning log.
  - Test endpoints (API §3.8) additionally require `EMAIL_PROVIDER=mock` (same rule as 7c2).
- `GET /auth/providers` → `{ google: boolean, email: boolean }`.

## 2. Data
Migration `phase7c3_email` (+ DATABASE.md):
- `users.email_verified_at TIMESTAMPTZ(3) NULL` (Prisma `emailVerifiedAt DateTime? @map("email_verified_at") @db.Timestamptz(3)`).
- enum `EmailTokenPurpose` { `VERIFY_EMAIL`, `RESET_PASSWORD` } (`@@map("email_token_purpose")`).
- table `email_tokens`: `id` Int PK, `user_id` FK → users ON DELETE CASCADE, `purpose`, `token_hash` CHAR(64) UNIQUE (SHA-256 hex, like `refresh_tokens`), `expires_at` TIMESTAMPTZ(3), `used_at` TIMESTAMPTZ(3) NULL, `created_at`; index (`user_id`, `purpose`).
- Backfill in the same migration: `UPDATE users SET email_verified_at = now() WHERE id IN (SELECT user_id FROM user_identities);` (Google already verified those addresses). Other existing users stay unverified.
- Seed: the demo user is verified (`emailVerifiedAt` = seed time).
- Rows: issuing a token deletes that user's rows of any purpose expired more than 7 days ago (no job needed).

## 3. Tokens
- Raw token = 32 random bytes, base64url (43 chars); only its SHA-256 hex is stored. TTL: `RESET_PASSWORD` 30 min, `VERIFY_EMAIL` 24 h.
- Issuing a token of a purpose marks every earlier unused token of the same user + purpose as used (only the newest link works).
- Consuming is atomic and inside the same transaction as its effect: `UPDATE email_tokens SET used_at = now() WHERE token_hash = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > now()` must affect exactly 1 row, else `EMAIL_TOKEN_INVALID` (unknown, wrong purpose, used, expired — one code, no detail).
- Links carry the token in the **URL fragment**, never in the query: `<APP_PUBLIC_URL>/reset-password#token=<raw>` and `<APP_PUBLIC_URL>/verify-email#token=<raw>`. The fragment is not sent to our server, not written to access logs and not sent as `Referer`. The page reads it, removes it at once with `history.replaceState`, then POSTs it in a JSON body.

## 4. Endpoints (API.md §3.1)
| Method & path | Auth | Body | Success | Errors |
|---|---|---|---|---|
| `POST /auth/forgot-password` | public, own rate-limit bucket `email` (`EMAIL_RATE_LIMIT_PER_MINUTE` per IP, default 5, e2e 5; separate from the login bucket) | `{ email }` | **200** `null` always (valid format), whether or not the account exists. If it exists (any account, including Google-only) and no `RESET_PASSWORD` token was issued for it in the last 60 s: issue token + send. | `VALIDATION_ERROR`, `RATE_LIMITED`, `EMAIL_UNAVAILABLE` (only when the provider is off) |
| `POST /auth/reset-password` | public, bucket `email` | `{ token, newPassword }` | **200** `null`: one transaction = consume token, set `passwordHash` (argon2id), set `emailVerifiedAt` if NULL, revoke **all** refresh tokens of the user. Does not log in. | `VALIDATION_ERROR` (same `newPassword` rules), `EMAIL_TOKEN_INVALID`, `RATE_LIMITED` |
| `POST /auth/verify-email` | public, bucket `email` | `{ token }` | **200** `null`: consume token + set `emailVerifiedAt` (kept if already set) | `VALIDATION_ERROR`, `EMAIL_TOKEN_INVALID`, `RATE_LIMITED` |
| `POST /auth/resend-verification` | user + cookie | — | **200** `null`: issue `VERIFY_EMAIL` token + send | `EMAIL_ALREADY_VERIFIED`, `RATE_LIMITED` (one per user per 60 s, `Retry-After`), `EMAIL_UNAVAILABLE` (provider off or daily budget reached), `UNAUTHENTICATED` |
- `POST /auth/register`: after the commit, when the provider is enabled, issue a `VERIFY_EMAIL` token and send (non-blocking). Response shape unchanged.
- `UserMe` gains `emailVerified: boolean`. Google-created users and Google-linked users are verified (§5).
- New error codes (API §1.2 + translation keys): `EMAIL_TOKEN_INVALID` 400, `EMAIL_ALREADY_VERIFIED` 409, `EMAIL_UNAVAILABLE` 503.
- Validation of `token`: string, 43 chars, base64url charset (`[A-Za-z0-9_-]`) → else `VALIDATION_ERROR`. Responses never contain a token, hash or `passwordHash` (AC-AUTH-09 extended to the four endpoints).

## 5. Google linking change (closes ADR-18 residual risk)
In `GoogleAccountService` step 2 (link to an existing account with the same email), inside the same transaction:
- account **verified** (`emailVerifiedAt` not NULL) → unchanged 7c2 behaviour (password kept; refresh tokens revoked if it has a password).
- account **unverified** → `passwordHash = NULL`, every refresh token revoked, `emailVerifiedAt = now()`. Reason: the address was never proven, so whoever set that password may not own the mailbox; the real owner (proven by Google) can set a password later on `/account` or via "Forgot password".
- new Google user (step 3) → `emailVerifiedAt = now()`.
AC-OAUTH-02 is unchanged (the demo account is seeded verified). ADR-18's residual-risk sentence is updated to "closed in 7c3 (ADR-19)".

## 6. Email content
- Language = the user's `settings.locale` (vi/en). Templates in `backend/src/modules/email/templates.ts` (backend strings; not frontend i18n). Plain HTML (no images, no external CSS, no tracking pixels) + text version with the same content. `displayName` HTML-escaped.
- Reset: subject vi "Đặt lại mật khẩu Crypto Alert" / en "Reset your Crypto Alert password"; body: greeting with display name, one button/link, "link expires in 30 minutes and works once", "if you did not ask, ignore this email — your password is unchanged".
- Verify: subject vi "Xác minh email Crypto Alert" / en "Verify your Crypto Alert email"; link expires in 24 hours.
- Footer line: the project title (CLAUDE.md) and `APP_PUBLIC_URL`.

## 7. Frontend
- `/forgot-password` (guest only): email field → generic translated message `auth.forgot.sent` ("Nếu email này có tài khoản, chúng tôi đã gửi liên kết đặt lại mật khẩu."), form disabled 60 s after submit. Link "Quên mật khẩu?" on `/login` under the password field (`data-testid="forgot-password-link"`), only when `providers.email`.
- `/reset-password` (public): reads `#token`, strips it, shows new password + confirm (same client rules as register) → success → `/login` with translated toast `auth.reset.success`. Missing/invalid token → translated `EMAIL_TOKEN_INVALID` message + link "Gửi lại liên kết" → `/forgot-password`.
- `/verify-email` (public): reads `#token`, strips it, POSTs once on load → translated "Email đã được xác minh" with a link to `/` (or to `/account` when logged in) / `EMAIL_TOKEN_INVALID` message with a resend button when logged in. If logged in, the cached `UserMe` is refetched.
- Banner in the **site shell** (not the chart shell) for a logged-in unverified user when `providers.email`: translated text + "Gửi lại email" button (`data-testid="verify-email-banner"`); dismiss hides it for the browser session only. It is part of the normal page flow inside the site shell's scroll area (not fixed/sticky), height ≤ 48 px at 375 px width. Existing tests mostly use the verified demo account or a guest; if an existing test fails only because of the banner, stop and report it — do not edit that test.
- `/account`: line `data-testid="email-verified-status"` ("Đã xác minh" / "Chưa xác minh") next to the read-only email; resend button when unverified.
- Every string in `vi.json` + `en.json`; tokens from the design tokens only; mobile layout like `/login`.
- Nothing is locked for unverified users (soft verification): watchlist, alerts, account all work.

## 8. Test support (API §3.8, only under the test-endpoint rule)
| Method & path | Body | Success | Effect |
|---|---|---|---|
| `GET /test/email/outbox` | — | `{ messages: { to, subject, text, purpose, link, sentAt }[] }` newest first | What the mock "sent" (`link` = the URL found in the body) |
| `POST /test/email/enabled` | `{ enabled: boolean }` | `{ ok: true }` | Mock on/off (`/auth/providers` → `email`) |
| `POST /test/email/expire-tokens` | `{ email: string }` | `{ ok: true }` | Sets `expires_at` of that user's tokens to the past |
`POST /test/reset` also clears the outbox, sets the mock on and resets the `email` rate-limit bucket and the 60 s per-user/per-address windows.

## 9. Allowed doc edits (item 0) — these and only these
- SPEC: §0.1 C5 → "Register, login (email + password or **Google**), logout, change/set password, **forgot/reset password by email, email verification (soft)**, update profile. Account emails only through Brevo's HTTPS API." §1 Out of scope: replace "email/Telegram/push notifications, forgot/reset password" with "email/Telegram/push **alert** notifications" (keep every other item). F1 heading → "F1 Account — `AC-AUTH`, `AC-PROF`, `AC-OAUTH`, `AC-EMAIL`". New ACs AC-EMAIL-01…07 (§10) after AC-OAUTH-05. §6 Security row: append "email tokens hashed (SHA-256), single-use, short-lived, sent in the URL fragment". No other SPEC change.
- API.md: §1.2 three error codes; §2 `UserMe.emailVerified`, `Providers.email`, `sources.email`; §3.1 four endpoints + register sentence + §3.1.2 "Account email (Phase 7c3)" (tokens, fragment links, buckets); §3.1.1 account-resolution sentence (§5); §3.8 test endpoints + reset sentence + `EMAIL_PROVIDER` in the rule; §5 keys.
- DATABASE.md: `users.email_verified_at`, `email_tokens`, enum, §3.6 "Phase 7c3 migration" (backfill SQL), seed policy (demo verified), `source_call_counters` source `email`.
- ARCHITECTURE: §6 new row "Account email (7c3)" (§1, §3, §5) and one sentence in the "Google sign-in" row (§5); Rate limit row: separate `email` bucket; §10.1 env vars of §1 + `EMAIL_RATE_LIMIT_PER_MINUTE`; §12 `ADR-19 | 2026-12-02 · Account email via Brevo HTTPS API, hashed single-use tokens in the URL fragment, soft verification, unverified-account Google link clears the password | Railway blocks SMTP; owner request | Mock provider in tests` and ADR-18 residual-risk sentence → "closed in 7c3 (ADR-19)".
- DATA-SOURCES.md: Brevo row (endpoint, free quota 300/day, `EMAIL_DAILY_BUDGET` 250, nothing cached, attribution none).
- CLAUDE.md: MUST 7 sentence (§1). PROGRESS: section "Phase 7c3 — Forgot password + email verification" with the §11 checklist; status row 7c3 (`phase-7c3-email`, Sonnet 5.5 + High, v0.7.3.2). TRACEABILITY: AC-EMAIL-01…07 pending. `backend/CONTEXT.md` / `frontend/CONTEXT.md`: email module rule + new test ids.

## 10. Acceptance criteria (SPEC text, F1)
| ID | Steps → expected result |
|---|---|
| AC-EMAIL-01 | Mock email on. `/login` shows "Quên mật khẩu?" → `/forgot-password` → enter `Demo@Example.com` → translated generic sent message. Outbox: exactly 1 message to `demo@example.com`, purpose `RESET_PASSWORD`, Vietnamese subject, link `<APP_PUBLIC_URL>/reset-password#token=<43 chars>`. Open the link → the address bar no longer contains the token → new password + confirm → `/login` with translated success toast; old password → `INVALID_CREDENTIALS`; new password logs in; a session opened before in browser B is logged out at its next authenticated action. |
| AC-EMAIL-02 | No existence leak: an unknown email gets the same message and the same `200 null` response as AC-EMAIL-01 and nothing in the outbox. A Google-only account (AC-OAUTH-01 identity) gets a reset email; after resetting, `hasPassword:true` and password login works. A second request for the same address within 60 s → same message, no second email. 6 requests within 1 minute from one client (test limit 5) → translated `RATE_LIMITED`; password login still works (separate bucket). Responses of the four new endpoints contain no token, hash or `passwordHash`. |
| AC-EMAIL-03 | Token rules: a used reset link opened again → translated `EMAIL_TOKEN_INVALID`, password unchanged; after `POST /test/email/expire-tokens` the link → `EMAIL_TOKEN_INVALID`; requesting a second reset makes the first link invalid and the second valid; a verification link pasted as a reset token → `EMAIL_TOKEN_INVALID`; a weak new password → inline field error and the same link still works afterwards. |
| AC-EMAIL-04 | Register a new user with locale `en` → lands on `/`, `verify-email-banner` visible (translated); outbox has 1 `VERIFY_EMAIL` message in English with `/verify-email#token=`. Opening the link logged out → translated "Email verified", token removed from the URL; logging in → no banner; `GET /users/me` → `emailVerified:true`; `/account` `email-verified-status` = verified. Opening the same link again → `EMAIL_TOKEN_INVALID`. |
| AC-EMAIL-05 | Unverified user on `/account`: status "not verified" + resend button → success toast, a new outbox message, the previous verification link now `EMAIL_TOKEN_INVALID`; pressing again within 60 s → translated `RATE_LIMITED`. Soft verification: the unverified user can add a watchlist symbol and create an alert. Demo account (verified): no banner, no resend button; `POST /auth/resend-verification` → `EMAIL_ALREADY_VERIFIED`. |
| AC-EMAIL-06 | Provider off (`POST /test/email/enabled {enabled:false}`): `GET /auth/providers` → `email:false`; no "Quên mật khẩu?" link; `/forgot-password` shows the translated `EMAIL_UNAVAILABLE` message instead of the form; no banner for an unverified user; register still works and the outbox stays empty; `POST /auth/forgot-password` → `EMAIL_UNAVAILABLE`. |
| AC-EMAIL-07 | Google link on an unverified account: register `victim@gmail.com` with a password (unverified) and keep that session → Google identity `{sub:"g-victim", email:"victim@gmail.com", emailVerified:true}` → logged into that same account with `hasPassword:false`, `emailVerified:true`, `identities:["google"]`; the old password → `INVALID_CREDENTIALS`; the earlier password session is logged out at its next authenticated action. A new Google user (AC-OAUTH-01) is `emailVerified:true` with no banner. |
Backend tests (real DB, mock provider): token hashing (DB holds no raw token), atomic single use (two parallel consumes → exactly one succeeds), expiry, purpose mismatch, newest-only rule, reset revokes all refresh tokens, verify keeps an existing `emailVerifiedAt`, register sends after commit and a provider error does not fail register, budget guard skips at the limit, Brevo request shape (unit test with a fake `fetch`: URL, `api-key` header, body fields, 10 s timeout, non-2xx → error), link-change rules of §5, migration backfill.

## 11. Checklist (PROGRESS)
- [ ] Doc edits §9 + this decision (`docs: open phase 7c3 email`)
- [ ] Migration `phase7c3_email` + `EmailProvider` (brevo, mock, off) + config/env + budget guard + `/auth/providers.email` + `/health sources.email`
- [ ] Tokens + forgot/reset/verify/resend endpoints + register sending + email templates vi/en (unit + integration tests)
- [ ] Google linking change §5 (integration tests)
- [ ] Frontend: `/forgot-password`, `/reset-password`, `/verify-email`, login link, site-shell banner, `/account` status + resend (vi/en)
- [ ] Playwright AC-EMAIL-01…07 (`e2e/tests/core/email.spec.ts`), regression (AC-AUTH-*, AC-PROF-*, AC-OAUTH-* unchanged and green), TRACEABILITY, CONTEXT test ids, log line
Expected "old → new" test changes (none weakened): `errors.spec` documented codes 22 → 25; `env.spec` test-endpoint rule also needs `EMAIL_PROVIDER=mock` (+ cases `brevo`/`off`); `UserMe` snapshots gain `emailVerified`; `providers` responses gain `email`; `/health` expectations gain `sources.email`. TRACEABILITY total 128 → 135 ACs.

## 12. Owner actions (before merge; never paste a key in a chat)
1. Brevo account (free) → Senders, domains & dedicated IPs → Senders → add the sender address you will use (e.g. your Gmail) and confirm the verification email.
2. SMTP & API → API keys → Generate a new API key → copy it once.
3. Security → Authorized IPs: deactivate IP blocking (Railway's outbound IP changes).
4. If Brevo shows a transactional click-tracking option, turn it off (links must not be rewritten).
5. Local `.env`: `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY`, `EMAIL_FROM`, `EMAIL_FROM_NAME=Crypto Alert`, `APP_PUBLIC_URL=http://localhost:5173`. Railway → web → Variables: the same with `APP_PUBLIC_URL=https://web-production-49fda79f.up.railway.app`.
Known limit: a Gmail address as sender through Brevo may land in spam (Gmail's DMARC policy); acceptable for the demo; a custom domain would fix it (not in scope).

## 13. Review — "Check specifically"
Raw tokens never stored, logged or returned; fragment links only (no token in any query string, log or response); single-use enforced atomically in the same transaction as the effect; newest-only rule; reset revokes all sessions; forgot-password responses identical for existing/unknown/Google-only accounts and not waiting on the provider; separate `email` rate-limit bucket + 60 s windows; soft verification (nothing locked); §5 link rule on unverified accounts; mock-only in CI and `mock` refused in production; no new dependency; existing auth/OAuth tests not weakened.

## 14. Additions after plan review (2026-12-02)
- Accepted: additive test endpoint `POST /test/email/reset-limits` → `{ ok: true }` (clears only the 60 s windows and the `email` rate-limit bucket; not tokens, outbox or DB), same test-endpoint rule, documented in API §3.8, logged as a deviation.
- Accepted: token field errors reuse `INVALID_TYPE` / `TOO_SHORT` / `TOO_LONG` (no new field codes).
- Accepted: run the full existing e2e suite right after the frontend item; a test failing only because of the banner → stop and report, do not edit it.
- Accepted: the register-time verification email does not start the 60 s resend window.
- Reminder: AC-PROF-04's existing test is not touched; the deterministic "browser B → /account → /login" check belongs to AC-EMAIL-01 only. The SPEC §3 routes table stays unchanged (routes documented in API.md / ARCHITECTURE).
