# Phase 7f Review — AI assistant (branch `phase-7f-assistant`)

Người review: phiên review độc lập, chỉ đọc · 2026-12-06 · commit cuối `540284d` · nguồn sự thật: `reviews/phase-7f-assistant.decision.md` (bản trong repo, đã có thay đổi "Không lọc chính xác được: …" của chủ dự án ngày 2026-12-05)

VERDICT: **FAIL**

Có 1 lỗi Major (thiếu các phần tài liệu mà decision §11 bắt buộc) và 8 lỗi Minor. Phần code, test, CI và bảo mật đều đạt; lỗi Major chỉ nằm ở tài liệu và sửa nhanh được.

## Đã kiểm tra

| Mục | Kết quả |
|---|---|
| Working tree | Sạch, đang ở `phase-7f-assistant`, HEAD = `origin/phase-7f-assistant` = `540284d`. Tôi không đổi nhánh, không commit, chỉ tạo file này. |
| Diff `main...phase-7f-assistant` | 143 file, 17 commit. 1 migration mới `20261205094226_phase7f_assistant` (đúng decision §1: enum, 3 bảng, 2 index, 2 FK CASCADE); không sửa migration cũ; không có `db push`. |
| SPEC.md | AC-ASST-01…07 giống **từng chữ** decision §12 (so bằng script). Sửa khác: tiêu đề F19, route `/assistant` ở §3, một câu thêm vào AC-UI-09 (câu này đã ghi trong PLAN-7f §3 như decision §11 yêu cầu). AC-UI-11 và AC-SCR-02 không sửa (có lý do trong plan). Chữ "Không lọc chính xác được: …" đúng thay đổi của chủ dự án ghi trong PROGRESS. Không có sửa nào làm AC dễ qua hơn. |
| CLAUDE.md | Chỉ đổi dòng MUST NOT "Call the LLM from a page view", đúng câu chữ decision §11. |
| CI | `gh run list --branch phase-7f-assistant`: run `47540037300` cho `540284d` (commit cuối) **success**, mọi bước xanh, gồm bước mới "Assistant eval (mock)" (40/40, 100 %, 80 request mock) và e2e **173 passed**. Run của `ca1fbd0` cũng xanh. Run của `bebe043` đỏ (AC-NEWS-07), đã được sửa ở `ca1fbd0`. |
| `npm run check` | Tôi chạy trên máy của bạn: typecheck frontend + e2e qua; backend `tsc -p tsconfig.check.json` qua (bỏ `prisma generate` để không ghi đè client). Lint 3 workspace qua. Jest unit **826/826**, Vitest qua. **Integration và Playwright không chạy được**: máy ảo của tôi không kết nối được tới Postgres (`localhost:5432` bị từ chối). Hai phần này tôi dựa vào CI: integration 351/351, Playwright 173/173 trên commit cuối. |
| Script `package.json` | `ai:eval` = `nest build && dotenv -e ../.env -- node dist/cli/assistant-eval.js`; npm nối các tham số vào cuối lệnh, nên `npm run ai:eval -w backend -- --provider mock --out …` đúng cú pháp (CI chạy đúng lệnh này và xanh). Các script khác mà CLAUDE.md "Commands" dùng không đổi trong phase. |
| Dependency | Không thêm dependency nào (`package.json`/`package-lock.json` không đổi ngoài script `ai:eval`). Gemini vẫn dùng `fetch`; parser câu trả lời là code của mình. |
| AC → test | Mỗi AC-ASST-01…07 có đúng 1 test Playwright tên bắt đầu bằng ID, trong `e2e/tests/assistant/`; không có `skip`/`only`/`fixme`, không có sleep. Các test kiểm tra thật nội dung SPEC (riêng AC-ASST-01 hở một chút, xem Issue 7). TRACEABILITY: 175 AC (đúng bằng số AC trong SPEC, cùng danh sách ID), 173 passing, 2 pending của Phase 8. |
| Test cũ đổi assertion | Đúng danh sách decision §13 + `dailyBudget` 1060 → 1220 / 861 → 1021 (chủ dự án đã duyệt ở plan §21g) + FAQ 5 → 6. Không có assertion nào bị nới lỏng. |
| API.md | §1.2 (5 mã mới, `AI_UNAVAILABLE`/`AI_BUDGET_EXHAUSTED` mở rộng), §2 kiểu, §3.8 test endpoints + câu reset, §3.12 parse, §3.16 Assistant — khớp code (route, field, mã lỗi, thứ tự kiểm tra). `vi.json` và `en.json` có bộ key giống hệt nhau, đủ 5 mã lỗi mới. |
| DATABASE.md ↔ `schema.prisma` | Model mới giống nhau; khác biệt duy nhất (`CoinCatalog` index) có từ trước. Một chỗ ghi sai tên enum (Issue 6). |
| Secrets | `secrets:check --all` OK (1064 file); không có file `.env` nào trong diff, chỉ `.env.example`. |
| Commit | Conventional Commits; không có `Co-Authored-By`, `Generated with`, không nhắc Claude. Chữ "AI"/"ai" chỉ là tên module/tính năng (`feat(ai)`, `AI.md`), giống tiền lệ 7d/7e. Tác giả là git identity của chủ dự án. |
| App live (v0.7.5.4) | `GET /api/v1/health` → `status: ok`, **`db: up`** ✔ (`llm.dailyBudget` 1060 = bản cũ, đúng vì chưa merge). `POST /api/v1/test/reset` → **404** `NOT_FOUND` ✔ (gửi từ built-in browser vì proxy của shell chặn `railway.app`). |

