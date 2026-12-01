# Decision — Phase 7c2 review (VERDICT: PASS, 5 Minor) + owner request O2 (mobile footer links)

Date: 2026-12-02 · Decided by: project coordinator (on behalf of the owner) · Source: reviews/phase-7c2-review.md

## Rulings
| # | Issue | Ruling |
|---|---|---|
| 1 | Fake secret `GOCSPX-super-secret-value` in google.provider.spec.ts matches the secret grep | **Fix**: rename to `test-client-secret-value`. No history rewrite. |
| 2 | `azp` not compared when `aud` is a string | **Fix**: if `azp` is present it must equal the client id in both cases → `ID_TOKEN_AUD`; unit case `{ aud: CLIENT, azp: 'other' }`. |
| 3 | AC-OAUTH-03 Playwright lacks "no account written" and the vi message for the wrong-state case | **Fix (test stronger)** exactly as the review proposes (register with the mock default email → 201; wrong state via `page.goto` → `form-error` = vi GOOGLE_AUTH_FAILED). |
| 4 | TRACEABILITY summary miscounts | **Fix** with the corrected counts (after O2 adds AC-SITE-06, count it too). |
| 5 | ARCHITECTURE §6 Rate-limit row sentence not declared | **Accepted**; correct the PROGRESS wording as the review says. |
| O2 | **Owner request**: on mobile, footer links "do nothing" | Root cause (coordinator, live 7c build at 375×812): the site pages scroll inside `div[data-testid="site-shell"]` (`overflow-y:auto`), not the window; React Router does not reset that container, so after a client-side navigation `scrollTop` stays at the bottom (measured `/` 712 → `/about` 838 = max) and the user still sees the identical footer. Footer links are 15–18 px high (< 24 px, WCAG 2.5.8). **Fix**: (a) a `ScrollManager` for the site shell: on PUSH/REPLACE navigation set `site-shell.scrollTop = 0`, or scroll the `#hash` target into view when the URL has a hash; on POP restore the saved `scrollTop` for that history entry (in-memory map keyed by `location.key`); chart shell untouched. (b) Footer links, social icons and attribution links get a hit area ≥ 44 px high below 1024 px (padding, not font size) and ≥ 24 px on desktop. (c) SPEC edit allowed: new **AC-SITE-06** in F14: "At 390×844 and at 1440×900: scroll a site page to the footer and click a footer link → the new page's `h1` is inside the viewport and `site-shell` `scrollTop` is 0 (a link with `#hash` brings that element into view instead); browser Back returns to the previous page with its previous scroll position (±50 px). Below 1024 px every footer link has a hit area ≥ 44 px high; on desktop ≥ 24 px." Playwright test `site/scroll.spec.ts` titled with the ID; TRACEABILITY row. |

## Fix-and-merge block (builder, one session)
SETTINGS: Sonnet 5.5 + Medium, Plan mode OFF, auto mode. Prompt: "Read reviews/phase-7c2-review.decision.md and run its Fix-and-merge block."
0. On branch phase-7c2-google-auth (untracked: reviews/phase-7c2-review.md and this file; never stage AGENTS.md or .env):
   0.1 Issues 1 + 2 → `fix(backend): azp check for single-audience id tokens; neutral fake secret in spec`.
   0.2 Issue 3 → `test(e2e): AC-OAUTH-03 checks no account written and the wrong-state message`.
   0.3 O2 (code + SPEC AC-SITE-06 + test + TRACEABILITY + frontend/CONTEXT.md test ids) → `fix(frontend): reset site scroll on navigation and larger footer tap targets`.
   0.4 Issues 4 + 5 → `docs: phase 7c2 review doc fixes`.
   0.5 PROGRESS: one dated log line listing 0.1–0.4, accepted #5, every changed assertion as "old → new".
   0.6 `git add reviews/phase-7c2-review.md reviews/phase-7c2-review.decision.md` → `docs: add phase 7c2 review and decision`.
   0.7 `npm run check` + local smoke run; run `site/scroll.spec.ts` with `--repeat-each=20`; stop every server (3000/5173/5555/3100 free). Push; wait for one clean CI run on the latest commit (no re-run). If anything fails, stop and explain in Vietnamese — do not merge.
1. **Ask the owner in Vietnamese: "Bạn đã thêm 5 biến Google (AUTH_GOOGLE_PROVIDER, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI, OAUTH_STATE_SECRET) vào Railway → web → Variables chưa?"** — "rồi" → continue; "chưa" → continue anyway (production keeps the Google button hidden because the provider is off) and note it in the merge log line. Never read, print or set any secret yourself.
2–7. Run docs/PROMPTS.md section e with N=7c2, branch phase-7c2-google-auth, merge message `chore: merge phase 7c2 google sign-in`, tag **v0.7.3.1** ("Phase 7c2 complete"). Step 4: if CI on main is red, stop and show me the failing test — do not revert. Step 6 (autodeploy, never `railway up`): poll up to 15 min until GET https://web-production-49fda79f.up.railway.app/ returns HTML whose main JS asset contains the string `auth/google/start`; then GET /api/v1/health (ok, binance, connected true; report `sources` verbatim), GET /api/v1/auth/providers (report the value), POST /api/v1/test/reset → 404. If the new build does not appear in 15 min, stop and tell the owner in Vietnamese to open Railway → web → Deployments and send a screenshot. Step 7: merge log line under the Phase 7c2 log, Phase 7c2 state "done".
Do not change docs/SPEC.md beyond AC-SITE-06. Do not weaken any existing assertion.
