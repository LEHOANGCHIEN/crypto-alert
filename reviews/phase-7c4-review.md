# Review Phase 7c4 — Interface + Settings (`phase-7c4-ui-settings`)

Reviewer: Opus 5.5 + High, read-only session · Date: 2026-12-03 · Reviewed commit: `e172793` (working tree clean)
Source of truth: `reviews/phase-7c4-ui-settings.decision.md` (+ `phase-7a-foundation.decision.md`, `phase-7c2-review.decision.md`) and the owner approvals recorded in the PROGRESS log (heading F20, §1 scope, §3 routes, MP4 5.5 MB, guest storage keys, composition D, `--color-hero-bg #000000`).

## VERDICT: FAIL

2 Major, 9 Minor, 0 Blocker. The code itself is in good shape (CI green, contracts consistent, hero media correct); the FAIL comes from the AC ↔ test ↔ TRACEABILITY chain for two edited ACs.

## What I checked (summary)

| Item | Result |
|---|---|
| SPEC diff vs decision §6/§7 (word by word, incl. the rows applied with a scripted replace) | AC-UI-11/12, AC-SITE-07, AC-SET-01…05, AC-WL-08, AC-OVW-07, AC-SITE-01, AC-I18N-02, AC-THEME-02, AC-PROF-05, AC-UI-03 match; heading F20, §1 scope and the two §3 route rows match the owner's authorization; nothing else in SPEC touched. Small wording differences: see Minor 4. No AC was made easier. |
| CI | Run 46955828220 on `e172793` = **success** (finished 20:05 UTC). Previous runs on aa74fde, 7b3cb1d, ca28439, 3a933bf also success. |
| `npm run check` locally | Typecheck: frontend + e2e OK; backend `prisma generate` cannot run in my sandbox (EPERM when it tries to delete `node_modules/.prisma/client/index.js` — deletion is blocked here), `tsc -p tsconfig.check.json` itself passes with the existing client. Lint OK (3 workspaces). Unit: frontend 230/230, backend 314/314. Integration + Playwright: **not runnable here** (no Postgres in the sandbox) → relied on CI. |
| Secrets / deps | `secrets:check --all` OK (691 files). No change to any `package.json` / `package-lock.json`. |
| Commits | 25 commits, all Conventional Commits, author = owner, no "Co-Authored-By", "Generated with", Claude/AI mention. |
| Migration | New `20261202143431_phase7c4_settings` only; `ALTER TYPE "theme" ADD VALUE 'system'` not used in the same migration (safe on PG 16); new enums; CHECK on `default_interval`; no old migration edited; no `db push`. DATABASE.md + API.md match schema/DTO/service (`INVALID_ENUM`/`INVALID_TYPE`/`REQUIRED`, `numberFormat: null` reset, register `theme: 'system'`). |
| Hero media (ffprobe) | 1920 WebM 3,264,572 B · 1920 MP4 4,995,520 B · 960 WebM 911,267 B · 960 MP4 1,793,414 B · poster 29,498 B (1920×1080). All videos 24 fps, 145.000 s, no audio, `tv/bt709/bt709/bt709`; MP4 High profile, `moov` before `mdat` (faststart). Last 8 % rows Y = 16 (mean = max) at t = 0/72/144 s (1920 MP4, 960 WebM); poster bottom rows pure black. Script uses only `$SRC` (+ a mask it generates), no other local path; scale 1.317× ≤ 1.5×. NASA credit in footer, no NASA logo/image anywhere. |
| Header/menus (§10 a) | No href in both menus, one `lang-toggle`, no `theme-toggle` in the site header, avatar menu = Account/Settings/Theme(Light→Dark→System)/Logout, guest settings icon → `/settings`, drawer has a Settings link. |
| Text sizes (§10 b) | No `text-[..px]`, `font-size: ..px` or inline font sizes in `frontend/src`; only the root-size block in `tokens.css` uses px. |
| Radius/shadow/motion (§10 c) | Cards: border, no shadow; popovers 140 ms, dialog/toast 160 ms; no gradients, no hover lift; reduce motion → every duration 0 s, shimmer stops, hero renders `<img>` poster and no `<video>`. Rounded-full exceptions: Minor 10. |
| Settings persistence (§10 g) | Guest keys `crypto-alert.locale` / `crypto-alert.theme` + `crypto-alert.settings.v1` (owner-approved); invalid stored values fall back to defaults (`parseStoredSettings`, theme reader); `PreferencesSync` applies all account values after login (incl. `numberFormat: null`); `system` theme follows `prefers-color-scheme` live; first visit dark; number formatting only in `shared/format`; default timeframe only when `?tf` is missing/invalid. |
| `/watchlist` (§10 i) | Protected route with return-to, live via `useLiveTickers`, star = existing DELETE, no new endpoint; AC-WL-08 test covers all of it. |
| Live app (production = 7c3) | `GET /api/v1/health` → `db: up`, provider `binance`, `connected: true`. `POST /api/v1/test/reset` was **not sent**: my tool permission refused a POST to production. Not verified in this review (last verified 404 in the 7c3 merge log line). |