### Decision §14 — kiểm tra từng mục

| Mục | Kết quả |
|---|---|
| Không gửi dữ liệu tài khoản cho LLM | Context = system prompt + dòng locale + "Now: … The user is viewing X" (chỉ khi X là cặp có thật) + 10 tin nhắn gần nhất dạng text + câu hỏi mới. `ToolContext.userId` chỉ dùng trong server để đếm cảnh báo. AC-ASST-02 kiểm payload không có email, username, display name, `"userId"`. Ngoại lệ: số `activeAlerts` trong kết quả `draft_alert` (Issue 3). |
| Mọi con số | Prompt quy tắc 1 + quy tắc locale; metric "grounded numbers" có trong eval (định nghĩa hơi rộng hơn decision, Issue 9). |
| Ghi dữ liệu chỉ qua confirm-alert | `confirm`: một transaction, `SELECT … FOR UPDATE OF m` có điều kiện `c.user_id = $user` và `role = 'ASSISTANT'`, kiểm `pending`, validate `CreateAlertDto`, rồi `AlertsService.insert(tx, …)` — cùng hàm `check` + insert mà `POST /alerts` dùng (`create()` = `insert(prisma)` + `index`); `index()` (AlertWorker) gọi sau commit. Lỗi → rollback, thẻ vẫn `pending`. Integration test có 2 confirm cùng lúc → 1 × 201, 1 × `ACTION_ALREADY_DONE`, đúng 1 cảnh báo. ✔ |
| `PRICE_NOT_IN_MESSAGE` + bộ đọc số | `common/number-parse.ts`: token không dính chữ/số hai bên; hậu tố dùng lookahead Unicode `(?![\p{L}\p{N}])` (không phải `\b`), nên "55 trước/mét/trên" = 55; "1.2m" = 1.200.000; mọi cách đọc vi/en đều được chấp nhận; so sánh tương đối 1e-8; chỉ so với **tin nhắn mới nhất**. Unit test có đủ các ca của plan §10. ✔ |
| Kiểm tham số trước khi chạy tool, cắt 8.000 ký tự | zod `.strict()` cho cả 9 tool, sai → `INVALID_ARGS`, không chạy gì. `capResult` bỏ phần tử cuối của danh sách dài nhất đến khi ≤ 8.000, không cắt chuỗi. ✔ (Issue 4, 5 là chi tiết nhỏ.) |
| Giới hạn vòng/tool/thời gian | 4 request, 8 lần chạy tool, 120 s; request thứ 4 vẫn gọi tool → `AI_UNAVAILABLE`; hạn chót kiểm trước mỗi vòng, trong hàng đợi và trong timeout của Gemini (`min(60 s, deadline − now)`). Có unit test. ✔ |
| Không lưu gì khi lỗi | Tin nhắn người dùng + câu trả lời chỉ được ghi trong 1 transaction sau khi trả lời thành công; AC-ASST-07 kiểm 0 dòng sau OFF, budget 1, `[[loop]]`. ✔ |
| Trích dẫn chỉ từ `search_news` của lượt này | `postProcess` chỉ đổi `[[news:id]]` có trong `newsIds` của lượt; `[n]` do model tự viết đổi thành `(n)`; marker khác bị bỏ. AC-ASST-03 kiểm `[[bad-citation]]`. ✔ |
| Hiển thị dạng text | Không có `dangerouslySetInnerHTML`/`innerHTML`; `AnswerText` chỉ tạo `p/ul/ol/li/strong/Link` và text node; server bỏ `<` `>`. AC-ASST-03/06 kiểm không có `img`/`b`. ✔ |
| Budget theo vòng, budget 0, giới hạn người dùng, khoá busy, hàng đợi ưu tiên | Mỗi vòng giữ 1 đơn vị `llm:assistant` trước khi vào hàng đợi; budget 0 → `ASSISTANT_OFF`; 30/ngày (đếm tin nhắn đã lưu, `Retry-After` tới nửa đêm UTC), 6/phút, 1 tin nhắn đang xử lý/người; `screener-parse` 20/giờ, cache hit không tính. `MinIntervalQueue` 2 làn, `high` (assistant, screener-nl) đi trước job, không chạy song song. Có unit test. ✔ |
| 0 lệnh gọi AI khi xem trang | `GET /assistant/status`, danh sách, cuộc trò chuyện và `/screener` không gọi AI. ✔ |
| Mock chỉ trong CI | `env.ts` cấm `LLM_PROVIDER=mock` khi `NODE_ENV=production`; test endpoint chỉ được nạp khi `testEndpointsEnabled`. ✔ |
| `thoughtSignature` | Provider trả `parts` nguyên vẹn; loop đẩy `{role:'model', parts}` không đổi; `functionResponse` mang lại `id`. `gemini.provider.spec` kiểm chữ ký và key lạ đi qua nguyên vẹn. ✔ |
| Từ vựng screener 2 phía | Cùng fixture `screener/fixtures/screener-vocabulary.json` được Jest và Vitest đọc: giá trị, rating, sort id, ngưỡng thanh khoản, kết quả lọc, thứ tự sort, path URL. ✔ |
| Eval runner | `--provider mock` từ chối nếu không phải `NODE_ENV=test` + mọi provider mock + test endpoints + DB có tên kết thúc `_test` (nên không thể xoá DB dev). `--provider gemini` bắt buộc `--max-requests`, chỉ nâng 3 budget trong `process.env` của chính tiến trình đó, đặt `ENABLE_TEST_ENDPOINTS=false`. ✔ |
| Commit `ca1fbd0` (`useLoginFirst`) | Sửa đúng nguyên nhân của AC-NEWS-07; 3 Vitest mới. Có tác dụng phụ nhỏ và chưa áp cho nút "Trợ lý AI" (Issue 8). |
| Commit `98bf021` (design gate) | Đúng 5 sửa a–e + giữ nháp theo cuộc trò chuyện; mock đổi "Mình" → "Tôi"; prompt test cập nhật; có `designGate.test.tsx`. Không ảnh hưởng gì ngoài trợ lý. ✔ |
| Ảnh chụp vs mockup 12 | Đã xem 01, 02a, 02b, 03, 04, 05, 06, 07 trong `assistant-preview/`: dock 440 px bên phải, tiêu đề "Trợ lý AI · Gemini", chip tool, câu trả lời không bong bóng, bong bóng người dùng bên phải, thẻ xác nhận cảnh báo, meta line — đúng bố cục mockup. Thẻ lọc coin thiếu cột RSI (Issue 2). |

