# Decision — Phase 7f review (VERDICT: FAIL, 1 Major + 8 Minor)

Date: 2026-12-06 · Decided by: project coordinator (on behalf of the owner) · Source: reviews/phase-7f-review.md (base for the recheck diff: 540284d)
Owner approvals already recorded (plan §21, design gate 2026-12-05 with its 5 changes, "Không lọc chính xác được: …") stay valid.

## Rulings
| # | Issue | Ruling |
|---|---|---|
| 1 | **Major** — decision §11 doc edits missing in ARCHITECTURE §11.1/§12 and DATA-SOURCES §3f | **Fix (doc)** exactly as the review proposes. ARCHITECTURE §12: **ADR-23** (2026-12-05) "Assistant = Gemini function calling over our own read-only tools + one draft tool; writes only by a user click; no streaming; conversations stored ≤ 50 per user" · why: explicit actions only, no account data, free-tier quota · consequences: 4 rounds / 8 tool runs / 120 s, budgets 120 + 40, details docs/AI.md §5d–§5e. ARCHITECTURE §11.1: rows for `/assistant` (left: conversation list, right: chat; < 768 px the list is a drawer) and the dock (440 px over the page, < 768 px full-screen sheet); "Trợ lý AI" button in the Site header row (and chart header); `/screener` row: replace "No AI bar yet" with the text-filter field (AC-ASST-05). DATA-SOURCES §3f: "Our budgets" + 120 (assistant rounds) + 40 (screener-nl) text requests; "What is sent" + the question, ≤ 10 latest messages, tool results (our market data and stored news), the screener description — and state that no account data is sent (after ruling 3 there is no exception); "Free-tier data use" mentions the assistant and the screener text field. |
| 2 | Screen card has no RSI column | **Fix**: add an RSI column after 24h % (`rsi14`, 1 decimal, "—" when null, mono, `data-testid="assistant-screen-rsi"` on the header cell), visible at every width; market cap stays hidden < 480 px. vi/en label "RSI". AC-ASST-05 test: **add** one assertion that the RSI header is visible and every row has an RSI cell (additions only). |
| 3 | `activeAlerts` + `limit` sent to Gemini in the `draft_alert` result | **Fix (privacy promise wins)**: remove `activeAlerts` and `limit` from the `response` sent to the model (keep `check()` for `ALERT_LIMIT_REACHED`; the confirm card keeps reading the count from our server). Remove the exception sentence from docs/AI.md §7 and §3-area alert-draft text that lists the two fields; API.md if it lists them in the tool result; decision §5 line "Success → { … }" is superseded by this ruling. If the system prompt or the mock refers to the remaining alert count, update them (mock/test text only, no assertion weakened). `/legal/privacy` p9 stays as is (it is now true). Unit test: the `draft_alert` response has no `activeAlerts`/`limit` key. |
| 4 | Invalid tool args stored and shown verbatim | **Fix**: for `INVALID_ARGS` and `UNKNOWN_TOOL` store `args: {}`; the chip then shows the generic tool label + ✕. Unit test for both codes. |
| 5 | `newsIds` taken before the 8,000-char cap | **Fix**: compute the turn's valid citation ids from `response.articles` **after** `capResult`. Unit test: 5 long articles → capped list → a citation to a dropped article is removed by `postProcess`. |
| 6 | DATABASE.md enum name | **Fix (doc)**: `"AssistantRole"` (migration unchanged). |
| 7 | AC-ASST-01 "zero AI calls" only checks `assistant` | **Fix (test stronger)**: compare the whole `counts` object of `GET /test/ai/calls` before/after the page-view steps (`expect(after).toEqual(before)`), keep the existing `assistant` checks. |
| 8 | `useLoginFirst` side effects; assistant button and screener field still treat `loading` as guest | **Fix**: `useLoginFirst` keeps **one** pending action (a later click replaces it) and unsubscribes in a `useEffect` cleanup (no action runs after unmount). `AssistantButton` uses `useLoginFirst` (signed-in user right after reload → dock opens, never `/login`). `ScreenerNlField`: while the session is `loading` render the signed-in field disabled (no "Đăng nhập để dùng"), enabled once restored. Vitest: 2 clicks while loading → 1 action; unmount while loading → 0 actions; AssistantButton while loading → opens the dock after restore. |
| 9 | "Grounded numbers" definition wider than decision §10 | **Fix (doc only, no new eval run)**: AI.md §8 states the exact rule used: a number counts as grounded if it matches a tool result, the user's message, or a part of the current date/time (UTC and UTC+7), signs ignored. Same wording in the eval report header if it differs. |
| — | Declared deviation `/me/alerts` vs `/alerts` | **Ruling**: the app route is `/alerts`; `/me/alerts` was a typo. **SPEC edit allowed** (see below): in AC-ASST-04 replace `/me/alerts` with `/alerts` — nothing else. Replace the same token in reviews/phase-7f-assistant.decision.md (§5, §12 AC row, §15). |
| — | Guest header hides "Trợ lý AI" when too narrow (390 px), drawer keeps the item | **Accepted** (no SPEC change); note it in frontend/CONTEXT.md if not already there. |
| — | Every other declared deviation | **Accepted** as the review assessed. |

