# Phase 8 Review — Release (`phase-8-release`, HEAD `de5aa44`)

VERDICT: PASS

Người review: phiên Review độc lập · 2026-12-17 · chỉ đọc (không sửa, không commit, không đổi nhánh; working tree sạch trước và sau).
Nguồn đối chiếu: `reviews/phase-8-release.decision.md` (§0–§13b), các `reviews/*.decision.md` khác, `PLAN-8.md` (kể cả "Amendments (coordinator, 2026-12-16)" và "Design gate — approved with changes (2026-12-17)"), `REPORT.md`, `REPORT-phase8-gate.md`, docs/*, CLAUDE.md, README.md.

Không có lỗi Blocker hay Major. Có 4 lỗi Minor (tài liệu/CI), không chặn merge.

## Issues

1. **Minor** · `docs/ARCHITECTURE.md` dòng 329 (§10 "Deploy method")
   - Sai/thiếu: dòng này nói Railway "Wait for CI" chỉ chờ workflow `CI` (`check` + 2 shard e2e). Nhưng workflow thứ hai `Mirror database image` (`.github/workflows/mirror-db-image.yml`) cũng chạy trên mọi commit đẩy lên có đổi file đó — kể cả commit merge vào `main` lần này — và Railway cũng chờ nó. Điều này chỉ được ghi trong REPORT.md (ngoài repo), không có trong ARCHITECTURE.
   - Tiếng Việt: Tài liệu triển khai chưa nói rằng Railway còn chờ cả workflow sao chép image database. Nếu workflow đó đỏ ở commit merge thì Railway sẽ không deploy mà tài liệu không giải thích vì sao.
   - Sửa: thêm vào dòng §10 Deploy method một câu: "On a commit that changes `mirror-db-image.yml` (e.g. the Phase 8 merge) the `Mirror database image` run is a check too and must succeed."

2. **Minor** · `.github/workflows/mirror-db-image.yml` dòng 9–11 (`on.push.paths`)
   - Sai: trigger `push` không giới hạn nhánh. Bất kỳ nhánh nào đổi file này cũng ghi đè tag dùng chung `ghcr.io/lehoangchien/pgvector:pg16` mà CI của `main` đang dùng, nên trigger chưa "tối thiểu" như yêu cầu §8/kiểm tra 5e (permissions `contents: read` + `packages: write` thì đã tối thiểu). Trigger trên mọi nhánh chỉ cần cho lần tạo image đầu tiên khi file chưa có trên `main`.
   - Tiếng Việt: Một nhánh thử nghiệm có thể vô tình thay image database mà CI chính đang dùng. Sau khi merge nên chỉ cho chạy trên `main`.
   - Sửa (sau merge): thêm `branches: [main]` dưới `push:`; giữ `workflow_dispatch` và `schedule`.

3. **Minor** · `docs/ARCHITECTURE.md` dòng 330 (§10 "Seed") và `docs/PROGRESS.md` dòng 500 (mục chưa tick "Production check …")
   - Sai: cả hai vẫn bảo chạy `npm run db:seed` / "seed the demo user on production". Quyết định §1 đổi cách làm: production dùng `DEMO_ACCOUNT=on` (tài khoản `is_demo`, đặt lại hằng ngày), còn `db:seed` chỉ dùng trên máy (README cũng ghi "chỉ trên máy bạn"). Nếu ai đó làm theo hai dòng này trên Railway, seed sẽ đổi tên hiển thị demo thành "Demo User" và tạo lại dữ liệu theo seed cho tới lần reset kế tiếp.
   - Tiếng Việt: Hai chỗ trong tài liệu vẫn hướng dẫn chạy seed trên bản thật, trái với quyết định Phase 8. Không làm hỏng gì lớn nhưng dễ gây nhầm khi kiểm tra sau merge.
   - Sửa: §10 Seed → "local only; production uses `DEMO_ACCOUNT=on` (ADR-24)"; PROGRESS dòng 500 → thay "seed the demo user on production" bằng "set `DEMO_ACCOUNT=on` on production (decision §13b)".

4. **Minor** · `docs/TRACEABILITY.md` dòng 7 (Summary) và `docs/PROGRESS.md` dòng 499, 509–510 (log Phase 8)
   - Sai: Summary trỏ tới "the Phase 8 log line", nhưng log line đó ghi run 49892851035 trên `300d32b`, không phải commit cuối. Dòng log thứ hai (`cce2360`/`de5aa44`) kết thúc bằng "CI result of this commit: in the Phase 8 report" — báo cáo nằm ngoài repo. Run xanh thật của commit cuối là **49902976408** (`de5aa44`: `check` 9m26s, `e2e (1/2)` 9m30s, `e2e (2/2)` 7m09s) chỉ có trong REPORT.md.
   - Tiếng Việt: Tài liệu trong repo chưa ghi lần chạy CI xanh của commit cuối cùng. Người đọc repo sau này không tìm thấy bằng chứng CI của bản sẽ merge.
   - Sửa: ghi run 49902976408 (`de5aa44`) và thời gian từng job vào log line cuối của PROGRESS (có thể làm cùng commit merge/tag).

## Đã kiểm tra (không có vấn đề)

**Tài liệu & phạm vi (bước 1–2, 6)**
- `git diff main...phase-8-release`: 199 file. SPEC.md chỉ đổi đúng 2 chỗ của §10: dòng scope "· demo account (Phase 8)" và AC-OPS-03 — so từng ký tự với §11 của quyết định: **giống hệt**. AC-OPS-02 không đổi. CLAUDE.md không đổi; các script mà mục Commands dùng vẫn còn (`dev`, `check`, `test:e2e`, `db:migrate`, `db:seed`, `secrets:check`).
- API.md: `DEMO_READ_ONLY` (403, cả mã redirect), `GET/POST /auth/demo`, `UserMe.isDemo`, `SourceStatus 'starting'`, `Health.commit`, klines `RATE_LIMITED` + 120/phút/IP, §3.1.3 danh sách route demo được phép, `/test/demo/*`. Khớp code (`error-codes.ts`, `user-select.ts`, `health.controller.ts`, `demo.controller.ts`, `demo-control.controller.ts`).
- DATABASE.md `users.is_demo` khớp `schema.prisma` và migration mới `20261216162345_phase8_demo` (1 lệnh `ALTER TABLE … ADD COLUMN "is_demo" BOOLEAN NOT NULL DEFAULT false`). Không migration cũ nào bị sửa; không thấy `db push`.
- Phụ thuộc mới: chỉ `helmet@^9` (được §0 cho phép). `npm audit --omit=dev`: còn 4 high dưới `prisma` 6 (`deepmerge-ts` GHSA-ggr8-5vv4-36mx, `effect` GHSA-7589-6fvf-x4pw), chỉ sửa được bằng Prisma 7 — đã ghi trong PROGRESS kèm mã advisory, đúng §4d.
- `secrets:check --all`: OK (1127 file). README không có secret; mật khẩu demo là mật khẩu công khai theo quyết định.
- Commit: 23 commit đều đúng Conventional Commits; không có "Co-Authored-By", "Generated with", không nhắc Claude/trợ lý AI (chỉ có "mock LLM" mô tả tính năng của app).

**CI (bước 3, 5e)**
- Run mới nhất `CI` 49902976408 trên `de5aa44`: success, 1 lần chạy (`check`, `e2e (1/2)`, `e2e (2/2)`); 0 annotation (không còn cảnh báo Node 20). `Mirror database image` 49902672933: success. (Run đỏ trên `cce2360`/`8eb59c0` là lỗi 429 Docker Hub, đã được giải thích và thay bằng GHCR.)
- `checkout@v7`, `setup-node@v7`, `upload-artifact@v7` = bản mới nhất (v7.0.1 / v7.2.0 / v7.0.2). e2e chạy trong `mcr.microsoft.com/playwright:v1.65.1-noble`; Postgres lấy từ GHCR; không bước nào gọi apt hay Docker Hub. Mỗi job `timeout-minutes: 30`, `workers: 1`, `retries: 0`.
- Tổng shard = toàn bộ: `playwright test --list` = 177 test; `--shard=1/2` = 89, `--shard=2/2` = 88 → 89 + 88 = 177. Không có `skip`/`fixme`/`only`.
- `npm run check`: tôi chạy được typecheck (tsc trực tiếp cho backend/frontend/e2e: OK), lint (OK), Jest 842/842, Vitest 461/461. **Không chạy được** `prisma generate` (môi trường chặn ghi/xoá trong `node_modules`), integration và e2e (không có Postgres trong môi trường review) → dựa vào CI xanh ở trên.

**AC-OPS-02, AC-OPS-03, AC-I18N-02 (bước 4)**
- TRACEABILITY: 176 AC, 176 passing; tập AC trong SPEC = tập AC trong TRACEABILITY = tập AC trong tên test Playwright. Ba ngoại lệ AC-I18N-02 liệt kê theo test id (`settings-language-vi`, `lang-toggle`, `footer-social-*`/`contact-social-*`), đúng amendment 1.
- `core/ops.spec.ts` AC-OPS-02: đăng nhập demo seed → bell 1, watchlist đúng thứ tự BTC/ETH/SOL, "Đang chạy (2)", "Đã kích hoạt (1)".
- `core/demo.spec.ts` AC-OPS-03: kiểm tra đúng từng vế của SPEC — off: không có nút, `POST /auth/demo` 404; on: một lần bấm → dữ liệu AC-OPS-02 + banner (cả dòng ngắn 390 px); tạo idea, mind, comment, like, follow, đổi tên, đổi mật khẩu qua UI → toast "Tài khoản demo không dùng được chức năng này."; email/xoá tài khoản qua API (deviation đã được chấp nhận); kiểm tra không lưu gì; 5 tin trợ lý + 5 lần screener, lần 6 → `RATE_LIMITED`; người dùng thường không bị chặn; reset khôi phục dữ liệu và xoá hội thoại + cảnh báo demo tạo ra.
- `core/i18n-sweep.spec.ts` AC-I18N-02: đổi bằng `lang-toggle`, kiểm `<html lang>`, chữ có dấu tiếng Việt trong text, `placeholder`, `title`, `aria-label`, `alt`, tiêu đề trang; khoá i18n thô ở **cả hai** ngôn ngữ; ~90 trạng thái (khách, đã đăng nhập, tài khoản trống, banner demo, nút demo); tự đọc `router.tsx` và fail nếu route chưa có trong bảng. `expect.soft` vẫn làm test fail. Không có assertion yếu.
- Assertion cũ bị đổi đều có trong PROGRESS "old → new": `errors.spec` 42 → 43; `source-status.registry.spec` `unavailable` → `starting`; `vi-text.spec`/`news-enrich.spec` thêm tham số `false` (kết quả giữ nguyên); `heroMedia.test` 768 → 1024 px; fixture `UserMe` thêm `isDemo: false`. `news.int-spec` chỉ được siết thêm (`summaryVi`, `keyPointsVi`). Không assertion nào bị nới.

**5a — Demo không bị lách**
- `DemoReadOnlyInterceptor` là `APP_INTERCEPTOR` toàn cục: mọi method ≠ GET/HEAD/OPTIONS của user `is_demo` (đọc DB) → `DEMO_READ_ONLY`, trừ handler `@DemoAllowed()`. Chạy sau guard, trước pipe/upload.
- `demo.int-spec.ts` đọc **router Express thật** (`router.stack`), so khớp toàn bộ route ghi với 4 danh sách ALLOWED/REFUSED/ADMIN/SESSIONLESS → route mới chưa phân loại làm test fail; gọi từng route REFUSED với token demo → 403 `DEMO_READ_ONLY`, đếm bảng không đổi.
- Không phiên: forgot-password trả 200 không gửi mail; reset-password bị chặn trong transaction (token không bị dùng); liên kết Google bị chặn trong service → `/login?error=DEMO_READ_ONLY`, không tạo identity. logout, refresh, `POST /auth/demo` có `@DemoAllowed`. Socket.IO chỉ có 4 sự kiện subscribe/unsubscribe (không ghi).
- Giới hạn 5/ngày: `tryIncrement` là một lệnh `INSERT … ON CONFLICT … WHERE calls + n <= budget` (nguyên tử), trả lại khi thất bại; đếm ở `source_call_counters` riêng, nên xoá hội thoại không lấy lại lượt (có test).

**5b — Reset demo**
- Mọi `deleteMany`/`create` lọc theo `userId` của demo; test chứng minh dữ liệu user khác giữ nguyên. Hash argon2 và giá ticker đọc **trước** transaction; `$transaction(…, { maxWait: 10_000, timeout: 30_000 })`. `DEMO_ACCOUNT=off`: `start()`/cron không làm gì, `POST /auth/demo` → 404 (có test). Mật khẩu demo không có trong `frontend/src`, không có trong `frontend/dist` cục bộ; CI có bước grep `frontend/dist`.

**5c — IP thật sau proxy Railway**
- `TRUST_PROXY_HOPS > 0`: `trust proxy` + middleware lấy `X-Real-IP` hợp lệ làm `req.ip`; `= 0`: bỏ qua cả hai header. Mọi giới hạn theo IP (login/register/Google start/`POST /auth/demo` cùng bucket `auth`, email, klines) dùng `req.ip`; tìm kiếm AI giới hạn theo user id. `client-ip.int-spec.ts`: 2 IP khác nhau (qua X-Forwarded-For và qua X-Real-IP) → 2 bucket; X-Real-IP giả mạo X-Forwarded-For không mở bucket mới; `security.int-spec.ts`: hops 0 → header bị bỏ qua. Tài liệu chính thức của Railway (Specs & Limits) ghi `X-Real-IP` là IP client do edge đặt.

**5d — CSP, cookie, endpoint test**
- CSP liệt kê đúng những gì app tải (frontend không gọi host ngoài; nút Google là thẻ `<a href=…/auth/google/start>` → GET điều hướng, không phải form POST; video hero ở `/media`; ảnh báo `https:`). `index.html` không có script inline. e2e và script chụp ảnh chạy dưới CSP.
- `production.int-spec.ts` (NODE_ENV=production, `COOKIE_SECURE=false`): cookie refresh `Secure; HttpOnly; SameSite=Lax`, có HSTS + `upgrade-insecure-requests`; `/test/reset`, `/test/demo/*` → 404; bật `ENABLE_TEST_ENDPOINTS` thì không khởi động được.

**5f — Flake sửa tận gốc**
- AC-ALERT-12: thêm chờ `chart-header` (URL đổi trước khi React commit trang mới) — đúng hướng "đợi trạng thái ổn định" của §7. Sweep `ecbfaec`: 104 dòng thêm đều là `expect(...).toBeVisible()` hoặc chú thích; 3 dòng xoá chỉ là checklist PROGRESS; 100 vị trí liệt kê trong PROGRESS. Không có retry/sleep/timeout dài hơn.
- PreferencesSync: `auth.store` ghi nhớ lựa chọn khi đang `loading`, gộp sau restore rồi PATCH. `PreferencesSync.test.tsx` test đầu chờ một PATCH `{locale:'en', theme:'light'}` và `i18n.language === 'en'` — với code cũ (không PATCH khi chưa `authenticated`, sau đó áp giá trị tài khoản `vi`) test này fail.

**5g — /health, tin tức**
- `APP_VERSION` đọc `package.json` gốc theo `__dirname` (`src/common` và `dist/common` cùng độ sâu) — tôi chạy thử `backend/dist`: ra `1.0.0`. `commit` = 7 ký tự đầu `RAILWAY_GIT_COMMIT_SHA` hoặc `null` (có test). Nguồn chưa chạy xong → `starting`, không ảnh hưởng `status` tổng.
- Lần thử cuối FAILED với `INVALID_RESPONSE:vi_no_diacritics` → `title_vi`, `summary_vi` NULL, key points VI rỗng (giữ key points EN — deviation đã khai); task một lần với marker `maintenance:vi-diacritics-failed-2026-12-16` (có test, không gọi LLM). Marker `[vi] ` chỉ bị bỏ qua khi provider là `mock` (enrich, translate, vi-repair).

**5h — Cổng duyệt thiết kế (2026-12-17)**
- Banner: `< 768 px` một dòng ngắn đúng câu chữ vi/en đã duyệt, `≥ 768 px` câu đầy đủ; AC-OPS-03 và AC-I18N-02 kiểm dòng ngắn ở 390×844. Không "(n)" khi đang tải hoặc lỗi (`countTabs.test.tsx` + `load-errors.spec.ts` kiểm "Tất cả" không có số). Màu sáng mới `#086C5E` / `#B42828` / `#B35309` có trong `tokens.css` và ARCHITECTURE §11.2, `contrast.test.ts` tính tỉ lệ. Ảnh `05/11/13 -v2` và `docs/screenshots/mobile-chart.png` khớp (thanh công cụ 2 hàng, dòng demo ngắn, lỗi + "Thử lại").

**5i — README**: có URL thật, tài khoản demo + giới hạn + đặt lại 07:00 (00:00 UTC) + giới hạn 5/ngày dùng chung, cách chạy, kiến trúc, nguồn dữ liệu, giấy phép icon (Simple Icons CC0, Bootstrap Icons MIT), bản tóm tắt tiếng Anh.

**Bước 7 — Bản thật (v0.7.6.1)**
- `GET /api/v1/health` (mở bằng trình duyệt vì proxy của shell chặn railway.app): `status: "ok"`, `db: "up"`, Binance connected. Đáng chú ý: `"version": "0.0.0"` và chưa có `commit` — đúng lỗi mà §5 của Phase 8 sửa.
- `POST /api/v1/test/reset`: **chưa kiểm được** — lệnh gửi POST tới bản thật bị một bộ kiểm tra an toàn tự động chặn. Nếu bạn muốn, hãy nhắn lại đúng việc này ("gửi POST /api/v1/test/reset tới bản thật để xác nhận 404"). `production.int-spec.ts` đã chứng minh hành vi này bằng test.

**Bước 8 — Các điểm khác tài liệu builder đã khai**
- AC-OPS-03 không có tính năng đổi email/xoá tài khoản → test `PATCH /users/me {email}` = `DEMO_READ_ONLY`, `DELETE /users/me` = 404: được amendment 1 chấp nhận. ✔
- Tên hiển thị "Demo": amendment 5. ✔
- Giữ key points tiếng Anh khi xoá trường VI: đúng ý §6 (chỉ trường VI không dấu bị xoá). ✔
- Banner ngắn / không "(n)": cổng duyệt 2026-12-17. ✔
- `load-errors.spec` không có mã AC: test bổ sung cho §3, không thay test AC nào. ✔
- 4 high `npm audit` dưới Prisma 6: §4d cho phép không nâng major, đã ghi mã advisory. ✔
- Smoke với `LLM_PROVIDER=off`, `JOBS_ENABLED=false`; `npm run check` chạy theo 5 phần: chấp nhận được, CI xanh bù lại. ✔
- Mirror DB sang GHCR (quyết định của coordinator, không có file quyết định riêng): hợp lý, chỉ còn Minor 1–2. ✔

## Tóm tắt cho chủ dự án
- Phase 8 **ĐẠT (PASS)**: không có lỗi nghiêm trọng; CI của commit cuối `de5aa44` xanh, đủ 176/176 tiêu chí, 177 test e2e chạy đúng một lần trên 2 phần.
- Tài khoản demo an toàn: mọi thao tác ghi bị chặn mặc định, có test tự liệt kê toàn bộ route; reset chỉ đụng dữ liệu của demo.
- Còn 4 lỗi nhỏ về tài liệu/CI (ghi rõ workflow sao chép database, chỉ cho nó chạy trên `main`, bỏ hướng dẫn seed trên bản thật, ghi lần chạy CI cuối) — sửa sau merge cũng được.
- Bản thật hiện tại vẫn chạy tốt (`status ok`, `db up`); sau merge nhớ sao lưu database trước, rồi bật `DEMO_ACCOUNT=on` theo hướng dẫn của coordinator.