## Issues

**1. MAJOR — Thiếu các sửa tài liệu bắt buộc của decision §11 (`docs/ARCHITECTURE.md` §11.1 + §12, `docs/DATA-SOURCES.md` §3f)**
- `docs/ARCHITECTURE.md` §12: không có **ADR-23** (decision §11 ghi rõ nội dung: "Assistant = Gemini function calling over our own read-only tools + one draft tool; writes only by a user click; no streaming; conversations stored ≤ 50 per user"). Bảng chỉ đến ADR-22 (dòng 501).
- `docs/ARCHITECTURE.md` §11.1 (decision §11 "§11/§12 pages + dock"): không có dòng `/assistant` và dock; dòng "Site header" (dòng 401) không có nút "Trợ lý AI"; dòng `/screener` (dòng 415) vẫn ghi "No AI bar yet" — nay đã sai vì ô "Mô tả bộ lọc bằng lời" đã có.
- `docs/DATA-SOURCES.md` §3f (decision §11 "Gemini: assistant + screener-nl budgets, what is sent") không đổi gì: dòng "Our budgets" (159) thiếu 120 (assistant) + 40 (screener-nl); dòng "What is sent" (160) và "Free-tier data use" (161) không nhắc câu hỏi, 10 tin nhắn gần nhất, kết quả tool và mô tả bộ lọc. Hai file này mâu thuẫn với AI.md §3/§7 và `.env.example`.
- Nói đơn giản: tài liệu chính của dự án (dùng cho báo cáo đồ án) đang nói sai về những gì được gửi tới Google Gemini và thiếu quyết định kiến trúc của trợ lý AI.
- Cách sửa: thêm ADR-23 (2026-12-05, câu của decision §11, lý do "explicit actions only, no account data, free-tier quota", hệ quả "4 rounds/8 tools/120 s, budgets 120 + 40, details docs/AI.md §5d–§5e"); thêm dòng §11.1 cho `/assistant` (cột trái danh sách cuộc trò chuyện, bên phải chat; < 768 px danh sách là drawer) và dock (440 px đè lên trang, < 768 px toàn màn hình); thêm nút "Trợ lý AI" vào dòng Site header; thay "No AI bar yet" bằng ô mô tả bộ lọc (AC-ASST-05). DATA-SOURCES §3f: budget thêm "+ 120 (assistant rounds) + 40 (screener-nl) text requests"; "What is sent" thêm câu hỏi, ≤ 10 tin nhắn gần nhất, kết quả tool (dữ liệu thị trường + tin đã lưu), mô tả bộ lọc screener, và ngoại lệ `activeAlerts` (tuỳ Issue 3); "Free-tier data use" thêm trợ lý và ô lọc. Ghi các sửa vào dòng log PROGRESS.

