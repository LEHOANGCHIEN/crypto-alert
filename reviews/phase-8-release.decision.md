# Decision — Phase 8 Release (hardening, demo account, CI, README) · 2026-12-16

Decided by: project coordinator; the owner delegated the three open choices ("Claude tự quyết định", 2026-12-16): demo account on production **with restrictions**, CI **cache + 2 e2e shards**, **no new RSS source**. Production at start: `v0.7.6.1` (main `a2a7440`). Branch `phase-8-release`, tags **`v0.8`** then **`v1.0`** on the merge commit. This file wins over older docs for this phase; reviews/phase-7a-foundation.decision.md keeps the shared rules. No new runtime dependency except `helmet` if it is not installed yet (check `package.json` first; `@nestjs/throttler` only if the existing rate-limit module cannot do §4c).

## 0. Scope
The PROGRESS "Phase 8 — Release" checklist + the backlog below. Not in scope: new RSS sources, custom screener thresholds (owner chose fixed buckets, 2026-12-16), new pages or features beyond §1.

## 1. Demo account on production (AC-OPS-02 + new AC-OPS-03)
- Migration `phase8_demo`: `users.is_demo BOOLEAN NOT NULL DEFAULT false`. Never edit older migrations.
- `db:seed` stays as today (local demo user, `is_demo = false`, unrestricted — e2e relies on it).
- Env `DEMO_ACCOUNT` = `off` (default) | `on`, read in `config/env.ts`, documented in `.env.example` and ARCHITECTURE §10.1. With `on`, a startup task (after `listen`, background, never fails startup, logs counts only — same pattern as `COMMUNITY_SAMPLES`) upserts `demo@example.com` (password `Demo@123456`, argon2 as usual, display name "Tài khoản demo", `is_demo = true`, email verified) and applies the **demo reset**: watchlist BTCUSDT, ETHUSDT, SOLUSDT; exactly 2 ACTIVE alerts far from the live price (BTCUSDT above 2× and ETHUSDT below 0.5× the current price, rounded to a readable step) and 1 TRIGGERED alert (SOLUSDT) with 1 unread notification; default settings; the demo's assistant conversations, other alerts and notifications deleted. A job `demo-reset` runs the same reset daily at 00:00 UTC (only when `on`). With `off` nothing runs and the demo user, if present, is untouched.
- Restrictions apply only when `is_demo = true`: new error `DEMO_READ_ONLY` (403, vi/en texts, API.md §1.2) on every community write (ideas, minds, comments, likes, follows, reports, votes), password change, email change, display name/username change, account deletion, Google linking; forgot-password for the demo email answers the usual generic 200 and sends nothing. Assistant: 5 stored messages per UTC day (instead of 30); screener text parse: 5 per UTC day. Alerts, watchlist, settings, translate button: allowed (reset daily). Nothing stored when refused.
- Login without typing the password: `GET /api/v1/auth/demo` → `{ enabled: boolean }` (public); `POST /api/v1/auth/demo` → logs in as the demo user exactly like `POST /auth/login` (same cookies, same login rate limit) when enabled, else 404 `NOT_FOUND`. `/login` shows a secondary button "Dùng tài khoản demo" / "Use the demo account" only when enabled.
- Banner for a demo session (below the site header and in the chart shell, text token, no extra colour/shadow): "Bạn đang dùng tài khoản demo. Dữ liệu được đặt lại mỗi ngày lúc 07:00 (giờ Việt Nam); đăng bài và đổi thông tin tài khoản bị tắt." (en equivalent). `GET /users/me` exposes `isDemo`.
- Test-only endpoints (loaded only when test endpoints are enabled): `POST /test/demo/flag { email, isDemo }`, `POST /test/demo/reset`, and a way to toggle `DEMO_ACCOUNT` for the Playwright run (test env or `POST /test/demo/enabled`).
- ADR-24 in ARCHITECTURE §12: "Public demo account on production, restricted by `users.is_demo`, reset daily; no password in the client (`POST /auth/demo`)".