## Issues

### 1. MAJOR — `docs/TRACEABILITY.md` line 99 (AC-I18N-02): marked `passing`, but no Playwright test exists
- **Problem:** the row changed from `pending` to `passing` with the note "7c4: test updated for the edited AC". There is no `test('AC-I18N-02 …')` anywhere in `e2e/tests` (checked with a script against every spec file). PROGRESS still schedules the AC-I18N-02 test in Phase 8 ("i18n sweep … AC-I18N-02 test"). The file's own rule: "an AC is `passing` only when its Playwright test is".
- **What breaks:** the owner relies on TRACEABILITY to know what is proven; it now claims proof that does not exist, and Phase 8 could skip the test because the row already says passing.
- **Fix:** set the row back to `pending` (note: "SPEC wording edited in 7c4; test in Phase 8"), and correct the Summary line (see Minor 3).
- *Tiếng Việt:* Bảng TRACEABILITY ghi AC-I18N-02 "đã đạt" nhưng thực tế chưa có bài test nào cho nó. Cần trả lại trạng thái "pending" để Phase 8 vẫn viết test này.

### 2. MAJOR — `e2e/tests/core/theme.spec.ts` lines 60–110 (AC-THEME-02): test not updated for the edited AC
- **Problem:** SPEC AC-THEME-02 now reads "Change theme in Settings (or the avatar-menu Theme item; chart header toggle unchanged) → light theme applies to page **and chart** … without reload … `system` follows the OS scheme live." The test is byte-for-byte the old one: it only clicks the chart-header `theme-toggle` (lines 78, 106). The main path of the edited AC (Settings / avatar-menu Theme item → page and chart colours) is not exercised in this test, and the `system` clause is not in it either. TRACEABILITY line 59 nevertheless says "7c4: test updated for the edited AC", and the PROGRESS "old → new" list names AC-THEME-02 among the tests switched to `chooseTheme` — that is true for AC-THEME-03, not AC-THEME-02. (Parts are covered elsewhere: AC-SET-03 checks `system` live incl. the chart; AC-UI-11 checks the avatar item changes `data-theme`, but not the chart colours.)
- **What breaks:** rule 9 (one test per AC that really checks the SPEC text) is not met for an AC this phase edited; a bug where the avatar-menu Theme item on the chart page does not repaint the chart would pass CI.
- **Fix:** extend the AC-THEME-02 test (keep every current assertion): logged in on `/chart/BTCUSDT`, use the avatar-menu `menu-theme` item to reach Light → same page/chart/pane-pixel checks as now without reload; choose Light in `/settings` then open the chart → chart uses the light tokens; `system` with `emulateMedia({ colorScheme })` flips page and chart live. Then fix the TRACEABILITY note and the PROGRESS old → new list.
- *Tiếng Việt:* AC-THEME-02 đã được sửa thành "đổi giao diện trong Cài đặt hoặc menu avatar", nhưng bài test vẫn chỉ bấm nút ở header biểu đồ như cũ. Test cần kiểm tra đúng cách đổi giao diện mới (và chế độ "Theo hệ thống").

