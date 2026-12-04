# Decision — community sample content on production (owner, 2026-12-05)

Owner: "I still need the sample posts; I have no time to write posts myself." Production has no community content (the 7e seed is local-only by design). This decision adds a separate, explicitly switched-on way to load sample content on production. It replaces the Phase 8 checklist wording "community samples on production only through a separate, explicitly confirmed command defined by the Phase 8 decision" (done now instead). Branch `community-samples` from main AFTER the hotfix `hotfix-idea-length` is merged; tag **`v0.7.5.2`**. Copy this file to `reviews/community-samples.decision.md` and commit it.

## 1. How it runs (no shell access to production is needed)
- New env var `COMMUNITY_SAMPLES` = `off` (default) | `load` | `remove`. Documented in `.env.example`, ARCHITECTURE §10.1, DATABASE.md seed section.
- At application start, after the app is listening (background, never blocks or fails startup; errors are logged with a code only):
  - `load`: if the sample users do not exist yet → insert everything of §2 in one transaction; if they already exist → do nothing (idempotent; log "community samples: already present").
  - `remove`: delete the sample users (CASCADE removes their ideas, images, minds, comments, likes, follows, votes, reports and the notifications that reference them through dedupe/payload are left as they are — notifications only exist for real users who interacted; acceptable).
  - `off`: nothing.
  - One log line with counts only: `{"communitySamples":"load","users":5,"ideas":8,"minds":14,"comments":20}`.
- Works on any database (this is the explicit switch); the local `db:seed` path and its local-only guard stay unchanged.
- The owner sets `COMMUNITY_SAMPLES=load` on Railway `web` → deploy → checks → sets it back to `off` (or deletes it). Coordinator guides.

## 2. Content (all invented; no real people, no real handles)
- 5 sample users with Vietnamese-looking invented names (not the 3 local demo names, to avoid confusion), usernames from the display name as usual, bios ending with " · Tài khoản minh hoạ của đồ án" (honest: these are demo accounts), `password_hash` NULL, no Google identity (nobody can log in as them), `email_verified_at` set, emails `<username>@samples.crypto-alert.invalid` (`.invalid` is a reserved TLD: no mail can ever be sent). Avatars = initials as usual.
- 8 ideas across BTC, ETH, SOL, BNB, XRP, DOGE (mix of 1h / 4h / 1d, Long / Short / Neutral), titles 20–90 chars, bodies 2–6 short paragraphs of plain technical analysis in Vietnamese (support/resistance, MA, RSI, MACD, volume; what would invalidate the view), **no price targets presented as advice, no "buy now", no guarantees**, each body ending with "Không phải lời khuyên đầu tư." 2 of the 8 ideas have an empty body (the new optional body).
- **Snapshots from REAL Binance data**: the builder captures them locally with the real market provider (`MARKET_DATA_PROVIDER=binance`, Playwright, the app's own chart, dark theme, the same capture code as "Đăng ý tưởng"), at the time of building, and stores them in `backend/prisma/community-samples/` (WebP, ≤ 200 KB each) together with each idea's real `chart_state` (symbol, interval, chartType, indicators, visible range at capture time). Never the mock-chart images (their prices are fake).
- 14 minds (1–3 sentences, casual market talk, various coins), 20 comments incl. 5 replies, likes (0–6 per item), follows between the sample users, community votes for today's UTC day on BTC/ETH/SOL. `created_at` spread over the 5 days before the load time (comments after their target), so feeds look natural; `content_hash` set and `mod_status = ALLOW`, `mod_input_hash = content_hash`, `reviewed_at` set (counted as reviewed: costs no AI request); counters consistent.
- Texts are reviewed by the builder against the community rules before committing (no spam, no personal data, no real persons).

## 3. Tests and docs
- Integration test: `load` twice → one set, counts as in §2, counters consistent, all items PUBLISHED and reviewed, no AI call; `remove` → all sample rows gone, real users' rows untouched (a real user's like on a sample idea is removed with it); `off` → nothing; startup never fails when the load throws (simulated).
- Unit test: every sample text passes the server validation rules and ends with the disclaimer for ideas with a body; images pass `image-info` checks.
- No Playwright change needed (CI keeps `off`). DATABASE.md, ARCHITECTURE §10.1, `.env.example`, PROGRESS (log line + Phase 8 checklist item reworded to "done in community-samples (v0.7.5.2)"), backend/CONTEXT.md.
- No SPEC change.

## 4. Owner actions after the merge (coordinator-guided)
Railway → `web` → Variables → add `COMMUNITY_SAMPLES` = `load` → deploy; coordinator checks `/ideas`, `/minds`, a profile; then set `COMMUNITY_SAMPLES` = `off`.
