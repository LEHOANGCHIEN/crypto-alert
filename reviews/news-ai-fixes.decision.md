# Decision — news AI fixes (owner, 2026-12-05)

Owner saw article 235 with its full text translated but the page title still English and no AI summary box. Facts (production, 2026-12-05): `titleVi`, `summaryVi`, key points and sentiment are NULL for 8 of the 50 newest articles; the Railway query shows ids 235, 220, 218, 217, 213 … with `ai_status = FAILED`, `ai_attempts = 3`, `content_status = OK` (all have full text). `aiFailure()` never counts 5xx/429/timeout as an attempt, so these attempts came from answers that failed validation (or were cut off). Branch `news-ai-fixes` from main, tag **`v0.7.5.4`**. Copy this file to `reviews/news-ai-fixes.decision.md` and commit it first.

## 1. Diagnose first (report the result before changing the enrichment)
- Production is public over HTTPS from the owner's machine: `GET https://web-production-49fda79f.up.railway.app/api/v1/news/<id>` returns `title`, `sourceSummary` and `contentHtml` for ids 235, 220, 218, 217, 213.
- With the local backend and the REAL provider (`LLM_PROVIDER=gemini` from .env, never print the key), run the existing enrichment request builder + validation on those 5 inputs: once as one batch of 5, then each alone. At most 6 generate requests in total. Record per article: provider result code, `finishReason` and token counts if returned, output length, and the exact zod/validation issue (path + rule). Never log article text or prompts in the repo; put only codes/lengths/issue paths in the PROGRESS line.
- Fix the cause you find (expected candidates: output cut off by `maxOutputTokens` when 5 long cards are batched; Vietnamese summary longer/shorter than the validator's limits; key-point count rules). Allowed fixes: a smaller batch for articles with full text (e.g. ≤ 2 per request; state the token estimate), clamping lengths at a word boundary before validation instead of rejecting when the content is otherwise valid, a clearer prompt limit. Not allowed: weakening safety checks (HTML/angle brackets, coin whitelist, enum values).

## 2. Attempts and recovery
- New column `ai_last_error` VARCHAR(60) NULL on `news_articles` (code + validation path, e.g. `INVALID_RESPONSE:summaryVi.max`), set on every failed attempt, cleared on success. `/health` unchanged.
- A cut-off answer (`finishReason` = MAX_TOKENS or unparsable JSON from a batch) counts as an outage of the BATCH: the run ends, no article loses an attempt, and the next run sends those articles in smaller batches (halve, down to 1).
- One-time recovery in the migration: `UPDATE news_articles SET ai_status='PENDING', ai_attempts=0, ai_last_error=NULL WHERE ai_status='FAILED' AND published_at > now() - interval '14 days'`. State in the PROGRESS line how many rows it touched locally; production count is checked by the coordinator after deploy. Budget stays `llm:news-enrich` 200/day.

## 3. The translate button also translates the title
- `POST /news/:id/translate`: when the article has no `title_vi`, the FIRST chunk request carries the title too: input `{ "title": string, "html": string }`, output `{ "title": string, "html": string }` (same request, no extra provider call). The title must be plain text 1–200 chars (angle brackets stripped). Store it in `title_vi` only if `title_vi` is still NULL (conditional update); a later enrichment may overwrite it with its own `titleVi` as today.
- Response gains `titleVi`; the page updates the headline without reload. Articles already translated (like 235) get their title on the next enrichment run (they are PENDING again by §2) — no extra translate call.
- Mock: `title` → "[vi] " + title.

## 4. Remove the repeated site header at the top of the article body
- Some extracted bodies start with the publisher's header: a link or text equal to the source name ("Bitcoin Magazine"), `<br>`, the cover image, `<br>`, then the article title again as a link. Extend the existing "strip the leading title or source name" step of the sanitizer: drop leading nodes (inside the first block) whose text, normalized (case, punctuation, whitespace), equals the source name or the article title, and the `<br>` around them; KEEP the cover image. Same rule for the stored Vietnamese HTML when it mirrors the original (match against title_vi too).
- Already stored rows: a one-time background maintenance task at startup re-runs the sanitizer on `content_html` and `content_html_vi` (moving `content_vi_hash` as resanitize does today), guarded by a marker row (e.g. key `maintenance:resanitize-2026-12-05` in `source_call_counters` or a small `app_markers` table) so it runs once per database; never blocks or fails startup; logs counts only. No AI call.
- Unit tests with the article-235 header shape (link + br + img + br + title link), a body without that header (unchanged), and a title that legitimately appears later in the text (kept).

## 5. Tests and docs
- No SPEC change except: I, the owner, authorize appending to AC-NEWS-07 "; when the article has no Vietnamese title, the translation also sets it (same provider call)". Nothing else in SPEC.
- Playwright: extend AC-NEWS-07 for the title; AC-NEWS-06 gets the header-stripping fixture (old → new assertions listed). Unit/integration tests for §2 (batch halving on MAX_TOKENS, no attempt lost, `ai_last_error`, recovery SQL) and §3/§4.
- API.md (translate response `titleVi`), DATABASE.md (column, migration, marker), AI.md (batch size, cut-off rule, title in translate prompt verbatim), PROGRESS (diagnosis result line + log line).

## 6. Stop before the merge
After CI is green on the branch: write a short Vietnamese report to `~/Projects/crypto-alert-pending/REPORT.md` (diagnosis result per article, chosen fix, provider calls used, tests, CI) plus a screenshot of the top of a fixture article before/after the header strip into `~/Projects/crypto-alert-pending/news-ai-fixes-preview/`, then STOP. Merge (`chore: merge news ai fixes`, tag v0.7.5.4) only after the owner's "duyệt".
