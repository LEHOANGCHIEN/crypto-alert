# Recheck Phase 7c4 — Interface + Settings (`phase-7c4-ui-settings`)

Reviewer: Opus 5.5 + High, read-only · Date: 2026-12-03 · Diff checked: `e172793..5707e1b` (9 commits, working tree clean, HEAD = origin)

## VERDICT: PASS

0 Blocker, 0 Major. All 11 rulings of `reviews/phase-7c4-review.decision.md` are applied as ruled; no existing assertion weakened (the only removed lines in `e2e/` are 3 import lines that were rewritten).

## Từng lỗi (ruling → kết quả)

| # | Kết quả | Kiểm tra |
|---|---|---|
| 1 | **fixed** | TRACEABILITY AC-I18N-02 = `pending`, note "SPEC wording edited in 7c4 (lang-toggle); full-sweep test in Phase 8"; không có test AC-I18N-02 nào được viết thêm. |
| 2 | **fixed** | `core/theme.spec.ts`: mọi assertion cũ giữ nguyên; thêm (a) avatar `menu-theme` trên `/chart/BTCUSDT` → Light, (b) Light ở `/settings` → mở chart, (c) `system` + `emulateMedia({ colorScheme })` light/dark. Cả 3 đường đều gọi `expectChartTheme` = `html[data-theme]` + màu nền `body` (page) **và** `data-chart-background/grid/text` theo token + pixel pane (chart); (a) và (c) có kiểm "không reload" (cờ trên `window`). TRACEABILITY note + PROGRESS "Correction… AC-THEME-02 = additions only; `chooseTheme` thuộc AC-THEME-03" có. |
| 3 | **fixed** | Summary 145 · passing 143 · pending 2 (đếm lại từ bảng: 143/2, đúng); CI run 46969150855; 7 tên test khớp chính xác (script so mọi dòng `passing` với tên + file trong `e2e/tests`: 0 lệch); AC-UI-10 note "7c4: card radius 16 → 8 (decision §2)". |
| 4 | **accepted** | Theo ruling, không thay đổi. |
| 5 | **fixed** | `reducedMotion: 'reduce'` toàn cục giữ nguyên. AC-UI-09 (`nav.spec.ts`) và AC-UI-11 (`header.spec.ts`): `page.emulateMedia({ reducedMotion: 'no-preference' })` được gọi **trước** mọi click của phần mới, sau đó assert `data-reduce-motion="false"`, rồi Products/Markets item click, avatar menu (Theme cycle + Settings), drawer 390 px; `expectPopoverMotion` assert transition 0.14 s. Không retry/sleep/`force`/timeout dài. 20/20 ghi trong PROGRESS (header/nav 40/40) + câu trong frontend/CONTEXT.md. |
| 6 | **fixed** | `ScrollManager.tsx`: một effect; `setInterval` 100 ms tới 3000 ms, chỉ cuộn lại khi target ra khỏi vùng nhìn; dừng ở `wheel`/`touchstart` (shell), `keydown` (window), hoặc navigation kế (cleanup). e2e AC-SITE-06: giữ `**/api/v1/catalog/global**` bằng `page.route` + promise, thả sau `waitForFunction(performance.now() > 1000)` (không sleep), 390×844 → `expect.poll` `#derivatives` trong viewport. Ghi chú: builder tự báo bước e2e này cũng xanh trên code cũ ở Chromium (scroll anchoring) — phần bằng chứng thật là `ScrollManager.test.tsx` (fake timers, 3 s, chỉ cuộn khi ngoài vùng nhìn, 3 cử chỉ dừng); chấp nhận được. |
| 7 | **fixed** | Giữ scroll chỉ khi `location.state.keepScroll === true` (`shared/nav/keepScroll.ts`); chỉ `ScreenerPage.go` và `HeatmapPage.set` (`setParams(…, { state: KEEP_SCROLL })`) đặt nó — grep: không link/menu/footer nào dùng. Test: footer "Screener" trên `/screener?preset=large-cap` → `scrollTop` 0; filter chip giữ vị trí ±50 px. |
| 8 | **fixed** | Register body có `timezone` (guest); sau register: `guestSettingsPatch` → một PATCH `/users/me/settings` **không await** (`void …`), lỗi chỉ `console.warn`, giá trị áp ngay ở local; mặc định → không PATCH. Unit `auth.store.test.ts` (PATCH treo không làm chậm register, PATCH lỗi không làm register lỗi). AC-SET-01: guest (lg, reduce motion, 1,234.56, 4h, UTC) → register (assert body `timezone`, PATCH body đúng 4 giá trị) → **context mới** đăng nhập → cả 5 giá trị giữ nguyên. SPEC: chỉ thêm đúng câu của ruling 8 vào AC-SET-01 (diff SPEC = 1 dòng). Không assertion register/auth nào đổi. |
| 9 | **fixed** | AC-SET-02: `ranking-view-all` (text-body) 16 px ở md, 14/18/20 ở sm/lg/xl. AC-SET-04: bước OS-reduce assert menu + skeleton duration 0 s; poster occlusion thêm ở 390×844. AC-SITE-07: theme Light → body sáng, nền hero `rgb(0, 0, 0)`, màu chữ tiêu đề không đổi. Chỉ thêm. |
| 10 | **fixed** | `rounded-r-full` trong FilterChip đã bỏ. Grep toàn `frontend/src`: `rounded-full` chỉ còn ở avatar (UserMenu, CoinAvatar, SymbolHeader, ChartHeaderStats), switch, chấm trạng thái/chưa đọc, badge chuông, thanh dominance/volume — đúng danh sách. Cùng một câu danh sách ở decision 7c4 §2 (đoạn "Extended by…"), ARCHITECTURE §11 Radius, frontend/CONTEXT.md, comment Switch. |
| 11 | **fixed** | ARCHITECTURE "Site pages": page title 40 px, section title 32 px (→ Sizes row), card radius 8 px (→ Radius row). |

Không có thay đổi ngoài phạm vi: 27 file trong diff đều thuộc một ruling (hoặc là file review/decision được add theo bước 7).

## CI, check, commit
- CI: run **46971516581** trên **5707e1b** (= HEAD, commit mới nhất) — `success`, attempt 1 (không re-run); run trước 46969150855 trên c7461c0 cũng success.
- Chạy được ở máy này: typecheck frontend + e2e OK, lint 0 lỗi, unit frontend **240/240**, backend **314/314**. Integration + Playwright + backend `prisma generate` không chạy ở đây → dựa vào CI (xanh).
- `secrets:check --all`: OK (696 files). Không đổi `package.json` / `package-lock.json`.
- 9 commit đều Conventional Commits, tác giả là chủ dự án, không có "Co-Authored-By", "Generated with", Claude/AI. Không có tag mới.

## Vấn đề mới (Blocker/Major)
Không có.

## Tóm tắt cho chủ dự án
- Kết luận: **PASS** — cả 11 điểm trong quyết định đã được sửa đúng (1 điểm được chấp nhận giữ nguyên), không bài test cũ nào bị nới lỏng, CI xanh trên commit mới nhất.
- Đáng chú ý: đổi giao diện từ menu avatar / trang Cài đặt / "Theo hệ thống" giờ được test cả trang lẫn biểu đồ; khách đăng ký tài khoản giờ giữ được cỡ chữ, múi giờ, định dạng số…; menu được test cả khi có hiệu ứng.
- Bước tiếp theo: chạy khối Merge trong decision file (tag v0.7.3.3).