## 2. i18n sweep (AC-I18N-02)
Playwright test exactly as SPEC: English via `lang-toggle` on every listed page/state (and every page added since: markets, screener, heatmap, news list/article, ideas, minds, assistant dock and `/assistant`, settings, watchlist, alerts, notifications, 404, auth pages incl. forgot/reset/verify, static pages) → no visible text with Vietnamese diacritics, no raw i18n keys in either language; `<html lang>` correct. Data that is legitimately Vietnamese (a user's own text, news `titleVi` in vi only) must not be visible in English mode; if some data is shown in English mode by design (a username), exclude it by a test id, list every exclusion in TRACEABILITY.

## 3. UX, mobile, accessibility pass
- Loading skeletons, empty states, the error boundary and toasts on every page; mobile pass at 390×844 (no horizontal scroll on any page; reuse `expectNoSiteOverflow`), including the hero on phones (poster/video size, text and buttons not covered; the 960 media variant is used below 1024 px).
- Accessibility: visible focus ring on every interactive element, token contrast ≥ 4.5:1 for body text and ≥ 3:1 for large text/icons in both themes (computed in a unit test from the token values), `+`/`−` signs on every change value (colour is never the only cue), `aria-label` on icon-only buttons. Fix what fails; list fixes in PROGRESS.

## 4. Security and API hygiene
a) `helmet` (or the equivalent headers if already set) with a CSP that keeps the app working (Lightweight Charts, Google sign-in, NASA media, news images: allow what the app actually loads — list it); cookie flags in production (`Secure`, `HttpOnly`, `SameSite=Lax` for the refresh cookie) proven by an integration test with `NODE_ENV=production` settings.
b) Test endpoints impossible in production (already guarded — add an integration test that boots with production env and gets 404 on `/test/reset` and the new `/test/demo/*`).
c) `GET /market/klines` throttled per client IP (`RATE_LIMITED` + `Retry-After`; limit generous enough for the chart: e.g. 120/min; state the number) — reviews/phase-2-review.decision.md R4; API.md §3.3, ARCHITECTURE security row.
d) `npm audit --omit=dev`: fix high/critical with patch/minor updates; a fix that needs a major upgrade → do not upgrade, list it in PROGRESS with the advisory id. `secrets:check --all` clean.
e) The Vietnamese-diacritics detector skips the mock marker `[vi] ` only when the LLM provider is `mock` (today it skips it for every provider).

## 5. Health and version
- Root `package.json` version → `1.0.0`; `/health` `version` reads it reliably in production (not `npm_package_version`, which depends on how the process was started) and adds `commit` = first 7 chars of `RAILWAY_GIT_COMMIT_SHA` or `null`.
- A source whose job has not finished a run since the process started reports `status: "starting"` (not `unavailable`); overall `status` unaffected. API.md §2 `SourceStatus`, frontend status displays (treat as neutral).

## 6. News: articles that stay without diacritics
An article whose enrichment ends FAILED with `INVALID_RESPONSE:vi_no_diacritics` must not keep unaccented Vietnamese fields: on that final failure set `title_vi`, `summary_vi`, key points to NULL (the UI already shows the English original for articles without AI text). One-time startup task (marker `maintenance:vi-diacritics-failed-2026-12-16`) does the same for rows already FAILED with that error (production: at least id 31). Integration test.

## 7. Test hygiene and flakes (root causes only — never retries, sleeps, longer timeouts or CI re-runs)
- AC-ALERT-12: `menu-logout` detached on click (CI run 47489505334 attempt 1). Find the re-render that replaces the menu, fix it in the component or wait for the stable state in the test; prove with `--repeat-each=30`.
- Sweep e2e for "click a link / goto, then fill or click a test id of the new page" without first waiting for a test id of the new page (pattern of AC-EMAIL-01, AC-NEWS-07); fix every hit; list them.
- `PreferencesSync`: a language (or theme) the user picks while the session is being restored must win over the account value applied after the restore (race seen in AC-NEWS-07). Vitest for it.

