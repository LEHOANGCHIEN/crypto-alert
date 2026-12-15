# Decision — Vietnamese AI text without diacritics (owner, 2026-12-16)

Found during the 7f production smoke: article 430 shows `titleVi`, `summaryVi` and the key points in Vietnamese **without diacritics** ("Nha phat trien Bitcoin co ke hoach du phong…"). Coordinator scan of `GET /api/v1/news` on production (2026-12-15 18:20 UTC): **77 of 833** articles have `titleVi` or `summaryVi` with no Vietnamese diacritic at all, spread from 2026-12-02 to 2026-12-15 and over all five sources (e.g. ids 802, 777, 692, 581, 430, 5). Some are mixed (692: "Mot tho đào Bitcoin gom duoc 1,1 triêu USD"). The model sometimes answers in ASCII-only Vietnamese and our validation accepts it. Not caused by 7f. Branch `vi-diacritics` from main, tag **`v0.7.6.1`**. Copy this file to `reviews/vi-diacritics.decision.md` and commit it first.

## 1. Detector (`backend/src/common/vi-text.ts`, pure function + unit tests)
- `lacksVietnameseDiacritics(text)`: normalize to NFC first (a decomposed "ế" must count as accented); words = runs of ≥ 2 Latin letters; if fewer than 5 words → `false` (too short to judge); else `true` when words containing at least one Vietnamese diacritic letter (àáạảã âầấậẩẫ ăằắặẳẵ èéẹẻẽ êềếệểễ ìíịỉĩ òóọỏõ ôồốộổỗ ơờớợởỡ ùúụủũ ưừứựửữ ỳýỵỷỹ đ, any case) are < 20 % of the words.
- Unit cases (at least): the 430 title (true); 692 title (true, 2 of 12); "ANT, NVDA, BTC, ETH, NEAR: Các hợp đồng tương lai vĩnh viễn được giao dịch nhiều nhất trên Decrypt" (false, many tickers); the same text in NFD (false); "Bitcoin ETF" (false, short); an English sentence of 8 words (true — Vietnamese fields must not be English either).

## 2. Enrichment (`news-enrich`)
- Prompt (`news-enrich.prompt.ts`, AI.md verbatim): add one rule — "Write every Vietnamese field with full Vietnamese diacritics (tiếng Việt có dấu); never write Vietnamese without accents."
- Validation: after the existing checks, if `titleVi`, `summaryVi` or the joined `keyPointsVi` lacks diacritics → that article's card is invalid, code `INVALID_RESPONSE:vi_no_diacritics`: nothing saved for it, one attempt counted (existing `countFailure`, `ai_last_error` set), other cards of the same batch are saved as today. Store Vietnamese fields NFC-normalized.
- Mock LLM: an input title containing `[[no-diacritics]]` returns ASCII-only Vietnamese for that article (unit/integration test: not saved, attempt counted, `ai_last_error` = the code; after 3 such answers → FAILED as today).

## 3. Translate button (`POST /news/:id/translate`)
- Same check on the translated title (when present) and on the text content of the translated HTML (tags stripped) of each part. If any part lacks diacritics → nothing stored, the request fails with the existing invalid-output error (`AI_UNAVAILABLE`), the 10/h user limit and the budget behave as today for an invalid answer. Prompt `news-translate.prompt.ts` gets the same diacritics sentence. Test with the mock rule.

## 4. Repair the stored rows (one-time, no AI call at startup)
- Startup maintenance task like `resanitize` (marker row `maintenance:vi-diacritics-2026-12-16` in `app_markers`, never blocks or fails startup, logs counts only): for articles with `ai_status = 'DONE'` whose `title_vi`, `summary_vi` or key points lack diacritics (same detector, in TypeScript, batched reads) → `ai_status = 'PENDING'`, `ai_attempts = 0`, `ai_last_error = 'INVALID_RESPONSE:vi_no_diacritics'`. The current fields stay visible until the new answer replaces them (the existing save overwrites). Articles whose `content_html_vi` lacks diacritics → set `content_html_vi` and its hash to NULL (the reader can press "Dịch" again). Log: rows re-queued, translations cleared.
- Cost: about 77 articles → ~16–40 enrich requests spread over normal runs (`ENRICH_PER_RUN` 20) inside the existing `llm:news-enrich` 200/day; no budget change, no extra embedding beyond what a changed summary already triggers. Integration test: 3 seeded DONE rows (accented, ASCII-only, mixed) → only the 2 bad ones re-queued; second start → no change (marker).

## 5. Assistant wording (small, same branch)
- `assistant.prompt.ts` (AI.md §5d verbatim): name the confirm button only by its label in the answer's language ("Tạo" in Vietnamese, "Create" in English), never both. Observed on production: 'Hãy bấm nút "Tạo" hoặc "Create"'. No eval re-run with Gemini; the mock eval must stay 100 %.

## 6. Rules, docs, stop
- No SPEC/CLAUDE.md change, no new dependency, no migration (only the marker row and data updates at runtime). Never call Gemini (mock only; no real eval run). Do not weaken any assertion; list every changed one as "old → new".
- Docs: AI.md (rule, validation code, repair task), DATABASE.md (marker key), PROGRESS log line (model + effort, rows re-queued locally = 0 expected, CI run id).
- After CI is green on the branch for the last commit (one clean run): write a short Vietnamese report to `~/Projects/crypto-alert-pending/REPORT.md` and STOP. Merge (`chore: merge vi diacritics fix`, `--no-ff`, tag `v0.7.6.1`) only after the owner's "duyệt"; then poll production `/api/v1/health` until `status: ok` with a new deploy (wait for the CI on main first; never `railway up`), report `sources.news` and `llm` verbatim, and stop. The coordinator checks the repaired articles on production afterwards.
