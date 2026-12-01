# Review — Phase 7c "Symbol page" (nhánh `phase-7c-symbol`)

Ngày: 2026-11-30 · Người review: reviewer độc lập (chỉ đọc) · Commit cuối: `33eee13` · So với `main` (`74cc955`): 16 commit, 139 file
Nguồn chuẩn: `reviews/phase-7c-symbol.decision.md` (+ SPEC/API/DATABASE đã sửa theo §3 của decision).

## VERDICT: FAIL

Lý do duy nhất: 1 lỗi **Major** (#1 — lịch sử funding rate sai với các hợp đồng có chu kỳ funding 4h/1h). Mọi phần còn lại đạt; các mục Minor không chặn merge.

---

## Đã kiểm tra (đạt)

- **CI:** run `46314348200` cho đúng commit `33eee13` — `success` (migrate test DB, secrets, typecheck, lint, unit, integration, build, Playwright đều xanh). Run trước (`e0bfc8e`) xanh, run `a173700` bị cancel do commit mới đẩy lên — bình thường.
- **`npm run check` trên máy:** môi trường review không có Docker/Postgres và không được xóa file, nên tôi chạy từng phần: typecheck FE + e2e đạt; typecheck BE đạt khi chạy `tsc -p tsconfig.check.json` trực tiếp (bước `prisma generate` bị chặn vì không được ghi đè `node_modules/.prisma`); lint đạt; unit BE 31 suite / 231 test đạt; unit FE 25 file / 181 test đạt (`vitest run --cache=false`). **Integration và Playwright không chạy được ở đây → dựa vào CI** (đã xanh).
- **Live (bản 7b):** `GET /api/v1/health` → `status ok`, `db up`, `provider binance`, `connected true` (catalog: callsToday 69/300). Không POST lên production.
- **Commit:** Conventional Commits; không commit nào có "Co-Authored-By", "Generated with", Claude hay AI. `git log -p main..phase-7c-symbol | grep "CG-"` rỗng — không lộ key.
- **SPEC.md:** mọi thay đổi khớp đúng decision §3.1 (routes, timeframe `1w`, §4.2 7 oscillator + câu đếm, 5b limit 1000 + 52 tuần, AC-COIN-01…04, F16 AC-SYM-01…08, AC-OVW-06, AC-SCR-01, 5a đổi `/coin/`→`/symbols/` thuần túy ở AC-UI-09, AC-SITE-01/02, AC-OVW-01/04/05, AC-SCR-01, AC-HEAT-02). Không có sửa SPEC ngoài phạm vi; không có thay đổi hợp đồng làm AC dễ qua hơn.
- **Một cài đặt §4.2 duy nhất:** `screener/rating.ts` → `analyze()` dùng chung cho job screener (`technicalRating`) và `SymbolsService.technicals`. Quy tắc oscillator đúng decision §3.1.3: Stochastic raw %K(14) → %K = SMA(3), %D = SMA(3) của %K; CCI(20), Williams %R(14), AO(5,34) với rising/falling so với nến trước; thiếu nến → bỏ qua. Screener job `DAILY_LIMIT = 1000`, symbol 1D cũng 1d × 1000 → cùng cửa sổ dữ liệu. 52 tuần = 365 nến ngày cuối ở cả hai chỗ.
- **Không gọi CoinGecko / Binance Futures trong request:** `SymbolsService`, `CoinProfileService.profile/marketCapHistory`, `DerivativesService.forSymbol` chỉ đọc DB/bộ nhớ. Mọi lời gọi CoinGecko mới đi qua `CoinGeckoProvider.get()` → `budget.consume()`.
- **Ngân sách CoinGecko:** 48 + 72 (`catalog-markets-1` mỗi 20 phút) + 24 + 24 + 24 + 11 + 25 + 20 = **248/ngày**, guard 300 giữ nguyên; DATA-SOURCES và ARCHITECTURE §10.1 cập nhật đúng.
- **AllPairsStore:** nhận sự kiện `allTicker` phát từ cùng message `!miniTicker@arr`; danh sách cặp/24h ticker lấy từ response `exchangeInfo` / `ticker/24hr` sẵn có — không kết nối mới, không polling. `TickerStore` (USDT) không đổi. Quy đổi USDT chỉ qua cặp `<QUOTE>USDT` (BTCUSDC → "—").
- **Mô tả dạng text thuần:** server bỏ tag/script/style, giải mã entity, ≤ 3000 ký tự, chỉ giữ link http(s); frontend render bằng text React, `whitespace-pre-line`, không có `dangerouslySetInnerHTML` ở bất kỳ đâu trong `frontend/src`. Link ngoài `target="_blank" rel="noopener noreferrer"`.
- **Route & link:** `/coin/:symbol` → `/symbols/<UPPER>` giữ query; tab lạ → overview; chữ thường → chữ hoa; mọi link tới trang cặp (search, movers, ranking, screener, heatmap, chart header, summary chips, sidebar, pairs) trỏ `/symbols/<SYMBOL>`.
- **Nến `1w`:** `alignOpen()` lệch 4 ngày so với epoch → mở thứ Hai 00:00 UTC; dùng trong candle window và mock; socket/test endpoint vẫn chỉ nhận 6 interval cũ.
- **Database:** migration mới `phase7c_symbol` + `phase7c_relations` (tiến tới, không sửa migration đã áp dụng), không `db push`, không `BigInt`, tiền là `Decimal`. Test reset truncate thêm 3 bảng mới.
- **Trạng thái suy giảm:** cặp chưa map → "—", "Không có thông tin dự án", không có công tắc vốn hóa; cặp không có perp (LINKUSDT trong mock) → "Cặp này không có thị trường futures"; nguồn derivatives lỗi → "Tạm thời không khả dụng", phần còn lại của trang vẫn chạy (AC-SYM-04 kiểm tra).
- **Màn hình vs `03-symbol-overview.png`:** thứ tự Overview khớp (header + tab → biểu đồ có % trong nút khoảng → Số liệu chính | Thông tin dự án → Kỹ thuật 3 đồng hồ → OI | Thanh lý 24h → Mùa vụ → FAQ; sidebar Danh sách theo dõi + Khối lượng hôm nay vs TB 30 ngày). Tin tức, Cộng đồng, Ý tưởng, AI (điểm nổi bật, giải thích tín hiệu, hỏi AI) và câu "Mua … ở đâu?" đều vắng, không có placeholder — đúng decision §1.
- **Playwright:** mỗi AC 7c có đúng 1 test mang ID (AC-SYM-01…08, AC-COIN-01…04, AC-OVW-06, AC-SCR-01/02/04); không có `skip/fixme/only`. AC-SYM-02/03 và AC-SCR-04 tự tính lại bằng `technicalindicators` (helpers/technicals.ts, độc lập với code app; kim đồng hồ đo từ transform thật ±2°); AC-SYM-06 tự tính lại ≥ 3 tháng từ nến ngày; AC-SYM-08 tự tính lại khối lượng TB 30 ngày. TRACEABILITY đúng file/tiêu đề/trạng thái (122 AC).
- **Test được sửa "old → new":** AC-SCR-04 (3→7 oscillator, 365→1000, cùng độ chặt: RSI/SMA ±0.01 và 3 nhãn), derivatives.int-spec (9→8 hợp đồng, tổng OI/funding vẫn tính từ bảng PERPS nên không lỏng hơn), mock.provider.spec (6→7 interval), AC-SCR-01/02 và AC-OVW-06 chỉ thêm assertion. Các spec đổi `/coin/`→`/symbols/` giữ nguyên assertion.
- **4 follow-up §7:** 7.1 stablecoin lấy bộ nhớ trước snapshot + 3 unit test; 7.2 ghi chú "Đang thu thập dữ liệu" + test; 7.3 chỉ sửa tài liệu (xem #9); 7.4 ẩn cặp < 100.000 USDT, nút bật/tắt, URL `liquidity=all`, preset/bộ lọc chạy trên tập đang hiển thị + test.
- **Các sai lệch builder tự khai (PROGRESS):** (a) item 4–8 frontend chung một commit → Minor #7; (b) AC-SCR-04 vẫn ghi `limit=365` → Minor #3; (c) migration thứ hai `phase7c_relations` → chấp nhận (là cách sửa tiến tới đúng quy tắc, không sửa migration cũ; chỉ còn lệch tài liệu ở #4); (d) bỏ LINKUSDT khỏi fixture futures → chấp nhận (decision §4 yêu cầu có "một cặp không có perp"; int-spec tính lại đúng); (e) thêm `score` vào nhóm technicals của API → chấp nhận (thêm trường, đã ghi API.md; test AC-SYM-02 không dựa vào `score` của API mà tự tính).

---

## Issues

### 1. MAJOR — `backend/src/modules/derivatives/providers/binance-futures/binance-futures.provider.ts` dòng 57–59 (+ `derivatives.service.ts` dòng 45–46, 311)
**Sai:** `getFundingHistory` gọi `/fapi/v1/fundingRate` với `limit = days × 3 + 3`, tức giả định mọi hợp đồng có 3 lần funding/ngày (8h). Trên Binance hiện nay rất nhiều perp trong top 100 có chu kỳ 4h (6 lần/ngày), một số 1h. Với các hợp đồng đó: lần chạy đầu (30 ngày → 93 bản ghi) chỉ phủ ~15 ngày (4h) hoặc ~4 ngày (1h); các lần chạy hằng ngày (3 ngày → 12 bản ghi) chỉ lấy được một phần của ngày cũ nhất rồi `upsert` **ghi đè** `funding_rate_avg` của ngày đó bằng trung bình của một phần số lần funding. Kết quả: biểu đồ "Funding rate — 30 ngày (trung bình ngày)" của AC-SYM-05 thiếu ngày và sai giá trị trung bình cho các cặp này. Mock chỉ có dữ liệu 8h nên test không phát hiện.
**Giải thích đơn giản:** Nhiều đồng coin trên Binance tính phí funding 6 lần (hoặc 24 lần) mỗi ngày, nhưng code chỉ lấy đủ dữ liệu cho loại 3 lần/ngày, nên biểu đồ funding 30 ngày của các đồng này bị thiếu ngày và con số trung bình bị sai.
**Cách sửa:** gọi `/fapi/v1/fundingRate` với `startTime = đầu ngày UTC của (hôm nay − days + 1)` và `limit = 1000` (tối đa; 1000 bản ghi đủ 41 ngày kể cả chu kỳ 1h), gộp theo ngày như hiện tại; thêm unit test parser/provider cho chuỗi 6 lần/ngày và kiểm tra không ghi đè ngày đầy đủ bằng ngày thiếu (hoặc chỉ ghi ngày mà cửa sổ phủ trọn).

### 2. MINOR — `backend/src/modules/symbols/symbols.service.ts` dòng 132 vs `docs/API.md` dòng 336
**Sai:** API.md §3.13 ghi "Binance spot klines only through the candle cache", nhưng `seasonals()` gọi thẳng `this.market.getKlines(... endTime ...)` (bỏ qua candle cache) cho trang dữ liệu cũ thứ hai. Decision §2 cho phép tối đa 2 request + cache 1 h, nên hành vi chấp nhận được, chỉ là tài liệu và code mâu thuẫn.
**Giải thích đơn giản:** Tài liệu nói mọi lần lấy nến đều qua bộ nhớ đệm, nhưng bảng "Mùa vụ" có một lần lấy thẳng từ Binance. Không hỏng gì, chỉ cần tài liệu và code nói cùng một điều.
**Cách sửa:** sửa câu API.md §3.13 thành "…through the candle cache, except the one older 1d page of seasonals (`endTime`, cached 1 h in memory)", hoặc cho trang cũ đi qua candle cache.

### 3. MINOR — `docs/SPEC.md` dòng 291 (AC-SCR-04)
**Sai:** AC-SCR-04 vẫn ghi `GET /market/klines?…&interval=1d&limit=365`, trong khi §4.2 (đã sửa theo decision 5b) nói screener tính trên 1d × 1000. Test dùng 1000 (đúng ý decision). Decision §3.1.5b không cho phép sửa dòng này nên builder không được tự sửa.
**Giải thích đơn giản:** Trong cùng tài liệu SPEC có hai chỗ nói khác nhau (365 và 1000 nến). Code và test đang làm đúng theo chỗ mới; chỉ cần điều phối viên cho phép sửa câu cũ.
**Cách sửa:** decision mới cho phép thay `limit=365` → `limit=1000` trong AC-SCR-04 (không đổi gì khác).

### 4. MINOR — `docs/DATABASE.md` dòng 369, 444, 458 (§3 "Prisma schema (authoritative)")
**Sai:** `backend/prisma/schema.prisma` (commit `a173700`) có quan hệ `CoinCatalog.profile`, `CoinCatalog.marketCaps`, `CoinProfile.coin`, `CoinMarketCapDaily.coin` (`onDelete: Cascade`), nhưng khối schema "authoritative" trong DATABASE.md không có các dòng này (chỉ §3.4 mô tả bằng lời). Không có cột/tên nào khác nhau, chạy không lỗi.
**Giải thích đơn giản:** Bản sơ đồ dữ liệu trong tài liệu thiếu mấy dòng "liên kết bảng" mà code đã có; cần chép cho khớp.
**Cách sửa:** chép 4 trường quan hệ vào khối Prisma ở DATABASE.md §3.

### 5. MINOR — `e2e/tests/symbol/coin.spec.ts` dòng 291–292 (AC-COIN-04) và dòng 99–101 (AC-COIN-01)
**Sai:** (a) Test cũ AC-COIN-04 so 52 tuần cao/thấp với giá trị **tự tính** từ 365 nến ngày; test mới chỉ so với `o.high52w / o.low52w` của chính API overview → kém độc lập hơn trước (backend hiện tính đúng, tôi đã đọc code). (b) AC-COIN-01 yêu cầu khách bấm "Tạo cảnh báo" → `/login` **với return-to**; test chỉ kiểm tra tới `/login` rồi `goBack()`, không kiểm tra quay lại sau khi đăng nhập (code có truyền `state.from`).
**Giải thích đơn giản:** Hai kiểm tra tự động hơi lỏng hơn mức nên có: một chỗ so số với chính máy chủ thay vì tự tính lại, một chỗ không kiểm tra việc quay lại trang sau khi đăng nhập.
**Cách sửa:** (a) thêm lại `Math.max/min` trên `/market/klines?interval=1d&limit=365` và so với cả trang lẫn API; (b) sau `/login`, đăng nhập demo và kiểm tra URL trở về `/symbols/BTCUSDT` với hộp thoại tạo cảnh báo (hoặc ít nhất trang đó).

### 6. MINOR — `backend/src/modules/catalog/coin-profile.service.ts` dòng 104–105, 143
**Sai:** Hạn mức "≤ 25 lời gọi/ngày" của `coin-profiles` chỉ đếm hồ sơ **ghi thành công** hôm nay. Nếu lời gọi cho coin cũ nhất lỗi (429/5xx/timeout, không phải 404), không có dòng nào được ghi, job chạy lại mỗi giờ và gọi lại → có thể thêm tới ~24 lời gọi/ngày, và coin lỗi luôn đứng đầu hàng đợi nên các coin khác bị kẹt. Guard 300/ngày vẫn chặn trần nên không vượt quota.
**Giải thích đơn giản:** Khi CoinGecko trả lỗi cho một đồng coin, job sẽ thử lại mỗi giờ và tiêu thêm lượt gọi; vẫn nằm trong giới hạn an toàn 300/ngày nhưng không đúng con số 25 đã hứa.
**Cách sửa:** đếm cả lần thử thất bại (ví dụ bộ đếm theo ngày trong bộ nhớ/DB cho job này) hoặc dừng job tới ngày hôm sau khi gặp lỗi không phải 404.

### 7. MINOR — lịch sử commit (`0066fe5`, `1486a19`)
**Sai:** CLAUDE.md "at least one commit per completed checklist item": 5 mục checklist 4–8 frontend nằm trong một commit `0066fe5`, và toàn bộ Playwright của 7c trong một commit. Builder đã khai báo lý do (dùng chung file).
**Giải thích đơn giản:** Nhiều phần việc được gộp vào một lần lưu, khó xem lại từng phần; không ảnh hưởng chức năng.
**Cách sửa:** không cần sửa lịch sử (cấm rebase); điều phối viên chỉ cần ghi nhận/chấp thuận.

### 8. MINOR — `docs/SPEC.md` dòng 272 (AC-SITE-02) và `frontend/CONTEXT.md` dòng 10
**Sai:** (a) Sau khi đổi tên thuần túy theo 5a, AC-SITE-02 đọc "pair → `/symbols/<SYMBOL>` until 7c" — cụm "until 7c" giờ vô nghĩa (builder đúng khi không tự sửa). (b) CONTEXT.md liệt kê query key `['symbol-page', symbol, 'technicals']` là "exact", nhưng code dùng `['symbol-page', symbol, 'technicals', interval]`.
**Giải thích đơn giản:** Hai câu tài liệu nhỏ không còn khớp thực tế.
**Cách sửa:** (a) cho phép xóa "until 7c" trong AC-SITE-02; (b) thêm `interval` vào khóa technicals trong CONTEXT.md.

### 9. MINOR — `docs/DATA-SOURCES.md` §1.3b (dòng 65–66), follow-up §7.3
**Sai:** Ghi chú xác minh so sánh giá trị thô của endpoint `/global` không key với `parseGlobal` của **chính response đó** — phép so sánh này luôn bằng nhau, không chứng minh giá trị app đang lưu (lấy bằng Demo key, vào lúc job chạy) trùng với CoinGecko công khai. Tôi không xác minh lại được từ đây (môi trường review chỉ được gọi `/health` của app).
**Giải thích đơn giản:** Bước "kiểm tra số % thay đổi 24h" thực ra so một con số với chính nó, nên chưa trả lời được câu hỏi ban đầu. Kết luận có thể vẫn đúng, nhưng chưa được kiểm chứng thật.
**Cách sửa:** sau khi deploy, đọc cùng lúc `GET /api/v1/catalog/global` của app và `https://api.coingecko.com/api/v3/global`; nếu lệch thì sửa parser + unit test, nếu khớp thì cập nhật ghi chú với hai con số đó.

---

## Tóm tắt cho chủ dự án
- Trang coin mới `/symbols/...` đã làm đủ theo thiết kế: 5 tab, biểu đồ, số liệu, chỉ báo kỹ thuật, phái sinh, mùa vụ, các cặp, FAQ; CI xanh, không lộ key, commit không nhắc AI.
- Còn **1 lỗi quan trọng**: biểu đồ "Funding rate 30 ngày" sẽ thiếu ngày và sai số trung bình với nhiều đồng coin thật (loại tính phí 6 lần/ngày); dữ liệu giả trong test không có loại này nên test vẫn xanh.
- Ngoài ra là vài lỗi nhỏ về tài liệu (vài câu chưa khớp), hai kiểm tra tự động hơi lỏng, và job lấy thông tin dự án có thể gọi CoinGecko hơi nhiều khi bị lỗi (vẫn trong giới hạn an toàn).
- Kết luận: **chưa merge** — sửa lỗi funding rồi review lại; các lỗi nhỏ có thể sửa cùng lúc.