## 8. CI
- Split `.github/workflows/ci.yml` into job `check` (secrets, typecheck, lint, unit, integration, assistant eval, build) and job `e2e` as a matrix of 2 shards (`npx playwright test --shard=i/2`, each with its own Postgres service, `workers: 1` unchanged), each job `timeout-minutes: 30`. The Playwright browser **and its system packages** must not be downloaded from apt on every run: run the e2e jobs in the official Playwright container image matching the installed `@playwright/test` version, or cache equivalently — state which and the measured time. Upload one report per shard.
- Bump GitHub actions to their current majors so no "Node 20 is deprecated" warning remains (check each action's latest release; state versions).
- Railway "Wait for CI" must still wait for every job: verify in the docs/ARCHITECTURE deploy section and say how.
- Target: whole workflow ≤ 18 min wall time; report the measured times of the last run.

## 9. README and screenshots
- README final (Vietnamese first, English summary): title, features (incl. AI assistant, RAG news, community), live URL, demo account (`demo@example.com` / `Demo@123456`, restrictions, daily reset) and the "Dùng tài khoản demo" button, how to run locally, architecture summary (link docs), tech stack, data sources and attributions, licence note for icons (simple-icons CC0, bootstrap-icons MIT).
- `docs/screenshots/` (PNG, 1440×900 unless noted, mock data, Playwright script committed under `scripts/`): home dark + light, supercharts with indicators, symbol overview, markets, screener, heatmap, news list + article with AI summary, ideas + one idea, assistant dock with a tool answer, alerts + notifications, settings, mobile 390×844 (home, chart, dock), English home.

## 10. Allowed doc edits (item 0 — these and only these)
- docs/SPEC.md: §1 scope line adds "· demo account (Phase 8)"; AC-OPS-03 added exactly as §11; AC-OPS-02 unchanged.
- CLAUDE.md: Commands section only if a script name changes (state it); nothing else.
- API.md, DATABASE.md, ARCHITECTURE.md, AI.md, DATA-SOURCES.md (§1/§4/§5/§6/§8 changes), TRACEABILITY (AC-OPS-03 pending), PROGRESS checklist (add the backlog items of this file as unticked lines).

## 11. AC-OPS-03 (SPEC text)
| AC-OPS-03 | Demo account on production (`DEMO_ACCOUNT=on`; tests use the test-only switches): `/login` shows "Dùng tài khoản demo" and one click logs in as `demo@example.com` with the data of AC-OPS-02 and the demo banner; creating an idea, a mind, a comment, a like or a follow, changing the password, the email or the display name, or deleting the account returns the translated `DEMO_READ_ONLY` and stores nothing; the assistant accepts 5 messages per UTC day and the screener text field 5 parses (the 6th → `RATE_LIMITED`); the daily reset (`POST /test/demo/reset`) restores the watchlist, the 3 alerts and the unread notification and removes the demo's conversations and the alerts it created; a normal user is not restricted; with `DEMO_ACCOUNT=off` the button is absent and `POST /auth/demo` → 404. |

## 12. Checklist order (one commit or more per item; Conventional Commits; no AI attribution)
0. Doc edits of §10 + `git add reviews/phase-8-release.decision.md` → `docs: open phase 8 release`.
1. §8 CI (first, so every later push is fast) — prove on the branch.
2. §7 flakes and test hygiene.
3. §5 health/version + §6 news + §4e.
4. §4 a–d security.
5. §1 demo account (migration, backend, frontend, AC-OPS-03 test, AC-OPS-02 test passing).
6. §2 i18n sweep (AC-I18N-02 test).
7. §3 UX/mobile/a11y pass. **Design gate**: screenshots of the login page with the demo button, the demo banner (site + chart shell), a 390×844 page of each shell, and every visual fix, to `~/Projects/crypto-alert-pending/phase8-preview/`; REPORT.md (Vietnamese) and STOP for the owner's approval.
8. §9 README + screenshots; TRACEABILITY 176 ACs all passing; PROGRESS ticked.

## 13. Review — "Check specifically"
Demo restrictions cannot be bypassed by any route (list every write route and its check); `POST /auth/demo` uses the login rate limit and returns 404 when off; the reset touches only the demo user's rows; no password in the client bundle; CSP does not break charts, Google sign-in, media or news images; the CI split really runs all 176 tests once (sum of shards) and Railway waits for all jobs; no assertion weakened by the flake fixes.

## 13b. Owner actions
- Before the merge: `pg_dump` on the Railway Postgres Console (`backup-<date>-8.dump`), coordinator-guided (migration `phase8_demo`).
- After the merge and the deploy: Railway → `web` → Variables → `DEMO_ACCOUNT=on` (coordinator-guided), then the live smoke with the coordinator (every feature once, demo button, one refused community write).