**2. MINOR — `frontend/src/features/assistant/ScreenCard.tsx` dòng 27–50: thẻ lọc coin thiếu cột RSI**
- Decision §6: bảng gọn có "coin, price, 24h %, market cap, RSI". Thẻ chỉ có coin, giá, 24h %, vốn hoá (dữ liệu `rsi14` đã có trong `ScreenRow`). Ảnh 03 mà chủ dự án đã duyệt cũng không có RSI.
- Nói đơn giản: khi lọc "RSI dưới 30", người dùng không thấy cột RSI để tự kiểm tra kết quả.
- Cách sửa: thêm cột RSI (`r.rsi14` làm tròn 1–2 số lẻ, "—" khi null, font mono, cùng kiểu ẩn ở < 480 px nếu cần) — hoặc điều phối viên ghi vào decision rằng chủ dự án chấp nhận bỏ cột này.

**3. MINOR — `backend/src/modules/assistant/tools/assistant-tools.service.ts` dòng 256: số cảnh báo đang hoạt động của người dùng được gửi cho Gemini**
- Kết quả `draft_alert` gửi về model có `activeAlerts` và `limit`. Decision §5 có liệt kê 2 trường này, nhưng decision §0/§14 và trang `/legal/privacy` (p9: "Dữ liệu tài khoản (… cảnh báo …) không bao giờ được gửi") nói không gửi dữ liệu tài khoản. AI.md §7 đã ghi đây là ngoại lệ. Thẻ xác nhận tự lấy số này từ server, nên model không cần nó.
- Nói đơn giản: một con số nhỏ về tài khoản (bạn đang có bao nhiêu cảnh báo) đi tới Google, trái với lời hứa trên trang quyền riêng tư.
- Cách sửa (đề xuất): bỏ `activeAlerts` và `limit` khỏi `response` (vẫn giữ trong code để kiểm `ALERT_LIMIT_REACHED`), sửa AI.md §7 bỏ câu ngoại lệ. Nếu điều phối viên muốn giữ, thì sửa p9 (vi + en) cho đúng.

**4. MINOR — `assistant-tools.service.ts` dòng 80–82 + `frontend/src/features/assistant/lib/toolLabel.ts` dòng 16: tham số không hợp lệ được lưu và hiển thị nguyên văn**
- Khi tham số sai (`INVALID_ARGS`/`UNKNOWN_TOOL`), `fail(name, raw, …)` lưu nguyên tham số do model viết vào `tool_calls` (decision §1 và API §2: "args as validated"), và chip tool chèn `symbol`/`symbols` vào nhãn. Hiển thị vẫn là text (không có lỗ XSS), nhưng chip có thể chứa chữ tuỳ ý do model viết, và JSON lưu không giới hạn độ dài.
- Nói đơn giản: khi AI gọi công cụ sai, nhãn nhỏ dưới câu trả lời có thể hiện chữ lạ do AI tự đặt.
- Cách sửa: với `INVALID_ARGS`/`UNKNOWN_TOOL` lưu `args: {}` (hoặc chỉ các khoá đã hợp lệ), để chip hiện nhãn chung của tool kèm ✕.

