# Phase 7f Recheck — AI assistant (branch `phase-7f-assistant`)

Người review: phiên recheck độc lập, chỉ đọc · 2026-12-15 · diff `540284d..c15e537` (7 commit) · căn cứ: `reviews/phase-7f-review.md` + `reviews/phase-7f-review.decision.md`

VERDICT: **PASS**

Cả 9 issue đã sửa đúng như ruling, hai ruling "—" đã áp dụng, không có lỗi Blocker/Major mới. Tôi chỉ tạo file này; không đổi nhánh, không commit.

## Từng issue

| # | Kết quả | Bằng chứng |
|---|---|---|
| 1 (Major) | **fixed** | ARCHITECTURE §12 có ADR-23 (2026-12-05) đúng câu decision, lý do "explicit actions only, no account data, free-tier quota", hệ quả 4 rounds / 8 tool runs / 120 s, budgets 120 + 40, trỏ AI.md §5d–§5e. §11.1: nút "Trợ lý AI" trong Site header (+ chart header, drawer), dòng `/assistant` (danh sách trái, chat phải, drawer < 768 px), dòng dock (440 px, sheet toàn màn hình < 768 px), `/screener` thay "No AI bar yet" bằng ô "Mô tả bộ lọc bằng lời" (AC-ASST-05). DATA-SOURCES §3f: budget + 120 + 40 (khớp AI.md §3 và `.env.example` `AI_BUDGET_ASSISTANT=120`, `AI_BUDGET_SCREENER_NL=40`); "What is sent" = câu hỏi, ≤ 10 tin nhắn gần nhất, kết quả tool, mô tả screener, và câu "no account data is sent to the model at all" (khớp AI.md §7); "Free-tier data use" nhắc trợ lý và ô lọc. |
| 2 | **fixed** | `ScreenCard.tsx`: cột RSI sau 24h %, `rsi14` 1 số lẻ, "—" khi null, `font-mono`, `data-testid="assistant-screen-rsi"` ở header, không có class ẩn; cột vốn hoá vẫn ẩn < 480 px. Key `assistant.screen.rsi` = "RSI" có sẵn trong cả vi/en. AC-ASST-05 chỉ **thêm** assertion (header hiện, text "RSI", số ô RSI = số dòng; header hiện ở 390 px). Vitest mới kiểm `50,0` / `28,5` / `—`. Ảnh 08-rsi-1440 và 08-rsi-390: có cột RSI; ở 390 px bảng gọn trong thẻ (Coin, Giá, 24h %, RSI), không tràn ngang. |
| 3 | **fixed** | Kết quả `draft_alert` gửi cho model chỉ còn `{ at, ok, symbol, condition, targetPrice, currentPrice }`; `check()` vẫn chặn `ALERT_LIMIT_REACHED`. Prompt hệ thống chỉ có locale, giờ, cặp đang xem; context = 10 tin nhắn + câu hỏi; `ToolContext.userId` chỉ dùng phía server. Không còn giá trị nào lấy từ tài khoản trong payload (chỉ mã lỗi `ALERT_LIMIT_REACHED` khi đủ 20, đúng như decision §5 giữ lại). AI.md §5d và §7 bỏ câu ngoại lệ; API.md không liệt kê 2 trường này. Unit test có `not.toHaveProperty('activeAlerts' / 'limit')`. Còn sót (Minor, không ảnh hưởng verdict): `backend/CONTEXT.md` dòng 83 vẫn ghi "(the only exception is the `activeAlerts` count of a draft)" — nên xoá cụm này khi merge để builder sau không đưa lại số này vào. |
| 4 | **fixed** | `fail(name, {}, 'UNKNOWN_TOOL' / 'INVALID_ARGS')`; unit test cho cả 2 mã với args lạ → `args: {}`; `toolLabel` gộp khoảng trắng thừa, Vitest: `get_market_snapshot` + `{}` → "Lấy dữ liệu thị trường". |
| 5 | **fixed** | `newsIds` tính trong `run()` từ `response.articles` **sau** `capResult`; `searchNews` không trả `newsIds` nữa. Unit test 5 bài dài: danh sách bị cắt, `newsIds` = id đã gửi, `postProcess` bỏ `[[news:5]]`. |
| 6 | **fixed** | DATABASE.md: `role "AssistantRole"`; migration không đổi. |
| 7 | **fixed** | AC-ASST-01 lấy cả object `counts` của `GET /test/ai/calls` và `toEqual` trước/sau ở **cả hai** phần xem trang (dock và `/assistant` + danh sách); các kiểm `assistant` cũ giữ nguyên. |
| 8 | **fixed** | `useLoginFirst`: 1 hành động chờ (`cancel()` trước khi đăng ký mới), huỷ đăng ký trong cleanup `useEffect`. `AssistantButton` dùng `useLoginFirst` (không còn `navigate('/login')` riêng). `ScreenerNlField`: lúc `loading` hiện ô của người đã đăng nhập ở trạng thái disabled, không có chữ "Đăng nhập để dùng"; chỉ `guest` mới thấy link đăng nhập. Vitest: 2 lần bấm khi loading → 1 hành động (và là lần bấm sau), unmount khi loading → 0 hành động, AssistantButton loading → mở dock sau restore, không thấy `/login`; ScreenerNlField loading → disabled rồi enabled. |
| 9 | **fixed** | AI.md §8 ghi đúng quy tắc (tool result, tin nhắn người dùng, phần của ngày/giờ UTC và UTC+7, bỏ dấu); câu giống hệt trong header `docs/eval/assistant-2026-12-05-gemini.md` và trong `eval-metrics.ts` (chỉ đổi chữ, không chạy lại eval). |
| — `/me/alerts` | **fixed** | SPEC.md: diff chỉ 1 dòng, đúng token `/me/alerts` → `/alerts` trong AC-ASST-04. 7f decision: thay ở §5, bảng §12, §15; không còn `/me/alerts` nào trong repo (ngoài file review cũ và ghi chú lịch sử). Dòng "Success → { …, activeAlerts, limit }" ở decision §5 không sửa — đúng vì ruling 3 ghi là bị thay thế. |
| — Header khách 390 px | **accepted** | Đã ghi vào `frontend/CONTEXT.md`; SPEC không đổi. |

