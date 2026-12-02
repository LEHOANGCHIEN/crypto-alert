# Decision — Phase 7c3 review (VERDICT: PASS, 2 Minor) + owner request O1 (show/hide password)

Date: 2026-12-02 · Decided by: project coordinator (on behalf of the owner) · Source: reviews/phase-7c3-review.md

## Rulings
| # | Issue | Ruling |
|---|---|---|
| 1 | `POST /auth/resend-verification`: decision §4 says "user + cookie", API.md and code say "user" (JWT only) | **Accepted as built** ("user" is correct: the endpoint only acts on the authenticated user and needs no refresh cookie). No code change. Note it in the PROGRESS log line as a corrected decision wording (rule 9). |
| 2 | `forgotPassword` writes the token inside the request only for existing accounts → a few ms timing difference | **Fix** (cheap minor, rule 4): after the user lookup and the synchronous in-memory 60 s window check, return immediately; issue the token **and** queue the email in the same background task (`void (async () => { try { issue; queue } catch { log issue_failed } })()`). Known path = one SELECT + in-memory work, unknown path = one SELECT. Any test that reads the token row or the outbox right after the response must wait for the state with polling (`expect.poll` / a poll helper), never sleeps or longer timeouts; no assertion is weakened. ADR-19: add one sentence "token issuance runs after the response, so forgot-password timing does not depend on account existence". |
| O1 | **Owner request**: password fields have no "eye" button to show the password | **Build** a shared `PasswordInput` (frontend/src/shared/ui) used by every password field: `/login`, `/register` (password + confirm), `/reset-password` (new + confirm), `/account` (current/new/confirm of change-password and new/confirm of set-password). Behaviour in the new AC-AUTH-11 below. Icons from the icon set the project already uses (inline SVG if it has no eye icon); no new dependency; tokens only; vi/en keys `auth.password.show` / `auth.password.hide`. |

### AC-AUTH-11 (SPEC F1, after AC-AUTH-10 — the only SPEC change of this decision)
| ID | Steps → expected result |
|---|---|
| AC-AUTH-11 | On `/login`, `/register`, `/reset-password` and both password forms of `/account`, every password field has a button `data-testid="password-toggle"` (`type="button"`, translated `aria-label` "Hiện mật khẩu"/"Show password" ↔ "Ẩn mật khẩu"/"Hide password", `aria-pressed`). Clicking it switches that field from `type="password"` to `type="text"` keeping the typed value and the caret in the field; clicking again hides it; each field toggles independently; pressing Enter in the field still submits the form (the button never submits). Below 1024 px the button's hit area is ≥ 44×44 px. |
Playwright: `e2e/tests/core/auth.spec.ts` test titled `AC-AUTH-11 …` (viewport 1440×900 for behaviour, 390×844 for the hit area). TRACEABILITY 135 → 136 ACs.

## Fix-and-merge block (builder, one session)
SETTINGS: Sonnet 5.5 + Medium, Plan mode OFF, auto mode. Prompt: "Read reviews/phase-7c3-review.decision.md and run its Fix-and-merge block."
0. On branch phase-7c3-email (untracked: reviews/phase-7c3-review.md and this file; never stage AGENTS.md or .env):
   0.1 Issue 2 (code + tests + ADR-19 sentence) → `fix(backend): issue forgot-password tokens after the response`.
   0.2 O1 (`PasswordInput`, all forms, vi/en keys, SPEC AC-AUTH-11, Playwright test, TRACEABILITY, frontend/CONTEXT.md test id) → `feat(frontend): show/hide password button on every password field`.
   0.3 PROGRESS: one dated log line listing 0.1–0.2, ruling 1 (decision wording corrected to "user"), every changed assertion as "old → new" (expected: none weakened; only waits added where the token is now written after the response).
   0.4 `git add reviews/phase-7c3-review.md reviews/phase-7c3-review.decision.md` → `docs: add phase 7c3 review and decision`.
   0.5 `npm run check` + local smoke run; run `core/email.spec.ts` and the AC-AUTH-11 test with `--repeat-each=20`; stop every server (3000/5173/5555/3100 free). Push; wait for one clean CI run on the latest commit (no re-run). If anything fails, stop and explain in Vietnamese — do not merge.
1. **Ask the owner in Vietnamese: "Bạn đã thêm 5 biến email (EMAIL_PROVIDER=brevo, BREVO_API_KEY, EMAIL_FROM, EMAIL_FROM_NAME, APP_PUBLIC_URL=https://web-production-49fda79f.up.railway.app) vào Railway → web → Variables chưa?"** — "rồi" → continue; "chưa" → continue anyway (production keeps email off: no "Quên mật khẩu?" link, no banner) and note it in the merge log line. Never read, print or set any secret yourself.
2–7. Run docs/PROMPTS.md section e with N=7c3, branch phase-7c3-email, merge message `chore: merge phase 7c3 email`, tag **v0.7.3.2** ("Phase 7c3 complete"). Step 4: if CI on main is red, stop and show me the failing test — do not revert. Step 6 (autodeploy, never `railway up`): poll up to 15 min until GET https://web-production-49fda79f.up.railway.app/api/v1/auth/providers returns an object with an `email` key; then GET /api/v1/health (ok, binance, connected true; report `sources` verbatim incl. `email`), GET /api/v1/auth/providers (report the value), POST /api/v1/test/reset → 404. Do NOT send a real email. If the new build does not appear in 15 min, stop and tell the owner in Vietnamese to open Railway → web → Deployments and send a screenshot. Step 7: merge log line under the Phase 7c3 log, Phase 7c3 state "done".
Do not change docs/SPEC.md beyond AC-AUTH-11. Do not weaken any existing assertion.