### 3. MINOR — `docs/TRACEABILITY.md` line 7, new rows, line 111
- **Problem:** (a) Summary "145 ACs · passing 134 · pending 11 · last CI run … (phase-7c3-email)" — rows actually show 144 passing / 1 pending (143 / 2 after fixing Major 1), and the CI reference is stale. (b) 7 test titles differ from the "Test title" column: AC-WL-08, AC-UI-12, AC-SITE-07, AC-SET-01, 02, 03, 04 (e.g. TRACEABILITY "AC-SITE-07 full-screen hero with looping video" vs test "AC-SITE-07 full-screen hero with NASA video"). (c) AC-UI-10 note still says "brand card (radius 16 …)" while the test now asserts 8 px (change driven by decision §2, listed in the PROGRESS log, but not in the TRACEABILITY note).
- **Fix:** recount the summary + point to the 7c4 CI run; copy the exact test titles; add "7c4: card radius 16 → 8 (decision §2)" to AC-UI-10.
- *Tiếng Việt:* Dòng tổng kết và tên test trong TRACEABILITY không khớp với thực tế. Chỉ cần sửa lại cho đúng số liệu và đúng tên.

### 4. MINOR — `docs/SPEC.md` line 264 (AC-UI-09) and the new AC rows: small wording outside decision §6/§7
- **Problem:** compared word by word: AC-UI-09 adds "Watchlist" to "Guests opening a protected item (Alerts, Notifications, Watchlist)" — not in §6 (it only adds a requirement, consistent with §5, so it is harmless). Cosmetic: AC-UI-11 "(hrefs per AC-UI-09)" instead of "(hrefs per decision 7c4 §1)" (same hrefs), AC-UI-12 "At font size `md`" instead of "At `md`", AC-SET-01 spells out the controls list and names the decision file. None makes an AC easier.
- **Fix:** coordinator either accepts these four wordings in the decision file or asks for the §6/§7 text verbatim.
- *Tiếng Việt:* SPEC có vài chỗ chữ hơi khác với văn bản được duyệt (thêm "Watchlist" vào danh sách trang cần đăng nhập). Không làm AC dễ hơn, chỉ cần điều phối viên xác nhận.

### 5. MINOR — `e2e/playwright.config.ts` line 15: `reducedMotion: 'reduce'` for the whole suite is a workaround
- **Assessment:** the motion ACs do switch back and assert the full AC: AC-UI-12 (`visual.spec.ts` line 14, 140 ms then 0 s), AC-SET-04 (video present → switch → OS reduce → back), AC-SITE-07 (video attributes, sources, occlusion at 1440 and 390, pause/resume off-screen). No older test lost an assertion: before 7c4 there were no menu/dialog animations to cover. But every other test (all menu clicks, all dialogs, toasts, the home page in AC-SITE-01 / AC-OVW-07) now runs only with `data-reduce-motion="true"` — the default user setting (animations on, home with video) is never used for an interaction; AC-UI-12 only reads the duration. The stated reason ("Playwright re-scrolls targets that are still moving") points at an element that keeps moving, which a single 140 ms transition should not cause; the root cause was not found.
- **Fix:** keep the global setting if wanted, but run at least the menu interaction tests (AC-UI-09 / AC-UI-11 click paths) once with `no-preference`, or find why the popover keeps moving; record the decision.
- *Tiếng Việt:* Toàn bộ test đang chạy ở chế độ "giảm chuyển động", nên đường dùng mặc định (có hiệu ứng) gần như không được test khi bấm menu. Đây là cách né lỗi, chưa sửa tận gốc.

