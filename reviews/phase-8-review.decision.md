# Decision — Phase 8 review (VERDICT: PASS, 4 Minor)

Date: 2026-12-17 · Decided by: project coordinator (on behalf of the owner) · Source: reviews/phase-8-review.md (HEAD reviewed: de5aa44)
All four Minors are fixed before the merge. No SPEC change, no code change outside the mirror workflow.

## Rulings
| # | Issue | Ruling |
|---|---|---|
| 1 | ARCHITECTURE §10 "Deploy method" does not say Railway also waits for the "Mirror database image" workflow when it runs on the same commit | **Fix (doc)**: state that Railway "Wait for CI" waits for every GitHub workflow run on the deployed commit, that the mirror workflow only runs on `main` when its own file changes (ruling 2), monthly and by hand, and that a red mirror run blocks that deploy (fix: re-run the mirror workflow; the CI keeps using the previous GHCR tag). |
| 2 | `mirror-db-image.yml` runs on any branch, so another branch could overwrite the tag `main` uses | **Fix (workflow)**: `push` limited to `branches: [main]` (+ the existing `paths` filter); the copy job has `if: github.ref == 'refs/heads/main'` so `workflow_dispatch` from another branch does nothing; `schedule` already runs on the default branch. Nothing else changes in the workflow. |
| 3 | ARCHITECTURE §10 "Seed" and the unticked PROGRESS "Production check …" item still say to seed production | **Fix (doc)**: production never runs `db:seed`; the demo account comes from `DEMO_ACCOUNT=on` (decision §1); community samples from `COMMUNITY_SAMPLES`. Reword both lines accordingly. |
| 4 | TRACEABILITY summary and the PROGRESS Phase 8 log do not record the green CI run of the last commit | **Fix (doc)**: TRACEABILITY summary "176 ACs · 176 passing · CI run <id> on <hash>" and the PROGRESS log line with the run ids (49902976408 on de5aa44 and the new run of the fix commit), the e2e shard counts (89 + 88 = 177) and the measured job times. |
| — | `POST /api/v1/test/reset` on production not confirmed by the reviewer (blocked by its safety check) | Checked in the Merge block smoke (builder, as in every merge) — the production-env integration test already proves it. |

## Fix instructions (builder, same session or /clear — Sonnet 5.5 + Medium, Plan mode OFF, auto mode)
Prompt: "Read reviews/phase-8-review.decision.md and apply the Fix instructions block exactly."
On branch phase-8-release (untracked: reviews/phase-8-review.md and this file; never stage AGENTS.md or .env):
1. Ruling 2 → `ci: copy the database image only from main`.
2. Rulings 1, 3, 4 + `git add reviews/phase-8-review.md reviews/phase-8-review.decision.md` → `docs: phase 8 review fixes`.
3. Push; ONE clean CI run on the latest commit (no re-run; a Docker Hub/GHCR/network failure in a setup step → stop and tell me in Vietnamese). The mirror workflow must NOT run for this push (branch filter) — say so.
4. Update ~/Projects/crypto-alert-pending/REPORT.md (Vietnamese: commits, CI run id + status) and STOP. Do not merge.

## Merge (builder, after the coordinator checked the fix and the owner made the pg_dump backup)
SETTINGS: `/clear`, Sonnet 5.5 + Medium, Plan mode OFF, auto mode. Prompt: "Read reviews/phase-8-review.decision.md and run its Merge block."
1–7. Run docs/PROMPTS.md section e with N=8, branch phase-8-release, merge message `chore: merge phase 8 release`. Tags on the merge commit, annotated, both pushed: **v0.8** ("Phase 8 complete") and **v1.0** ("Release 1.0"). Step 4: wait for the CI workflow on main AND the "Mirror database image" workflow (it runs because the merge changes its file); if either is red, stop and show me — do not revert. Step 6 (autodeploy, never `railway up`): poll up to 15 min until GET https://web-production-49fda79f.up.railway.app/api/v1/health returns `version: "1.0.0"` and `commit` = the first 7 chars of the merge commit; then report `/health` verbatim (status, db, sources), and check: GET /assistant and /login return the SPA (200, HTML); response headers of GET / include `content-security-policy` and `strict-transport-security`; GET /api/v1/auth/demo → `{ enabled: false }` (DEMO_ACCOUNT is still off); POST /api/v1/auth/demo → 404; POST /api/v1/test/reset → 404; one GET /api/v1/market/klines?symbol=BTCUSDT&interval=1h → 200. If the new build does not appear in 15 min, stop and tell me in Vietnamese to open Railway → web → Deployments and send a screenshot. Step 7: merge log line under the Phase 8 log (smoke results included), Phase 8 state "done".
8. Write ~/Projects/crypto-alert-pending/REPORT.md (Vietnamese: merge hash, tags, CI + mirror runs, smoke) and stop.
Do not change docs/SPEC.md. Do not weaken any assertion.
After the merge the owner sets `DEMO_ACCOUNT=on` on Railway `web` (coordinator-guided) and does the live smoke with the coordinator.