## Đã kiểm tra thêm

| Mục | Kết quả |
|---|---|
| Phạm vi diff | 27 file, tất cả thuộc các ruling (code, test, docs, review/decision, PROGRESS). Không đổi `CLAUDE.md`, `.github/`, `package.json`, `package-lock.json`, migration. Working tree sạch, HEAD = `origin/phase-7f-assistant` = `c15e537`. |
| Assertion | Không nới lỏng: e2e chỉ thêm dòng; unit `draft_alert` đổi `toEqual` theo ruling 3 và thêm kiểm chặt hơn. |
| CI | Run `47628291124` cho `c15e537` (commit cuối), attempt 1, **success**: secrets:check --all, typecheck, lint, unit, integration, "Assistant eval (mock)", build, e2e đều xanh. |
| `npm run check` trên máy bạn | secrets:check --all OK (1068 file); typecheck backend (`tsc -p tsconfig.check.json`, bỏ `prisma generate`), frontend, e2e qua; lint 3 workspace qua; Jest **828/828**; Vitest **352/352**. Integration và Playwright không chạy được (Postgres `localhost:5432` từ chối kết nối) → dựa vào CI ở trên. |
| Commit | 7 commit Conventional Commits, tác giả là git identity của chủ dự án, không có `Co-Authored-By`, `Generated with`, không nhắc Claude. Chữ "AI" chỉ là tên tính năng ("AI counter"). |

## Tóm tắt cho chủ dự án

1. Kết quả **PASS**: cả 9 lỗi của lần review trước đã được sửa đúng như quyết định, CI xanh trên commit cuối, test trên máy bạn (828 + 352) đều qua.
2. Trợ lý AI giờ không gửi bất kỳ con số nào về tài khoản của bạn cho Google; thẻ lọc coin có cột RSI; nút "Trợ lý AI" không còn đẩy bạn sang trang đăng nhập khi vừa tải lại trang.
3. Còn một chữ nhỏ cần xoá khi merge: `backend/CONTEXT.md` vẫn nói số cảnh báo là "ngoại lệ" — không ảnh hưởng app, chỉ để tài liệu nhất quán.