### 6. MINOR — `frontend/src/app/shells/site/ScrollManager.tsx` line 46 (commit 58c4d48): first-load `#hash` retry shortened
- **Problem:** the removed effect was indeed a duplicate on mount, but it was the one that retried the `#hash` scroll for **3 s** and stopped at the user's first wheel/touch. Now only the 100/300/700 ms retries remain and they do not stop on user scroll. On production (CoinGecko/derivatives cards loading after 700 ms, especially at 390 px where `#derivatives` / `#fear-greed` are far down) a deep link from the Markets menu can end above the target. Local mock data is fast, so the tests cannot see it.
- **Fix:** keep one effect, but restore the longer retry window with stop-on-wheel/touch (as in 7c2).
- *Tiếng Việt:* Khi mở thẳng link như `/markets/crypto#derivatives`, trang chỉ còn thử cuộn tới mục đó trong 0,7 giây thay vì 3 giây. Mạng chậm có thể làm trang dừng sai chỗ.

### 7. MINOR — `ScrollManager.tsx` lines 39–40 (commit 0cba0e7): query-only navigation keeps the scroll, without a test
- **Assessment:** sensible for filter chips/sort on `/screener`. Edge case against AC-SITE-06: on `/screener?preset=large-cap`, clicking the footer link "Screener" (`/screener`) is a query-only change, so the page stays at the footer instead of `scrollTop = 0`. No test covers the new rule.
- **Fix:** apply "keep scroll" only to navigations started by the page's own controls (e.g. `replace` or a state flag), not to link clicks; add a small assertion in `site/scroll.spec.ts`.
- *Tiếng Việt:* Khi đang ở trang Screener có bộ lọc mà bấm link "Screener" ở chân trang, trang không cuộn lên đầu. Trường hợp hiếm nhưng trái với AC-SITE-06.

### 8. MINOR — `frontend/src/features/auth/RegisterPage.tsx` line 47: guest settings lost after registering (deviation "post-register PATCH dropped")
- **Problem:** register sends only `locale` and `theme`; `PreferencesSync` then applies the new account's defaults, so a guest who set font size, reduce motion, number format, default timeframe or timezone loses them right after registering (the API already accepts `timezone` on register). Formally consistent with "account values override guest values", but the PROGRESS log ("Further deviations / owner-approved: … (b) …") does not say clearly whether the owner approved this one.
- **Fix:** coordinator confirms with the owner; if not approved, send `timezone` in the register body and PATCH the four display values once after register.
- *Tiếng Việt:* Khách đã chỉnh cỡ chữ, múi giờ… rồi đăng ký thì các lựa chọn đó bị mất. Cần chủ dự án xác nhận có chấp nhận điều này không.

### 9. MINOR — test assertion gaps in the new specs
- `e2e/tests/core/settings.spec.ts` line 106 (AC-SET-02): the AC says "body text 16 px"; the test asserts root 16, section 17, rows 15, meta 14, but never a body-text element.
- AC-SET-04: in the "switch off + OS reduce" step only the video/poster is checked, not the menu/skeleton durations ("→ same"); the poster occlusion check (line 238) runs only at the default 1280×720, not at 390×844.
- `e2e/tests/site/hero.spec.ts` line 64: comment says the hero stays dark "in the light theme as well", but the assertion runs in dark only (decision §4: dark in both themes).
- **Fix:** add these assertions (no existing one changes).
- *Tiếng Việt:* Vài điều kiện trong AC chưa được test kiểm tra (cỡ chữ thân bài 16 px, nền hero ở giao diện sáng, poster trên điện thoại). Cần thêm vài dòng kiểm tra.

