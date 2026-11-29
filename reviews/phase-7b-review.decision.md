# Decision — Phase 7b review (VERDICT: PASS, 8 Minor) + owner request (LinkedIn icon)

Date: 2026-11-29 · Decided by: project coordinator (on behalf of the owner) · Source: reviews/phase-7b-review.md

## Rulings
| # | Issue | Ruling |
|---|---|---|
| 1 | `registry.success()` clears the boot block → `/health` shows `ok` with a missing key (or after a restart on a budget-exhausted day) | **Fix now**: `success()` must never clear a boot-time block (`unconfigured`; `budget_exhausted` until the next UTC day). Unit tests: (a) cache present + no key → status stays `unconfigured` after `onModuleInit`; (b) budget exhausted, restart same UTC day → `budget_exhausted`. |
| 2 | Trending ids and stablecoin 24h change kept in memory (decision §2.4 says persist) | **Accepted** as a documented exception to phase-7b-market-data.decision.md §2.4: costs ≤ 2 CoinGecko calls per boot, failure degrades only the Trending tab, stablecoin change has the snapshot fallback. Add one line to DATA-SOURCES.md §1.2b: "Accepted exception (reviews/phase-7b-review.decision.md #2)". No code change. |
| 3 | CoinGecko category ids not verified | **Fix now**: call the **keyless** public endpoint once — `curl -s "https://api.coingecko.com/api/v3/coins/categories/list"` (no key header; do not read or use COINGECKO_API_KEY) — check every id of `COINGECKO_CATEGORY_IDS` exists, correct any wrong id, record "verified 2026-11-29 against /coins/categories/list" + the final id table in DATA-SOURCES.md. If the request is refused or rate-limited twice, stop and tell the owner in Vietnamese (do not guess ids). |
| 4 | Liquidation `flush` can double-count after a partial write failure | **Fix now**: write the whole batch in one `prisma.$transaction`; on failure re-queue the batch unchanged (nothing was committed). Unit/integration test: a failing write followed by a successful flush gives the same totals as one successful flush. |
| 5 | Arbitrary Tailwind value `lg:grid-cols-[minmax(0,1fr)_21rem]` (3 places) | **Fix now**: token `--spacing-side-column: 21rem` + one shared grid utility used by home and `/markets/crypto`; document in ARCHITECTURE §11.3. No visual change. |
| 6 | TRACEABILITY AC-UI-09 note in a 7th cell | **Fix now**: merge into the Notes column. |
| 7 | `@types/d3-hierarchy` not declared in the log | **Accepted** (types of an allowed dependency). Mention it in the fix log line. |
| 8 | DATABASE.md says `coin_catalog.categories NOT NULL`, migration allows NULL | **Fix now** (doc only): "NULL allowed (Prisma list default); the app always writes an array". Do not edit the migration. |
| O1 | **Owner request**: the LinkedIn icon in the footer and on `/contact` is a generic chain-link icon (simple-icons removed LinkedIn in v14, so 7a used a fallback) | **Fix now**: add the MIT-licensed **`bootstrap-icons`** package as a frontend dependency (the only new dependency allowed) and use its `linkedin` icon for the `linkedin` entry, rendered like the other brand icons (filled, `currentColor`, same 20 px box; keep its own viewBox). Remove the generic-link fallback branch only if no entry uses it anymore (keep the "never hand-draw a brand logo" comment). Give every social `<svg>` a `data-icon="<id>"` attribute, and extend the AC-UI-03 social check (site/footer.spec.ts) and the `/contact` check: each of the 7 links contains an svg with `data-icon` equal to its id (stronger test; no assertion removed). Update the comment in SocialLinks.tsx and README licence note list for Phase 8 in PROGRESS (simple-icons CC0 + bootstrap-icons MIT). No SPEC change. |
| D | Other declared deviations (calendar-independent mock 1d candles with ADAUSDT/SOLUSDT tails; job status of liquidations-cleanup / screener-indicators) | Accepted as assessed in the review. |

## Fix-and-merge block (builder, one session)
SETTINGS: Sonnet 5.5 + Medium, Plan mode OFF, auto mode. Prompt: "Read reviews/phase-7b-review.decision.md and run its Fix-and-merge block."

0. On branch phase-7b-market-data (working tree must be clean except reviews/phase-7b-review.md and this file):
   0.1 Issue 1 → `fix(backend): keep boot-time source blocks in status registry`.
   0.2 Issue 4 → `fix(backend): write liquidation buckets in one transaction`.
   0.3 Issue 3 → `fix(backend): verify coingecko category ids` (code + DATA-SOURCES.md in the same commit).
   0.4 Issue 5 → `refactor(frontend): side column width token`.
   0.5 Owner request O1 → `feat(frontend): linkedin brand icon from bootstrap-icons` (code + test + TRACEABILITY note for AC-UI-03 in the same commit).
   0.6 Issues 2, 6, 8 (docs) → `docs: phase 7b review doc fixes`.
   0.7 docs/PROGRESS.md Phase 7b: one log line listing 0.1–0.6, this decision, the accepted items (#2, #7), and every changed assertion as "old → new".
   0.8 `git add reviews/phase-7b-review.md reviews/phase-7b-review.decision.md` → `docs: add phase 7b review and decision`. Never stage AGENTS.md or .env.
   0.9 `npm run check` passes + local smoke run; stop every server you started (3000/5173/5555/3100 free). Push; wait for CI green on the latest commit. If anything fails, stop and explain in Vietnamese — do not merge. A flaky test is fixed by waiting for the right state, never by sleeps/retries/longer timeouts.
1. **Before merging, ask the owner in Vietnamese: "Bạn đã thêm biến COINGECKO_API_KEY vào Railway → service web → Variables chưa?" and wait for "rồi".** Do not read, print or set the key yourself.
2–7. Run docs/PROMPTS.md section e (MERGE PROMPT) with N=7b, branch phase-7b-market-data, merge message `chore: merge phase 7b market data`, tag **v0.7.2** ("Phase 7b complete"). Step 4: if CI on main is red, stop and show me the failing test — do not revert. Step 6 (autodeploy, never run `railway up`): poll up to 15 min until GET https://web-production-49fda79f.up.railway.app/ returns HTML whose main JS asset contains the string `/markets/crypto`; then GET /api/v1/health: status ok, provider binance, connected true, and report `sources.catalog`, `sources.derivatives`, `sources.sentiment` (status + lastErrorCode) **verbatim** to the owner (a derivatives `HTTP_451`/`HTTP_403` is a known risk — report it, do not try to work around it); POST /api/v1/test/reset → 404. If the new build does not appear in 15 min, stop and tell the owner in Vietnamese to open Railway → web → Deployments and send a screenshot. Step 7: merge log line under the Phase 7b log (include the `sources` statuses), Phase 7b state "done".

Do not change docs/SPEC.md. Do not weaken any existing assertion.
