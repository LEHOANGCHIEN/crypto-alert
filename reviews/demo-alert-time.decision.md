# Decision — demo alert triggered before it was created (owner, 2026-12-18)

Found by the Figma review (frame "15 · Cảnh báo", production capture 2026-12-17): on `/alerts` of the demo account the SOL/USDT alert shows **"Tạo lúc 17/12/2026 16:31"** but **"Kích hoạt lúc 17/12/2026 15:31"** — triggered one hour before it was created. Production shows the same.

Cause: both places that build the demo data create the triggered alert with `triggeredAt = now − 1 h` but leave `createdAt` to its default `now()`:
- `backend/src/modules/demo/demo.service.ts` (production daily reset, lines ~129–131);
- `backend/src/seed/seed-demo.ts` (local seed and `POST /test/reset`, lines ~37–47).
No test checks the order of the two times, so all 176 ACs passed. Only the demo account's sample data is affected; alerts of real users are not.

Small patch for the owner: branch `demo-alert-time` from an up-to-date `main` (`b72f07c`), tag **`v1.0.1`**, no Review. Copy this file to `reviews/demo-alert-time.decision.md` and commit it first (`docs: add demo alert time decision`).

## 1. Fix (both files)
- The triggered SOL alert gets an explicit `createdAt` one hour **before** `triggeredAt`: `createdAt = now − 2 h`, `triggeredAt = now − 1 h` (same constant style as the file: `HOUR` in `demo.service.ts`, `60 * 60 * 1000` in `seed-demo.ts`). The notification keeps `createdAt: triggeredAt`.
- The two active alerts keep `createdAt = now` (after the triggered one, which is the real order of events). Nothing else changes: same symbols, prices, counts, statuses, unread notification.

## 2. Tests (add only; do not weaken any assertion)
- `backend/test/integration/demo.int-spec.ts`, test "the reset restores the demo data …": after `demo/reset`, for every alert of the demo user with a `triggeredAt`, assert `createdAt < triggeredAt`, and assert the notification's `createdAt` equals that alert's `triggeredAt`.
- The same two assertions for the seeded demo user (local seed path, `seedDemo`), in the existing integration spec that already seeds it (`seed-community.int-spec.ts`) or in `demo.int-spec.ts` — your choice, one place.
- Title the new assertions/tests so they are found with `AC-OPS-02` (the AC that defines the demo data). TRACEABILITY: no new AC; add the test names to the AC-OPS-02 row only if the file lists test names per AC.

## 3. Version, docs
- Root `package.json` `version` `1.0.0` → `1.0.1` (so `/api/v1/health` shows `1.0.1`). No other package versions.
- `docs/DATABASE.md` (demo data paragraph near "Idempotent: upserts the demo user…"): one sentence — the triggered demo alert is created 2 h before the reset and triggered 1 h before it.
- `docs/PROGRESS.md`: one dated log line under Phase 8 (model + effort, what changed, changed assertions "none", CI run id and job times, last commit).
- No SPEC, CLAUDE.md, API.md or migration change; no new dependency. Never call Gemini.

## 4. Check and stop
- Before any real run, check whether a dev server is already running on ports 3000/5173.
- Run the affected suites (unit, integration incl. `demo.int-spec.ts`, e2e `core/demo.spec.ts` and `core/ops.spec.ts`), `npm run secrets:check`, push, and wait for one clean green CI run on the branch for the last commit.
- Screenshot `/alerts` logged in as the local demo user at 1440×900 to `~/Projects/crypto-alert-pending/demo-time-preview/alerts.png` (the SOL row must show a "Tạo lúc" earlier than "Kích hoạt lúc").
- Write a short Vietnamese report to `~/Projects/crypto-alert-pending/REPORT.md` (commits, files, tests added, CI run id + status, the two times shown in the screenshot, and whether production will show the corrected data right after the deploy or only after the next daily reset at 00:00 UTC — check `demo.service.ts` for a reset at startup) and **STOP**. Tell me in Vietnamese to tell the coordinator "xong".

## 5. Merge (only after the owner's "duyệt")
- `git merge --no-ff demo-alert-time -m "chore: merge demo alert time fix"` on `main`, annotated tag `v1.0.1` on the merge commit, push `main` and the tag. Never `railway up`; Railway deploys `main` after CI.
- Wait for the CI on `main`, then poll `https://web-production-49fda79f.up.railway.app/api/v1/health` until `version` is `1.0.1` and `commit` is the merge commit; report `status`, `version`, `commit` verbatim. Append the merge to the PROGRESS log line (commit, tag, CI run). Stop.
