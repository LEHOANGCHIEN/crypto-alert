# Recheck — Phase 7c "Symbol page" (nhánh `phase-7c-symbol`)

Ngày: 2026-12-01 · Người review: reviewer độc lập (chỉ đọc) · Diff kiểm tra: `33eee13..091eb2b` (8 commit, 21 file)
Nguồn chuẩn: `reviews/phase-7c-review.md` + `reviews/phase-7c-review.decision.md`.

## VERDICT: PASS

Không còn lỗi Blocker/Major. 8 mục cần sửa đã sửa đúng phán quyết, mục 7 được chấp nhận, mục 9 để lại cho bước Merge (theo yêu cầu).

## Từng mục

| # | Kết quả | Ghi chú |
|---|---|---|
| 1 (Major) | **fixed** | `getFundingHistory` gọi `/fapi/v1/fundingRate` với `startTime` = 00:00 UTC của (hôm nay − days + 1) và `limit=1000` (`fundingWindowStart`, `FUNDING_LIMIT`). `parseFundingHistory(body, {windowStartMs, limit})` bỏ ngày bắt đầu trước `startTime` và bỏ ngày cuối khi response bị cắt ở `limit` → chỉ ghi ngày được phủ trọn. Unit test: 3/6/24 lần/ngày cho trung bình đúng, cửa sổ bắt đầu giữa ngày không ghi ngày đó, response đầy bỏ ngày cuối, provider gửi `startTime` + `limit=1000`. Mock: `fixtures/derivatives-history.json` cho ETHUSDT chu kỳ 4h; AC-SYM-05 kiểm tra 30 ngày của ETHUSDT bằng giá trị test tự tính từ quy tắc fixture (±1e-9) — với code cũ test này sẽ đỏ (chỉ ~15 ngày, trung bình lệch 0.00003). Kiểm tra BTCUSDT giữ nguyên. (Ngày hôm nay vẫn được ghi với các lần funding đã có, như trước; lần chạy hằng ngày sau ghi đè bằng ngày đầy đủ — không bao giờ ghi ngày thiếu lên ngày đầy đủ.) |
| 2 | **fixed** | API.md §3.13 đúng nguyên văn câu của phán quyết. |
| 3 | **fixed** | SPEC AC-SCR-04: chỉ `limit=365` → `limit=1000`. |
| 4 | **fixed** | DATABASE.md §3: 4 trường quan hệ khớp `schema.prisma` (`onDelete: Cascade`). |
| 5 | **fixed** | (a) AC-COIN-04 tự tính max high / min low từ `/market/klines?interval=1d&limit=365`, so với API **và** trang (trước: chỉ trang = API). (b) AC-COIN-01: khách bấm "Tạo cảnh báo" → `/login` → đăng nhập demo → URL trở về `/symbols/BTCUSDT` (app không mở lại hộp thoại → kiểm tra trang, đúng nhánh "otherwise" của phán quyết). Cả hai test chặt hơn trước, không assertion nào bị bỏ. |
| 6 | **fixed** | Mọi lần thử được đếm **trước** khi gọi bằng `tryIncrement('coingecko:coin-profiles', ngày UTC, 25)` trong `source_call_counters` (bền qua restart); lỗi không phải 404 dừng job tới hết ngày UTC (`haltedDay`); coin lỗi xuống cuối hàng đợi (`failedAt`, trong bộ nhớ). Unit test: 3 lỗi → đếm 3, không gọi thêm; thành công dừng ở 25. Ghi chú nhỏ (không chặn): DATA-SOURCES.md §1.1 dòng `coin-profiles` vẫn ghi "daily cap (rows with `updated_at` today)" và DATABASE.md `source_call_counters.source` chỉ nêu `coingecko` — có thể cập nhật trong commit log của bước Merge. |
| 7 | **accepted** | Theo phán quyết, không sửa lịch sử. |
| 8 | **fixed** | (a) SPEC AC-SITE-02: chỉ xóa "until 7c". (b) CONTEXT.md: `['symbol-page', symbol, 'technicals', interval]`. |
| 9 | **bỏ qua** | Làm ở bước Merge (cần bản live 7c). |

**SPEC.md:** đúng 2 dòng thay đổi (AC-SITE-02, AC-SCR-04), không gì khác. **Thay đổi ngoài phạm vi:** chỉ có `SourcesModule` export thêm `PrismaCallCounterStore` (cần cho #6) và 2 sửa flaky test do chủ dự án yêu cầu (bên dưới).

## Hai sửa flaky test (chủ dự án yêu cầu)
- **AC-SRC-01 — đạt, sửa gốc.** Test đọc `global-cap` khi catalog chưa tải (đọc được "—"). Nay chờ `not.toHaveText('—')` (component hiển thị "—" khi chưa có dữ liệu) rồi mới đọc; các assertion sau giữ nguyên và thực ra chặt hơn (không còn so "—" với "—"). Không thêm retry, sleep hay timeout.
- **AC-NOTIF-05 — đạt, sửa gốc trong app.** `dropStaleFetch` hủy (`cancelQueries`) các lần tải `['notifications']` đang bay khi danh sách đã có, gọi ở `onMutate` của mark-read / mark-all-read và trước khi áp `notification:new` / `notification:read` từ socket (server phát `notification:read` sau khi ghi DB). Test e2e AC-NOTIF-05 không đổi; thêm Vitest `dropStaleFetch.test.ts` mô phỏng đúng race. Không có retry, sleep hay tăng timeout; `playwright.config` không đổi.

## CI và chạy thử
- **CI:** run `46683567538` cho đúng commit `091eb2b` (HEAD) — `success`, **attempt 1** (không chạy lại thủ công), job `check` mọi bước xanh. (Run trước cho `40b4863` là attempt 3 — chính là lý do của 2 sửa flaky ở trên.)
- **Trên máy:** typecheck BE (`tsc -p tsconfig.check.json`, không chạy `prisma generate` vì schema không đổi), FE, e2e — đạt; `npm run lint` — đạt; unit BE 32 suite / 242 test — đạt; unit FE 26 file / 183 test — đạt; `secrets:check` OK. Integration và Playwright: máy review không có Docker/Postgres → dựa vào CI (xanh). Working tree vẫn sạch sau khi chạy.

## Commit & bí mật
- 8 commit đều theo Conventional Commits; không có "Co-Authored-By", "Generated with", Claude hay AI. (`091eb2b` gộp hai type trong một tiêu đề `fix(frontend): …; test(e2e): …` — vẫn hợp lệ cú pháp, không chặn.)
- `git log -p 33eee13..HEAD | grep "CG-"`: chỉ khớp chữ "CG-" trong nội dung file review/decision (lệnh hướng dẫn), không có chuỗi key nào (`CG-[A-Za-z0-9]{6,}` rỗng). Không có `.env` hay `AGENTS.md` trong diff.

## Tóm tắt cho chủ dự án
- Lỗi quan trọng về biểu đồ funding 30 ngày đã được sửa đúng cách: giờ lấy dữ liệu theo thời gian nên các đồng tính phí 6 hoặc 24 lần/ngày không còn thiếu ngày hay sai trung bình, và có test kiểm chứng.
- Các lỗi nhỏ (tài liệu, hai test lỏng, job thông tin dự án gọi CoinGecko quá nhiều khi lỗi) đều đã sửa; hai test hay "lúc xanh lúc đỏ" được sửa tận gốc, không dùng mẹo chạy lại. CI xanh ngay lần đầu.
- Kết luận: **PASS** — có thể chạy bước Merge (bước đó còn phải làm mục 9: so số liệu thị trường với CoinGecko trên bản live).