**5. MINOR — `assistant-tools.service.ts` dòng 86 và 244: `newsIds` lấy trước khi cắt 8.000 ký tự**
- `newsIds` được tính từ toàn bộ danh sách bài, còn `response` gửi cho model đã qua `capResult`. Nếu bị cắt, id của bài bị bỏ vẫn được coi là trích dẫn hợp lệ dù model chưa thấy bài đó.
- Nói đơn giản: trong trường hợp hiếm, câu trả lời có thể trích một bài báo mà AI không được đọc.
- Cách sửa: tính `newsIds` từ `response.articles` sau `capResult` (trong `run`), có unit test với 5 bài dài.

**6. MINOR — `docs/DATABASE.md` dòng 325: tên enum sai**
- Bảng ghi `role` kiểu `assistant_role`, nhưng migration tạo `"AssistantRole"` (schema không có `@@map`, khác quy ước `user_role`, `alert_condition` của các enum cũ).
- Nói đơn giản: tài liệu ghi tên kiểu dữ liệu khác với cơ sở dữ liệu thật.
- Cách sửa: sửa chữ trong DATABASE.md thành `"AssistantRole"` (không sửa migration đã áp dụng).

**7. MINOR — `e2e/tests/assistant/access.spec.ts` dòng 36, 56, 119: "0 lệnh gọi AI" chỉ kiểm bộ đếm `assistant`**
- AC-ASST-01: "opening the dock, `/assistant` and the lists adds zero AI calls". Test chỉ so `counts.assistant`, không so `embed`, `screener-nl` và các task khác.
- Nói đơn giản: nếu sau này trang trợ lý vô tình gọi AI theo đường khác (ví dụ embedding), test này không phát hiện được.
- Cách sửa: lấy cả object `counts` của `GET /test/ai/calls` trước và sau các bước xem trang, `expect(after).toEqual(before)` (như AC-AI-01), giữ thêm kiểm `assistant`.

**8. MINOR — Tác dụng phụ của `ca1fbd0` (`frontend/src/features/community/useLoginFirst.ts`) và chỗ chưa sửa cùng lỗi**
- (a) `AssistantButton.tsx` dòng 23 và `ScreenerNlField.tsx` dòng 19 vẫn coi trạng thái `loading` là khách: người đã đăng nhập bấm "Trợ lý AI" ngay sau khi tải lại trang sẽ bị chuyển sang `/login` (đúng lỗi mà `ca1fbd0` sửa cho Thích/Theo dõi/Dịch). (b) Bấm nhiều lần trong lúc khôi phục phiên sẽ xếp hàng nhiều hành động; sau khi khôi phục, tất cả cùng chạy (ví dụ 2 lần `POST /news/:id/translate`). (c) Không huỷ `subscribe` khi component bị gỡ, nên hành động có thể chạy sau khi người dùng đã rời trang.
- Nói đơn giản: bản sửa đúng hướng, nhưng nút trợ lý chưa được sửa giống vậy, và bấm nhiều lần lúc trang đang tải có thể làm một việc nhiều lần.
- Cách sửa: trong `useLoginFirst` chỉ giữ 1 hành động đang chờ (bấm lần sau thay lần trước), huỷ đăng ký trong cleanup của `useEffect`; dùng cùng hook cho `AssistantButton`; Vitest cho "2 lần bấm khi đang tải → 1 hành động".

**9. MINOR — Định nghĩa "grounded numbers" rộng hơn decision §10 (`backend/src/modules/assistant/eval/eval-metrics.ts` dòng 189, 203; `docs/AI.md` dòng 300)**
- Decision: số khớp "a tool result or the user's message". Code còn coi là có nguồn: các phần của ngày/giờ hiện tại (UTC và UTC+7) và bỏ qua dấu âm/dương. Header báo cáo eval có ghi, nhưng AI.md §8 (nơi số liệu được đưa vào báo cáo đồ án) không ghi. Không làm sai CI (mock 100 %), chỉ làm con số 81,9 % hơi dễ hơn định nghĩa.
- Nói đơn giản: cách chấm "số có nguồn" dễ hơn một chút so với cách đã thống nhất, và tài liệu chưa nói rõ điều đó.
- Cách sửa: ghi đúng định nghĩa vào AI.md §8 (thêm "the current date/time" và "signs ignored"), hoặc bỏ hai điểm nới này và chạy lại eval mock (không chạy lại Gemini).

