# Decision — translate a news article on demand (owner, 2026-12-05, option C)

Owner: article pages show the full text in English; only the AI box is Vietnamese. Chosen: **C** — a "translate this article" button; the first click translates once with Gemini and stores the result; everyone after reads the stored translation. Plus **A**: a label that the full text is the original English. Branch `news-translate` from main, tag **`v0.7.5.3`**. Copy this file to `reviews/news-translate.decision.md` and commit it first.

## 1. Owner rule exception (second one, after the logged-in semantic search)
"Page views never call the LLM" stays. New exception: `POST /news/:id/translate`, an explicit click by a logged-in user, at most ONE provider translation per article and content hash ever (stored), with its own daily budget and a per-user rate limit. I, the owner, authorize adding exactly this exception to the CLAUDE.md AI rule sentence and to docs/AI.md.

## 2. Data
Migration `news_translate` (never edit older migrations): `news_articles` + `content_html_vi` TEXT NULL, `content_vi_hash` CHAR(64) NULL (SHA-256 of the `content_html` that was translated), `content_vi_model` VARCHAR(100) NULL, `content_vi_at` TIMESTAMPTZ(3) NULL. A stored translation is valid only while `content_vi_hash` = hash(current `content_html`). Retention unchanged (deleted with the article). `npm run news:resanitize` also re-sanitizes `content_html_vi`.

## 3. API
- `GET /news/:id` (unchanged route) gains `contentHtmlVi: string | null` (only when valid) and `translatable: boolean` (= contentStatus ok AND NEWS_FULLTEXT on AND provider enabled AND budget key limit > 0).
- `POST /news/:id/translate` (user; NOT verified-email-only) → 200 `{ contentHtmlVi }`.
  - Already valid → return it, no provider call, no budget, no rate-limit count.
  - Else: rate limit bucket `news-translate` 10 per hour per user → `RATE_LIMITED` + `Retry-After`; budget key `llm:news-translate` (`AI_BUDGET_NEWS_TRANSLATE`, default **60 requests**/UTC day; budget 0 = off) → `AI_BUDGET_EXHAUSTED` (new error code if not existing, translated "Hôm nay đã hết lượt dịch, vui lòng thử lại vào ngày mai"); provider error → `AI_UNAVAILABLE` (translated "Dịch vụ dịch đang bận, vui lòng thử lại sau").
  - **Single flight**: concurrent requests for the same article share one translation (in-process promise map keyed by article id + hash; plus `SELECT … FOR UPDATE` / advisory lock so a second instance would not translate twice). The loser waits and returns the stored result.
  - Errors: `NEWS_NOT_FOUND`; `NEWS_NOT_TRANSLATABLE` 409 (no full text, NEWS_FULLTEXT off, provider off or budget 0).
- Translation: split the sanitized `content_html` into top-level blocks and group them into chunks of ≤ 6000 characters (≤ 4 chunks; an article longer than that is translated for the first 4 chunks and the rest stays English with a note "Phần còn lại chưa được dịch"); one `generate` request per chunk (budget counts requests; all chunks are checked against the remaining budget BEFORE the first call — not enough → `AI_BUDGET_EXHAUSTED`, nothing spent). Prompt: translate only the human-readable text into natural Vietnamese; keep every tag, attribute, URL, number, ticker and proper name unchanged; never add or drop content; output JSON `{ "html": string }`. Validation: the sequence of tag names of the output equals the input's and every `href`/`src` is unchanged, else the chunk counts as failed (no retry in the same request → `AI_UNAVAILABLE`). The joined result is sanitized with the SAME sanitize-html config as the original before storing. Only article text is sent (no user data). Logs: task, result, counts — never the text.
- Mock provider: prefixes every text node with "[vi] " deterministically; recorded in `GET /test/ai/calls` under task `translate`.

## 4. Frontend (`/news/:id`, only when contentStatus is ok)
- vi UI, no valid translation: above the full text a muted line "Nguyên văn tiếng Anh từ <source>" + secondary button "Dịch bài này sang tiếng Việt" (guests: the button opens `/login` with return-to; `translatable=false` → no button, label only). While translating: button disabled with "Đang dịch…" (can take 10–60 s; keep the page usable). Error → toast with the translated message.
- vi UI, valid translation: the Vietnamese body by default, with a line "Bản dịch tự động bằng AI, có thể chưa chính xác" and a text toggle "Xem nguyên văn" / "Xem bản dịch" (state in the URL `?original=1`, no reload).
- en UI: unchanged (original text, no label, no button).
- The translated HTML is rendered by the same single component that already renders the sanitized body (the only `dangerouslySetInnerHTML` allowed).

## 5. Tests and docs
- I, the owner, authorize exactly this docs/SPEC.md edit: under F17 add **AC-NEWS-07** "On an article with full text (vi), the page shows 'Nguyên văn tiếng Anh từ <source>' and 'Dịch bài này sang tiếng Việt'; a guest is sent to /login; a logged-in user's click shows the Vietnamese text with the AI label and 'Xem nguyên văn' toggles back; reloading, and another user opening or clicking, add no provider call; with the `llm:news-translate` budget at 0 the button is absent; an output that changes the tags or a link is not stored." TRACEABILITY 167 → 168. Nothing else in SPEC.
- Playwright AC-NEWS-07 (mock provider, `GET /test/ai/calls`, `POST /test/ai/budget`, `fail-next`). Unit: chunking, tag-sequence validation, href/src check, sanitize after translation, budget pre-check, single flight (two parallel requests → one provider call). Integration: migration, stale hash → not returned, resanitize covers the vi column.
- API.md, DATABASE.md, AI.md (prompt verbatim, budget, exception), ARCHITECTURE §10.1 env, `.env.example`, CLAUDE.md (exception sentence only), PROGRESS log line, CONTEXT ids.

## 6. Design gate
Screenshots (vi, dark and light, 1440×900 and 390×844) of an article: untranslated with label + button, "Đang dịch…", translated with AI label and toggle → `~/Projects/crypto-alert-pending/news-translate-preview/`. STOP; merge only after the owner's approval.
