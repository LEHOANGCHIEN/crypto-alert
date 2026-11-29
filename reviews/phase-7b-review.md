# Phase 7b review — Market data (branch `phase-7b-market-data`, HEAD 737442b)

Ngày review: 2026-11-29 · Reviewer: phiên review độc lập (chỉ đọc) · Nguồn chuẩn: `reviews/phase-7b-market-data.decision.md`

**VERDICT: PASS** (không có lỗi Blocker hay Major; 8 lỗi Minor, liệt kê bên dưới)

## Phạm vi đã kiểm tra

| Hạng mục | Kết quả |
|---|---|
| Working tree / nhánh | sạch, đang ở `phase-7b-market-data`, khớp `origin` |
| Doc edits (decision §3) | SPEC.md: chỉ đúng 5 sửa đổi của §3.1 (AC-UI-10, §4.2, 2 dòng §4, F15 với 15 AC, dòng "Market" ở §0). Đã so từng dòng: 15 AC F15 và AC-UI-10 **trùng nguyên văn** với decision §6 / §3.1. API.md, DATABASE.md, ARCHITECTURE.md, DATA-SOURCES.md, PROGRESS.md, TRACEABILITY.md, `.env.example`, CI đúng §3.2–§3.6. Không có thay đổi SPEC nào ngoài phép, không có hợp đồng nào bị nới lỏng. |
| CI | `CI #177` cho commit **737442b** (commit mới nhất) — **completed successfully**. Các run trước bị cancel/fail là do push liên tiếp, run cuối xanh. |
| `npm run check` (máy review) | typecheck BE/FE/e2e ✅ (BE: `tsc` chạy trực tiếp vì `prisma generate` không ghi được vào `node_modules` trong môi trường review — EPERM, không phải lỗi dự án) · lint ✅ · unit BE 190/190 ✅ · unit FE 175/175 ✅. **Integration + Playwright không chạy được** (máy review không có Docker/Postgres) → dựa vào CI #177 (xanh). |
| Live app (bản 7a) | `GET /api/v1/health` → `status ok`, `db up`, `provider binance`, `connected true` ✅ (chưa có `sources`, đúng như dự kiến). `POST /api/v1/test/reset` → **không kiểm tra được**: công cụ của phiên review chặn lệnh POST lên production. Theo code, route test chỉ tồn tại khi `ENABLE_TEST_ENDPOINTS=true` **và** cả 4 provider là `mock` (`config/env.ts`, unit-test `env.spec.ts`), nên trên production vẫn phải là 404 — người điều phối nên tự thử lại. |
| AC tests | Mỗi AC của 7b (AC-OVW-01…07, AC-SCR-01…04, AC-HEAT-01…02, AC-SRC-01…02, AC-UI-10) có đúng 1 test Playwright mang ID, không `skip/only/fixme`; tên file và tiêu đề trong TRACEABILITY khớp code. Các test kiểm tra đúng nội dung SPEC (giá trị so với API, tick mock ≤ 2 s, URL state, null "—", null cuối khi sort, ngưỡng rating §4.2 tính độc lập bằng `technicalindicators`, tỉ lệ diện tích BTC/ETH ±3 %, 7 bucket màu cho cả 50 ô, tương phản ≥ 4.5:1 hai theme, trạng thái stale/unavailable theo từng nguồn, mọi request ở cùng origin). |
| Test cũ được sửa (old → new) | `config/env.spec` (thêm điều kiện "mọi provider là mock" + 4 ca phủ định — chặt hơn) · `common/errors.spec` (19 → 20 mã, thêm kiểm tra 503) · `site/nav.spec` AC-UI-09 (4 → 6 link/icon + kiểm tra menu Markets — chặt hơn) · AC-UI-10 (viết lại theo SPEC mới, thêm 1920×1080, kiểm tra card; các kiểm tra form 440/28/46/48 và 390×844 giữ nguyên). Không test nào bị yếu đi. |
| Quy tắc §10 decision | mock-only trong CI/e2e/integration + `JOBS_ENABLED=false` ✅ · handler chỉ đọc DB/bộ nhớ ✅ · mọi call CoinGecko qua `CallBudgetService.consume()` trong `CoinGeckoProvider.get()` (unit + integration test) ✅ · thiếu key/nguồn lỗi không làm sập app ✅ · khởi động lại chỉ chạy job khi dữ liệu cũ hơn chu kỳ (trừ 2 job dùng bộ nhớ, xem #2) ✅ · trình duyệt không gọi host ngoài (AC-SRC-02) ✅ · ưu tiên giá Binance (§2.3) ở BE (`getCoins`, `ScreenerService`) và FE ✅ · null "—", null luôn cuối ✅ · ngưỡng §4.2 đúng tuyệt đối (`rating.ts`) ✅ · bucket heatmap đúng (`heatmap.ts`) ✅ · trạng thái lỗi theo từng nguồn ✅ · AC-UI-10 ở 1440 và 1920 ✅ · phụ thuộc mới: `@nestjs/schedule`, `d3-hierarchy`, `technicalindicators` (devDependency BE, chỉ import trong `*.spec.ts`) — thêm `@types/d3-hierarchy` (xem #7). |
| Schema / migration | 1 migration mới `phase7b_market_data` (6 bảng), không sửa migration cũ, không `db push`, `market_snapshots.id` là `SERIAL` (Int, không BigInt) ✅ |
| Bí mật | `git log -p main..phase-7b-market-data \| grep "CG-"` → không có kết quả; không commit `.env` ✅ |
| Commit | Conventional Commits; không có "Co-Authored-By", "Generated with", Claude/AI trong message ✅ |
| Script trong `package.json` | Không đổi trong 7b; `dev`, `start:dev` (`dotenv -e ../.env -- nest start --watch`, dotenv-cli v11), `db:migrate`, `db:seed`, `build`, `start` đều đúng cú pháp với CLI đã cài ✅ |
| So với mockup | Chưa render được trang 7b (live vẫn là 7a, máy review không có Postgres) → so cấu trúc trong code: `/markets/crypto` đúng thứ tự 02-markets-crypto.png (breadcrumb + tiêu đề dropdown, 4 chip, card vốn hóa + 3 card phụ, bảng xếp hạng + tăng/giảm mạnh, bộ sưu tập, phân rã vốn hóa + F&G 30 ngày; phần ý tưởng/tin bị bỏ đúng phạm vi); home thêm card vốn hóa + gauge + dominance + tab "Thịnh hành" như 01-home.png; screener (tiêu đề preset, chip, 5 tab, số kết quả, bảng) như 10-screener.png, thanh AI bỏ đúng phạm vi. Người điều phối nên xem lại giao diện thật sau khi deploy. |

### Đánh giá các deviation builder đã khai báo (PROGRESS log)
1. **Trending và % 24h của stablecoin giữ trong bộ nhớ** (decision §2.4 yêu cầu lưu DB) → xem Issue #2 (Minor; cần coordinator chấp nhận hoặc yêu cầu sửa).
2. **Category id CoinGecko chưa kiểm tra với API thật** → xem Issue #3 (Minor).
3. **Nến 1d mock không phụ thuộc ngày + đuôi ADAUSDT/SOLUSDT**: chỉ là thay đổi fixture trong `mock-data.ts` (chỉ ảnh hưởng interval `1d`, nến vẫn liên tục open = close trước). Không đổi quy tắc/ngưỡng nào (rating và RSI vẫn tính như cũ, unit test mới `mock-data.spec.ts`); test AC-COIN không bị sửa và vẫn xanh trên CI → **chấp nhận được**.
4. `liquidations-cleanup` / `screener-indicators` trả về trạng thái provider market-data trong `/test/jobs/run`: không mâu thuẫn hợp đồng (2 job này không thuộc nguồn nào) → chấp nhận được.

## Issues

1. **Minor** — `backend/src/modules/catalog/catalog.service.ts:90` + `backend/src/modules/sources/source-status.registry.ts:57`
   Khi `CATALOG_PROVIDER=coingecko` nhưng `COINGECKO_API_KEY` rỗng và DB đã có cache, `onModuleInit` gọi `registry.success('catalog')`, mà `success()` đặt `blocked = null` → trạng thái `unconfigured` (đặt ở `registry.ts:34`) bị xóa, `/health` và `/status` báo `ok` mãi trong khi không còn call nào được thực hiện (dữ liệu cũ dần). Tương tự, sau khi restart trong ngày đã hết budget, trạng thái là `ok` cho tới lần call kế tiếp. Trái decision §2.5 ("missing key → status `unconfigured`"). Sửa: `success()` không được xóa `bootBlocked` (ví dụ `s.blocked = s.bootBlocked`), và thêm test cho ca "có cache + không có key".
   *Nói đơn giản: nếu sau này key CoinGecko bị mất, trang Trạng thái vẫn báo "Bình thường" dù dữ liệu không còn được cập nhật, nên bạn sẽ không biết là có vấn đề.*

2. **Minor** — `backend/src/modules/catalog/catalog.service.ts:60-61`, `docs/DATA-SOURCES.md` §1.2b
   Danh sách trending và % thay đổi 24h của stablecoin chỉ nằm trong bộ nhớ (decision §2.4: mọi dữ liệu CoinGecko phải lưu DB). Hệ quả có giới hạn: mỗi lần restart tốn 2 call (`catalog-categories`, `catalog-trending` luôn chạy lúc boot vì `isStale` = "bộ nhớ trống"); nếu CoinGecko lỗi đúng lúc restart thì tab "Thịnh hành" hiện "Tạm thời không khả dụng" tới khi job chạy được (% 24h stablecoin có phương án dự phòng từ snapshot). Không sập trang, không vượt quota. Builder đã khai báo; cần coordinator quyết định: chấp nhận (sửa §2.4 trong decision) hoặc yêu cầu lưu (migration mới, ví dụ bảng/kho key-value nhỏ).
   *Nói đơn giản: sau mỗi lần deploy, tab "Thịnh hành" phải tải lại từ CoinGecko; nếu CoinGecko lỗi lúc đó thì tab này tạm trống.*

3. **Minor** — `backend/src/modules/catalog/catalog.types.ts:51` (`COINGECKO_CATEGORY_IDS`), `docs/DATA-SOURCES.md` §1.2
   Decision §4.1 yêu cầu builder kiểm tra từng category id một lần với `/coins/categories/list`; việc này chưa làm (builder không có key). Builder đã thêm cảnh báo log ở lần chạy thật đầu tiên. Id sai không làm sập app nhưng làm cột "Danh mục", bộ lọc danh mục và nhóm theo danh mục của heatmap trống im lặng trên production. Sửa: sau khi owner có key, chạy `catalog-categories` một lần (local hoặc xem log Railway), sửa id nào bị báo thiếu, ghi kết quả vào DATA-SOURCES.md.
   *Nói đơn giản: tên các nhóm coin (Layer 1, Meme, AI…) chưa được thử với CoinGecko thật; nếu tên nào sai thì nhóm đó sẽ trống.*

4. **Minor** — `backend/src/modules/derivatives/derivatives.service.ts:226-236` (`flush`)
   Nếu một lần ghi bucket bị lỗi giữa chừng, toàn bộ batch (kể cả các bucket đã `INSERT … ON CONFLICT DO UPDATE` thành công) được đưa lại vào `pending` → lần flush sau cộng lần hai, tổng thanh lý bị đếm trùng. Sửa: chỉ đưa lại các bucket chưa ghi (hoặc ghi cả batch trong một `$transaction`).
   *Nói đơn giản: khi database chập chờn, số tiền thanh lý 24h có thể bị cộng trùng và hiện lớn hơn thực tế.*

5. **Minor** — `frontend/src/features/markets/MarketsCryptoPage.tsx:40,49`, `frontend/src/features/home/MarketOverview.tsx:8`
   Giá trị Tailwind tùy ý `lg:grid-cols-[minmax(0,1fr)_21rem]` (3 chỗ mới), trái `frontend/CONTEXT.md` ("no arbitrary values") — cùng loại lỗi đã bị yêu cầu sửa ở 7a (phase-7a-review.decision.md issue 3). Sửa: thêm token/utility (ví dụ `--spacing-side-column: 21rem` + class lưới dùng chung) và ghi vào ARCHITECTURE §11.3.
   *Nói đơn giản: một vài kích thước bố cục được viết cứng trong code thay vì lấy từ bộ "design token" chung của dự án.*

6. **Minor** — `docs/TRACEABILITY.md:96` (dòng AC-UI-09)
   Ghi chú "edited 7b" được thêm thành một ô thứ 7 trong bảng 6 cột → Markdown sẽ ẩn ô này, ghi chú không hiện ra. Sửa: gộp vào cột Notes.
   *Nói đơn giản: ghi chú về thay đổi của AC-UI-09 nằm sai cột nên khi xem bảng sẽ không thấy.*

7. **Minor** — `frontend/package.json:34`, `docs/PROGRESS.md:293` (log 7b)
   Có thêm devDependency `@types/d3-hierarchy`, nhưng log ghi "new deps only `@nestjs/schedule`, `d3-hierarchy`, `technicalindicators`". Gói chỉ chứa type của chính `d3-hierarchy` (vô hại), nhưng phải được khai báo. Sửa: ghi thêm vào log (hoặc coordinator xác nhận được phép).
   *Nói đơn giản: có thêm một gói phụ (chỉ phục vụ kiểm tra kiểu) mà nhật ký không nhắc tới.*

8. **Minor** — `docs/DATABASE.md:122` vs `backend/prisma/migrations/20261128184139_phase7b_market_data/migration.sql:27`
   DATABASE.md ghi `coin_catalog.categories` là `NOT NULL`, nhưng migration tạo `TEXT[] DEFAULT ARRAY[]::TEXT[]` không có `NOT NULL` (mặc định của Prisma cho kiểu list). Code luôn ghi mảng nên không có lỗi thực tế. Sửa: sửa DATABASE.md thành "NULL allowed (Prisma list), app always writes an array" — không sửa migration đã có.
   *Nói đơn giản: tài liệu database nói cột này bắt buộc có giá trị, còn database thật thì cho phép trống; chỉ cần sửa tài liệu cho khớp.*

## Tóm tắt cho chủ dự án
- Phase 7b đạt (**PASS**): 15 tiêu chí mới + AC-UI-10 đều có test tự động kiểm tra đúng yêu cầu, CI trên commit mới nhất xanh, không lộ key CoinGecko, commit sạch.
- Các quy tắc an toàn dữ liệu được tuân thủ: test chỉ dùng dữ liệu giả, mọi lần gọi CoinGecko đều qua bộ đếm giới hạn hằng ngày, trình duyệt không gọi trang ngoài, nguồn lỗi chỉ làm một phần trang hiện "Tạm thời không khả dụng".
- Có 8 lỗi nhỏ (Minor); đáng chú ý nhất: trang Trạng thái có thể báo "Bình thường" dù thiếu key CoinGecko (#1), tab "Thịnh hành" chưa được lưu vào database (#2), tên nhóm coin chưa thử với CoinGecko thật (#3).
- Trước khi merge: nhớ thêm `COINGECKO_API_KEY` vào Railway (decision §9). Sau khi deploy, nên mở `/status` và các trang mới trên link live để xem giao diện thật, vì bản review này chưa chạy được giao diện 7b.