## Các điểm lệch builder đã khai báo (PROGRESS log 7f + REPORT §7)

| Điểm lệch | Đánh giá |
|---|---|
| Link thẻ cảnh báo và test dùng `/alerts` thay vì `/me/alerts` | **Đúng**: app không có route `/me/alerts` (router chỉ có `/alerts`). Chữ trong decision §5 / AC-ASST-04 là lỗi đánh máy; builder không sửa SPEC là đúng luật. Đề nghị điều phối viên ghi chú trong decision (sửa SPEC chỉ khi chủ dự án cho phép). |
| AC-ASST-02 kiểm tên `tools` mà mock ghi lại thay vì `functionDeclarations` | Chấp nhận: mock ghi payload trước khi gói theo định dạng Gemini; định dạng thật (`tools: [{ functionDeclarations }]`, `toolConfig`, `thoughtSignature`) được `gemini.provider.spec` kiểm. |
| Sửa a theo khung nhìn < 480 px; nút gửi kiểu "tắt" màu xám | Chấp nhận (chủ dự án duyệt ở design gate; AC-ASST-05 kiểm 390×844 không tràn). |
| Runner gọi `AssistantService.turn`, reset qua `TestSupportController.reset()`, chạy từ `dist` | Chấp nhận: an toàn vì chế độ mock từ chối DB không có đuôi `_test` và module test chỉ nạp khi test endpoints bật. |
| Bộ đọc số riêng trong `eval-metrics.ts` (thêm tỷ/B/T/NT/M, độ chính xác hiển thị, ngày giờ) | Chấp nhận bộ đọc riêng; phần ngày giờ + bỏ dấu xem Issue 9. |
| Mock eval chạy `news-content` ×3 trước `ai-news-enrich` | Chấp nhận (giống e2e). |
| Smoke run với `JOBS_ENABLED=false` | Chấp nhận (tránh tốn lượt gọi API thật). |
| Sửa `useLoginFirst` (ngoài phạm vi trợ lý) | Chấp nhận: đúng nguyên nhân gốc, không sửa test e2e nào; xem Issue 8. |
| `dailyBudget` 1060 → 1220 / 861 → 1021; `POST /test/ai/hold`; `/test/assistant/seed`; chip "Tìm tin liên quan" không có "(5)"; `TOOL_LIMIT`; một action mỗi tin nhắn | Chấp nhận: đều nằm trong plan §21 mà chủ dự án đã duyệt, và có trong API.md/AI.md. |
| Token `--spacing-dock` thay `--width-dock` (Tailwind v4) | Chấp nhận, có trong ARCHITECTURE. |
| Header của **khách** ẩn nút "Trợ lý AI" khi header quá hẹp (390 px), drawer có mục này | Chấp nhận về giao diện (tránh tràn AC-SET-02). Câu thêm vào AC-UI-09 ("icon only below") không nói trường hợp này; đề nghị điều phối viên ghi vào decision. |

Không có khoản nào trong các điểm lệch trên làm một AC dễ qua hơn.

## Tóm tắt cho chủ dự án

1. Trợ lý AI chạy đúng và an toàn: CI xanh (173/173 test giao diện, 7 test mới AC-ASST-01…07), AI không thể tự tạo cảnh báo, giá bịa bị chặn, tin báo có lệnh lạ không làm gì được, chữ của AI và của bạn luôn hiện dạng text.
2. Kết quả là **FAIL** chỉ vì tài liệu: thiếu ADR-23 và phần trang `/assistant` trong ARCHITECTURE, và DATA-SOURCES chưa ghi những gì trợ lý gửi tới Google Gemini. Đây là sửa chữ, không phải sửa code.
3. Có 8 lỗi nhỏ: đáng làm nhất là bỏ con số "bạn đang có bao nhiêu cảnh báo" khỏi dữ liệu gửi cho Gemini, thêm cột RSI vào thẻ lọc coin, và sửa nút "Trợ lý AI" để không đẩy bạn sang trang đăng nhập ngay sau khi tải lại trang.
4. App đang chạy (bản cũ v0.7.5.4) vẫn bình thường: `/health` có `db: up`, đường test `/test/reset` trả 404.