### 10. MINOR — `rounded-full` beyond "only avatars and switches" (decision §2)
- **Problem:** status/unread dots, progress bars (`shared/ui/DominanceBar.tsx` line 16, `features/symbol/SymbolSidebar.tsx` lines 92–93), bell badge (`Bell.tsx` line 50) and `FilterChip.tsx` line 61 (`rounded-r-full` inside a 4 px chip) are fully round. ARCHITECTURE line 400 and frontend/CONTEXT.md line 34 widened the rule to "avatars, switches and dots" on their own (not in the decision or the PROGRESS deviation list).
- **Fix:** coordinator rules on dots/bars; remove the leftover `rounded-r-full` in FilterChip; align ARCHITECTURE/CONTEXT with the ruling.
- *Tiếng Việt:* Quyết định chỉ cho avatar và công tắc được bo tròn hoàn toàn, nhưng code còn chấm tròn, thanh tiến độ, huy hiệu chuông cũng bo tròn. Chuyện nhỏ về giao diện, cần điều phối viên chốt.

### 11. MINOR — `docs/ARCHITECTURE.md` line 405 contradicts the new tokens
- **Problem:** the "Site pages" row still says page/static title 36 px, section title 24–26 px, "cards radius 16 px", while line 397/400 (and `tokens.css`) now say page title 40, section title 32, card radius 8.
- **Fix:** update line 405 to the 7c4 values (or point it to the Sizes/Radius rows).
- *Tiếng Việt:* Tài liệu ARCHITECTURE có một dòng cũ ghi số liệu trái với số liệu mới. Chỉ cần sửa tài liệu.

## Builder's declared deviations (PROGRESS log)
- Guest storage keys (two old keys + `settings.v1`): owner-approved; implemented with sanitising. OK.
- Text tokens converted 1:1 to rem, `--text-section` 1.0625 rem / 0.9375 rem: OK (no AC conflict).
- SPEC rows applied with a scripted replace: diff checked hunk by hunk — only the authorized rows changed (Minor 4 for wording).
- (a) 1920 MP4 budget 5.5 MB: owner-approved; actual file 4,995,520 B is now under 5 MB anyway. OK.
- (b) post-register PATCH dropped: Minor 8.
- (c) global `reducedMotion: 'reduce'`: Minor 5.
- (d) ScrollManager duplicate removed: Minor 6; query-only keep scroll: Minor 7; AC-EMAIL-01 wait for `page-forgot`: correct flake fix, no assertion weakened; SummaryChips `truncate`: fine (needed at xl/390); NBSP as ` ` in e2e: fine.
- Hero layering fix 2edd85e: before it the text/buttons were non-positioned siblings painted under the absolutely positioned media, so `elementFromPoint` would hit `VIDEO`/`IMG` — the new check would have failed; it covers title + both buttons with the video at 1440 and 390 (poster: see Minor 9).
- Composition D + `--color-hero-bg #000000`: owner-approved; media verified above.
- Changed old assertions: every one I found in the diff is listed "old → new" in the log and allowed by §8 (or by §2 for the AC-UI-10 radius), except the AC-THEME-02 entry, which describes a change that was not made (Major 2).

## Tóm tắt cho chủ dự án
- Kết luận: **FAIL**, nhưng chỉ vì 2 lỗi về "giấy tờ chứng minh", không phải lỗi chức năng: CI xanh, giao diện mới, trang Cài đặt, video hero và trang Watchlist đều làm đúng yêu cầu.
- Lỗi 1: bảng TRACEABILITY ghi AC-I18N-02 đã đạt, trong khi chưa hề có bài test cho nó.
- Lỗi 2: AC-THEME-02 đã đổi nội dung (đổi giao diện trong Cài đặt / menu avatar), nhưng bài test vẫn là bài cũ, chưa kiểm tra cách đổi mới.
- Có 9 lỗi nhỏ (tài liệu lệch số liệu, vài chỗ test chưa đủ chặt, cuộn trang tới mục `#derivatives` có thể hụt khi mạng chậm, cài đặt của khách bị mất sau khi đăng ký); điều phối viên quyết định cái nào sửa ngay.
- Tôi chưa kiểm được `POST /test/reset` trên bản đang chạy (công cụ của tôi không được phép gửi POST tới production); bạn có thể tự chạy `curl -X POST https://web-production-49fda79f.up.railway.app/api/v1/test/reset` và xác nhận kết quả là 404.
