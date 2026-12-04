# Decision — Phase 7e review (VERDICT: PASS, 6 Minor)

Coordinator, 2026-12-04. Source: `reviews/phase-7e-review.md` (commit reviewed `d47196b`). All six Minor issues are fixed now (they are cheap); no recheck by the Review project — the coordinator checks the diff and CI. Then the merge follows (owner actions first, §3).

## 1. Rulings
| # | Issue | Ruling |
|---|---|---|
| 1 | AC-COMM-11 test opens `/ideas?tab=popular` and `/ideas?symbol=BTCUSDT`; the app uses `sort` and `coin` | **Fix the test**: use `/ideas?sort=popular` and `/ideas?coin=BTCUSDT`, and assert the URL kept the parameter and the matching pill/filter is active (so a wrong parameter can never pass silently again). |
| 2 | AC-COMM-06 test does not open the user's own idea | **Add the step**: open `/ideas/<own id>` and assert `follow-button` has count 0. |
| 3 | API.md says non-authors only get `'published'`, but a hidden/removed top-level comment with replies is returned to everyone with `status: 'hidden'`/`'removed'` (body/author `null`) | **Fix the doc, keep the code** (simplest; the placeholder "Bình luận không còn hiển thị" was approved with the plan): API.md `PostStatus` and `Comment` notes say exactly this exception. No code change. |
| 4 | `community-notifier.service.ts:78,87` and `ideas.service.ts:109` compare `status === 'PUBLISHED'` themselves | **Fix**: add one helper in `visibility.ts` (e.g. `isPublic(item)`) and use it (or `canSee`) in these three places; `grep` the community module and the notifications code for any other `'PUBLISHED'` literal outside `visibility.ts` and route it through the helper too. Behaviour unchanged; existing tests must stay green without edits. |
| 5 | PROGRESS has no record of the owner-authorized extra SPEC/CLAUDE.md edits | **Append one log line** (PROGRESS is append-only; do not edit older lines): "2026-12-04 · owner-authorized doc edits outside decision 7e §8 (owner feedback on the plan, 2026-12-04): SPEC §3 `/minds/:id`; §1 'admin pages' exception; §2 role sentence; AC-NOTIF-02, AC-NOTIF-03, AC-ALERT-11 suffix '(alert notifications; community notifications: AC-COMM-09)'; AC-AI-02 budget sentence; CLAUDE.md model table 7e row. The earlier line saying 'SPEC.md only the edits authorized for item 0' is superseded by this one." Same line records this review fix. |
| 6 | Phase 8 checklist says "seed demo data (incl. community samples) on production", but the 7e seed refuses non-local databases | **Keep the 7e guard.** Edit the Phase 8 checklist item (checklist text, not a log line) to: "Production check from `main` after merge (autodeploy); seed the demo user on production; community samples on production only through a separate, explicitly confirmed command defined by the Phase 8 decision (the 7e seed stays local-only); smoke-check each feature on the live URL". |

## 2. Fix instructions (builder: Sonnet 5.5 + Medium, auto mode, plan mode OFF)
1. On `phase-7e-community`, clean tree except the untracked `reviews/phase-7e-review.md` and this file. Before any real run, check whether a dev server is already running on ports 3000/5173.
2. Apply §1 items 1–6. Commits: `test(community): check the popular tab and coin filter with their real url parameters` (1), `test(community): no follow button on your own idea` (2), `refactor(community): one visibility helper for public items` (4), `docs: phase 7e review fixes` (3, 5, 6 + `git add reviews/phase-7e-review.md reviews/phase-7e-review.decision.md`).
3. Run: the changed Playwright tests with `--repeat-each=5`, `npm run test -w backend`, the community + notifications integration tests, lint, typecheck, `npm run secrets:check`. Foreground, no output redirection.
4. Push; wait until CI on the branch is green for the LAST commit. Stop every server you started.
5. Reply in Vietnamese: commits, test results, CI status. Do NOT merge.

## 3. Before the merge (owner, coordinator-guided)
Railway → project → service **Postgres** → tab Console:
1. `psql -d "$PGDATABASE" -c "SHOW server_encoding;"` → must print `UTF8`.
2. Backup: `pg_dump -Fc -d "$PGDATABASE" -f "$(dirname "$PGDATA")/backup-2026-12-04-7e.dump" && ls -lh "$(dirname "$PGDATA")"/backup-*`.
Then the MERGE PROMPT (docs/PROMPTS.md §e) for 7e → tag `v0.7.5`; then decision 7e §12 items 3–4 (admin role, smoke).
