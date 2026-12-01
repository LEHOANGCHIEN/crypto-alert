# Decision — Phase 7c review (VERDICT: FAIL, 1 Major + 8 Minor)

Date: 2026-12-01 · Decided by: project coordinator (on behalf of the owner) · Source: reviews/phase-7c-review.md (base for the recheck diff: 33eee13)

## Rulings
| # | Issue | Ruling |
|---|---|---|
| 1 | **Major** — funding history assumes 3 fundings/day (`limit = days × 3 + 3`); 4h/1h perps get missing days and wrong daily averages, and daily runs overwrite a full day with a partial one | **Fix**: call `/fapi/v1/fundingRate` with `startTime` = 00:00 UTC of (today − days + 1) and `limit = 1000`, group by UTC day; write only days fully covered by the response window (the oldest day is never written from a window that starts after its first funding). Unit tests: 8h (3/day), 4h (6/day) and 1h (24/day) series give correct daily averages; a daily run never overwrites a full day with a partial one. Mock: give ETHUSDT a 4h funding cadence in `derivatives-history.json` and make the AC-SYM-05 test check its daily average against values the test computes from the fixture (same strictness as now for BTCUSDT). |
| 2 | API.md says seasonals use only the candle cache; the older 1d page bypasses it | **Fix (doc)**: API.md §3.13 → "…through the candle cache, except the one older 1d page of seasonals (`endTime`, cached 1 h in memory)". |
| 3 | SPEC AC-SCR-04 still says `limit=365` | **Fix (SPEC edit allowed)**: in AC-SCR-04 replace `limit=365` by `limit=1000`, nothing else. |
| 4 | DATABASE.md Prisma block lacks the 4 relation fields | **Fix (doc)**: copy them into DATABASE.md §3 exactly as in schema.prisma. |
| 5 | (a) AC-COIN-04 52-week high/low compared only with the API; (b) AC-COIN-01 guest "Create alert" return-to not verified | **Fix (tests stronger)**: (a) also compute max high / min low of `/market/klines?interval=1d&limit=365` in the test and compare with the page and the API; (b) after `/login`, log in as the demo user and assert the URL returns to `/symbols/BTCUSDT` (and the new-alert dialog opens with BTCUSDT if the app reopens it; otherwise the page only). |
| 6 | `coin-profiles` daily cap counts only successful writes; failures retry hourly | **Fix**: count every attempt (success or failure) in `source_call_counters` under its own key (e.g. `coingecko:coin-profiles`), cap 25/UTC day; after a non-404 error stop the job for the rest of the UTC day; a failing coin moves to the back of the queue (e.g. record `lastAttemptAt`). Unit test: 3 failures → 3 counted, no further call that hour/day beyond the cap. |
| 7 | Frontend items 4–8 and all Playwright in single commits | **Accepted** (rule 7; no history rewrite). |
| 8 | (a) AC-SITE-02 "until 7c" now meaningless; (b) CONTEXT.md technicals query key lacks `interval` | **Fix**: (a) SPEC edit allowed — delete the words "until 7c" in AC-SITE-02, nothing else; (b) CONTEXT.md key `['symbol-page', symbol, 'technicals', interval]`. |
| 9 | §7.3 verification compared a response with itself | **Fix in the Merge block** (needs the live 7c build): read the live `GET /api/v1/catalog/global` and the keyless `https://api.coingecko.com/api/v3/global` within the same minute; report both `marketCapChange24hPct` / `market_cap_change_percentage_24h_usd` and both total market caps; if they differ by more than the refresh lag explains (> 0.5 percentage point when the app's `updatedAt` is < 30 min old), stop and tell the owner — do not change code in the merge session. Record the numbers in DATA-SOURCES.md §1.3b in the merge log commit. |

## Fix instructions (builder, one session)
SETTINGS: Sonnet 5.5 + Medium, Plan mode ON (show a short plan, then auto mode). Prompt: "Read reviews/phase-7c-review.decision.md and apply the Fix instructions block exactly."
On branch phase-7c-symbol (untracked: reviews/phase-7c-review.md and this file; never stage AGENTS.md or .env):
1. Issue 1 → `fix(backend): funding history by start time for 4h and 1h perps` (code + unit tests + mock fixture + AC-SYM-05 test).
2. Issue 6 → `fix(backend): count every coin profile attempt in the daily cap`.
3. Issue 5 → `test(e2e): independent 52-week check and alert return-to in coin tests`.
4. Issues 2, 3, 4, 8 → `docs: phase 7c review doc fixes` (SPEC: only the two edits of rulings 3 and 8a).
5. `git add reviews/phase-7c-review.md reviews/phase-7c-review.decision.md` → `docs: add phase 7c review and decision`.
6. `npm run check` + local smoke run; stop every server (3000/5173/5555/3100 free). Push; wait for CI green on the latest commit. One dated PROGRESS log line listing 1–5 and every changed assertion as "old → new". Do NOT merge. End with a 3-line Vietnamese summary.
If the same bug survives 2 fix attempts, stop and tell me in Vietnamese.

## Recheck (NEW chat in the Review project, Opus 5.5 + High, ask before edits)
```text
Recheck Phase 7c of crypto-alert on branch phase-7c-symbol (folder ~/Projects/crypto-alert). Read-only; the only file you may create is reviews/phase-7c-recheck.md.
1. Read reviews/phase-7c-review.md and reviews/phase-7c-review.decision.md.
2. For each of the 9 issues verify the ruling in git diff 33eee13..HEAD: exactly as ruled, nothing weakened, SPEC changed only in AC-SCR-04 (limit=365 → limit=1000) and AC-SITE-02 (words "until 7c" deleted), no unrelated changes. Issue 1: requests use startTime + limit 1000, only fully covered days are written, unit tests cover 3/6/24 fundings per day, the mock has a 4h perp checked by AC-SYM-05. Issue 6: failed attempts are counted and capped at 25/UTC day. Issue 5: both tests are stronger than before. Issue 9 is done at merge time — skip it.
3. CI: latest run green and for the latest commit. Run what npm run check you can; rely on CI for the rest.
4. Commit messages: Conventional Commits, no AI attribution; no secrets (git log -p 33eee13..HEAD | grep -n "CG-" empty).
Write reviews/phase-7c-recheck.md: VERDICT: PASS or FAIL; one line per issue (fixed / accepted / not fixed + reason); new problems only if Blocker/Major; 2–3 lines of summary in simple Vietnamese.
```

## Merge (builder, after the recheck says PASS)
SETTINGS: Sonnet 5.5 + Medium, Plan mode OFF, auto mode. Prompt: "Read reviews/phase-7c-review.decision.md and run its Merge block."
0. `git add reviews/phase-7c-recheck.md` → `docs: add phase 7c recheck`, push, wait for CI green.
1–7. Run docs/PROMPTS.md section e with N=7c, branch phase-7c-symbol, merge message `chore: merge phase 7c symbol page`, tag **v0.7.3** ("Phase 7c complete"). Step 4: if CI on main is red, stop and show me the failing test — do not revert. Step 6 (autodeploy, never run `railway up`): poll up to 15 min until GET https://web-production-49fda79f.up.railway.app/ returns HTML whose main JS asset contains the string `liquidity`; then GET /api/v1/health (ok, binance, connected true; report `sources` verbatim), GET /symbols/BTCUSDT returns the SPA (200, HTML), GET /coin/BTCUSDT also 200 (client-side redirect), POST /api/v1/test/reset → 404; then do ruling 9 (keyless CoinGecko comparison, report both numbers). If the new build does not appear in 15 min, stop and tell the owner in Vietnamese to open Railway → web → Deployments and send a screenshot. Step 7: merge log line under the Phase 7c log (with the ruling-9 numbers, also written into DATA-SOURCES.md §1.3b in the same commit), Phase 7c state "done".
Never read, print or copy COINGECKO_API_KEY. Do not change docs/SPEC.md beyond the two edits above. Do not weaken any existing assertion.