## Fix instructions (builder, one session)
SETTINGS: `/clear`, Sonnet 5.5 + High, Plan mode OFF, auto mode. Prompt: "Read reviews/phase-7f-review.decision.md and apply the Fix instructions block exactly."
I, the owner, authorize exactly one docs/SPEC.md edit: in AC-ASST-04 replace `/me/alerts` with `/alerts` (Edit tool, nothing else in SPEC). No CLAUDE.md edit. No new dependency.
Before any real run, check whether a dev server is already running on ports 3000/5173. Never call Gemini (mock only); never read or print .env values.
On branch phase-7f-assistant (untracked: reviews/phase-7f-review.md and this file; never stage AGENTS.md or .env):
1. Rulings 3, 4, 5 → `fix(assistant): no alert count sent to the model, generic args on invalid calls, citations after the cap` (+ unit tests, AI.md §7 / API.md text).
2. Ruling 2 → `feat(assistant): RSI column in the screen card` (+ AC-ASST-05 addition, vi/en).
3. Ruling 8 → `fix(frontend): login-first keeps one pending action and covers the assistant button and screener field` (+ Vitest).
4. Ruling 7 → `test(e2e): AC-ASST-01 checks every AI counter`.
5. Rulings 1, 6, 9 + the `/me/alerts` ruling (SPEC AC-ASST-04 + 7f decision) + frontend/CONTEXT note → `docs: phase 7f review doc fixes`.
6. `git add reviews/phase-7f-review.md reviews/phase-7f-review.decision.md` → `docs: add phase 7f review and decision`.
7. `npm run check` in the foreground (plain command, no redirection) + `e2e/tests/assistant/` locally; stop every server (3000/5173/5555/3100 free). Push; wait for ONE clean CI run on the latest commit (no re-run; a flaky test is fixed at the root). Save 2 screenshots of the screen card (1440×900 dock and 390×844 sheet, mock data) to ~/Projects/crypto-alert-pending/assistant-preview/08-rsi-1440.png and 08-rsi-390.png. One dated PROGRESS log line listing 1–6, every changed assertion as "old → new" (expected: additions only), CI run id.
8. Write ~/Projects/crypto-alert-pending/REPORT.md (Vietnamese: what changed per ruling, commits, CI run id + status, screenshots) and STOP. Do NOT merge. Tell me in Vietnamese to tell the coordinator "xong".
If the same bug survives 2 fix attempts, stop and tell me in Vietnamese to use the STUCK BUG PROMPT. Do not weaken any existing assertion.

## Recheck (NEW chat in the Review project, Opus 5.5 + High, ask before edits)
```text
Recheck Phase 7f of crypto-alert on branch phase-7f-assistant (folder ~/Projects/crypto-alert). Read-only; the only file you may create is reviews/phase-7f-recheck.md.
1. Read reviews/phase-7f-review.md and reviews/phase-7f-review.decision.md.
2. For each of the 9 issues and the two "—" rulings verify the ruling in git diff 540284d..HEAD: exactly as ruled, nothing weakened, SPEC changed only by `/me/alerts` → `/alerts` in AC-ASST-04, CLAUDE.md unchanged, no unrelated changes. Ruling 1: ADR-23, the §11.1 rows and DATA-SOURCES §3f match AI.md §3/§7 and .env.example. Ruling 3: no account-derived value anywhere in what is sent to the model (draft_alert response, prompt, context); AI.md no longer claims an exception. Ruling 5: citation ids come from the capped result. Ruling 8: one pending action, cleanup on unmount, AssistantButton and ScreenerNlField never send a signed-in user to /login during session restore; Vitest covers it. Ruling 7: the whole counts object is compared.
3. Look at ~/Projects/crypto-alert-pending/assistant-preview/08-rsi-1440.png and 08-rsi-390.png (RSI column present, no horizontal scroll at 390).
4. CI: latest run green and for the latest commit. Run what npm run check you can; rely on CI for the rest.
5. Commit messages: Conventional Commits, no AI attribution; secrets:check --all clean; no package.json / lockfile change.
Write reviews/phase-7f-recheck.md: VERDICT: PASS or FAIL; one line per issue (fixed / accepted / not fixed + reason); new problems only if Blocker/Major; 2–3 lines of summary in simple Vietnamese.
```

## Merge (builder, after the recheck says PASS and the owner made the pg_dump backup)
SETTINGS: `/clear`, Sonnet 5.5 + Medium, Plan mode OFF, auto mode. Prompt: "Read reviews/phase-7f-review.decision.md and run its Merge block."
0. `git add reviews/phase-7f-recheck.md` → `docs: add phase 7f recheck`, push, wait for CI green.
1–7. Run docs/PROMPTS.md section e with N=7f, branch phase-7f-assistant, merge message `chore: merge phase 7f ai assistant`, tag **v0.7.6** ("Phase 7f complete"). Step 4: if CI on main is red, stop and show me the failing test — do not revert. Step 6 (autodeploy, never `railway up`): poll up to 15 min until GET https://web-production-49fda79f.up.railway.app/api/v1/health returns `llm.dailyBudget` **1220** (new budgets live); then report `/health` verbatim (status ok, db up, binance connected, `sources`), GET /assistant returns the SPA (200, HTML), GET /api/v1/assistant/status without a session → 401, POST /api/v1/test/reset → 404. If the new build does not appear in 15 min, stop and tell the owner in Vietnamese to open Railway → web → Deployments and send a screenshot. Step 7: merge log line under the Phase 7f log (smoke results included), Phase 7f state "done".
8. Write ~/Projects/crypto-alert-pending/REPORT.md (Vietnamese, merge hash, tag, CI, smoke) and stop.
Do not change docs/SPEC.md beyond the AC-ASST-04 token. Do not weaken any existing assertion.
The logged-in smoke (ask the BTC price, BTC news with citations, draft an alert far from the price → "Tạo" → delete it on `/alerts`, `/screener` text filter once) is done by the owner with the coordinator afterwards.
