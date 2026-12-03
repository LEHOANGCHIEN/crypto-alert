# Review Phase 7d — News + AI base (kèm addendum "full text")

Ngày: 2026-12-04 · Nhánh `phase-7d-news-ai` (HEAD `974a2f6`) so với `main` · Nguồn chuẩn: `reviews/phase-7d-news-ai.decision.md` (gồm §13, §13.1) · Người review: reviewer độc lập (chỉ đọc)

## Kết luận: **PASS**

Không có BLOCKER hoặc MAJOR. Có 4 MINOR; không cái nào làm hỏng build, CI, deploy, quy tắc "chỉ chạy AI một lần" hay bộ lọc HTML.

## Tôi đã kiểm tra những gì

| Kiểm tra | Kết quả |
|---|---|
| `npm run lint` (3 workspace) | OK |
| Typecheck: frontend, e2e `tsc` OK; backend `tsc -p tsconfig.check.json` OK (riêng bước `prisma generate` trong script không chạy được trên máy review vì không được xoá file trong `node_modules`, đây là giới hạn của môi trường review, không phải lỗi dự án; Prisma client hiện có đã gồm các cột mới) | OK |
| Unit test backend | 55 suite · 498 test · đều qua |
| Unit test frontend | 39 file · 251 test · đều qua |
| Integration + Playwright | Máy review không có Docker/DB nên không chạy lại. GitHub Actions run `47155644681` trên đúng HEAD `974a2f6`: migrate, typecheck, lint, unit, integration, build, e2e đều **success** |
| Bộ lọc HTML (`sanitizeArticle`) | Tôi tự thử 17 payload: `javascript:` có khoảng trắng / tab mã hoá / chữ hoa, `data:`, link tương đối và `//`, ảnh `http:`, `srcset`, `style`, `on*`, mXSS qua `noscript`/`math`/`svg`, `form`/`button`/`formaction`, `iframe`/`object`/`embed`, `base`/`meta refresh`/`link`, `template`, pixel 1×1. Không payload nào lọt qua; chạy lại lần 2 trên kết quả thì không thay đổi gì (ổn định) |
| Commit | 22 commit, không có `Co-Authored-By`, `Generated with` hay nhắc tới Claude (chữ "ai" chỉ là tên module/tính năng) |
| Dependency mới | Chỉ `fast-xml-parser`, `@mozilla/readability`, `jsdom`, `sanitize-html` (+ `@types/jsdom`, `@types/sanitize-html`), đúng §0 và §13.8. Không có Gemini SDK |

### 1. Quy tắc "chỉ một lần" (đã truy hết các chỗ gọi)
- `LlmProvider` chỉ được `AiService` inject. Ngoài ra chỉ có `AiControlController` (endpoint test, chỉ hoạt động với mock) và CLI `translate-coins`.
- `AiService.generate` chỉ được gọi từ 2 job: `NewsEnrichService.run` (job `ai-news-enrich`) và `CoinTranslationService.run` (job `ai-coin-translate` và CLI).
- `AiService.embed` chỉ được gọi từ `NewsEmbedService.run` (job `ai-embed`) và `QueryEmbeddingService.load`. `QueryEmbeddingService.load` chỉ chạy khi người dùng đã đăng nhập tìm kiếm (`NewsService.list`); nó đọc cache `ai_query_cache` trước, và các truy vấn giống nhau chạy cùng lúc dùng chung một lần gọi.
- `ArticlePageProvider.fetchPage` chỉ được gọi từ `NewsContentService.run` (job `news-content`).
- Các GET `/news`, `/news/:id`, `/news/sources`, `/symbols/:symbol/profile`, `/health` chỉ đọc DB. `/health` chỉ đọc bộ đếm.
- Mỗi kết quả AI được lưu kèm hash đầu vào (`ai_input_hash` / `ai_content_hash`, `embedding_hash`, `source_hash`, `query_hash`) và chỉ ghi khi dòng dữ liệu vẫn còn đúng hash đã gửi đi (`unchanged()`, `save(... content_hash = …)`). Test `news-content.int-spec.ts` và AC-NEWS-06 kiểm tra rằng lần chạy job thứ hai không tải trang và không gọi LLM.

### 2. Bảo mật full text
- Danh sách thẻ cho phép khớp đúng §13 ruling 2: `a` chỉ giữ `href`/`target`/`rel`, `img` chỉ giữ `src`/`alt`/`loading`/`referrerpolicy`. Link được chuyển thành địa chỉ tuyệt đối, chỉ chấp nhận http(s); link `javascript:` thành chữ thường. Ảnh chỉ nhận https, có `loading="lazy"` và `referrerpolicy="no-referrer"`.
- `dangerouslySetInnerHTML` chỉ xuất hiện trong `features/news/ArticleBody.tsx`.
- Danh sách API không chọn `content_html` (`SELECT` trong `news.service.ts`; chỉ `ARTICLE_SELECT` của `/news/:id` có cột này).
- SSRF:
  - Chỉ chấp nhận https, không có port và không có user/pass trong URL.
  - Tối đa 3 redirect, và mọi redirect phải nằm trên domain của nhà xuất bản.
  - Phân giải DNS cho URL đầu và cho từng redirect.
  - Chặn loopback, mạng riêng, link-local, unique-local và multicast, cả IPv4 lẫn IPv6. IPv4-mapped IPv6 (`::ffff:…`), NAT64, 6to4, Teredo đều bị chặn vì code chỉ chấp nhận IPv6 trong dải `2000::/3`.
  - Tổng thời gian 10 s, kích thước tối đa 2 MB, mỗi host 1 request/giây.
  - Test đơn vị có đủ các địa chỉ §13.1 yêu cầu.
- `NEWS_FULLTEXT=off` dừng tải trang và không trả `contentHtml` đã lưu (`withheld`). `NEWS_FULLTEXT=mock` bị từ chối khi `NODE_ENV=production`, giống `LLM_PROVIDER=mock` và `NEWS_PROVIDER=mock`.

### 3. Ngân sách, giới hạn tốc độ, retry
- `source_call_counters` tăng nguyên tử theo số đơn vị (`tryIncrement(..., amount)`).
- Mỗi request gửi tối đa 5 bài; bài đã từng lỗi được gửi riêng.
- 429/5xx/timeout/network dừng lượt chạy và không tính vào số lần thử của bài; JSON hỏng hoặc item sai mới bị tính.
- Timeout generate 60 s, `maxOutputTokens` 16 384. Generate cách nhau 4,5 s; embed cách nhau 1 s, dùng chung cho cả process.

### 4. Ingest
- Dedupe theo URL chuẩn hoá và theo tiêu đề đã chuẩn hoá trong ±24 h.
- `content:encoded` / Atom `content` có ≥ 800 ký tự chữ thì được dùng làm full text, không cần tải trang.
- Lỗi tóm tắt lặp lại "nguồn + tiêu đề" đã sửa (`dropRepeatedLead`).
- Job retention xoá bài cũ hơn 180 ngày và cache truy vấn cũ hơn 30 ngày.
- `news:resanitize` chỉ ghi `content_html`, có điều kiện tránh ghi đè khi dữ liệu đã thay đổi, không tải trang, không gọi LLM, không đổi hash. Integration test kiểm tra lần chạy thứ 2 thay đổi 0 dòng.

### 5. API
- Có validation cho `limit`, `cursor`, `coin`, `sentiment`, `source`, `q`, `id`.
- Phân trang keyset; tìm kiếm semantic phân trang theo vị trí trong kết quả xếp hạng.
- Rate limit riêng `ai-search` 20 lần/phút cho mỗi người dùng đã đăng nhập.
- Lỗi provider chỉ được ghi lại dưới dạng mã (`HTTP_429`, `TIMEOUT`…). Phần body lỗi của Gemini không bao giờ được đọc. Log không chứa key, prompt hay câu trả lời.

### 6. pgvector và migration
- `phase7d_news_ai`: có `CREATE EXTENSION IF NOT EXISTS vector`, cột `vector(768)` dùng `Unsupported` trong Prisma và đọc/ghi bằng raw SQL, index HNSW một phần (`WHERE embedding IS NOT NULL`).
- `phase7d_news_fulltext` là migration mới, không sửa migration cũ. Migration này do Prisma sinh ra mà không có `DROP INDEX` cho index HNSW, chứng tỏ Prisma bỏ qua index một phần này.
- Image CI và docker-compose: `pgvector/pgvector:pg16`.
- Các migration không tự chạy lại được nhiều lần (trừ dòng `CREATE EXTENSION`), nhưng đây là cách Prisma vẫn làm: mỗi migration chỉ áp dụng một lần và được ghi trong `_prisma_migrations`. Không có vấn đề.

### 7. Frontend
- Badge sentiment dùng token trung tính (`text-text-muted`, `border-border`).
- Có nhãn "AI", tooltip và dòng cảnh báo "Tóm tắt tự động bằng AI…".
- Kiểu chữ bài viết: 18 px, line-height 1.75, rộng tối đa 45 rem, dùng token nên đúng cả hai theme.
- Thứ tự trên trang `/news/:id` đúng §13.7; có `<meta name="robots" content="noindex">` (React 19 tự đưa vào `<head>`).
- Bộ key vi/en giống nhau.
- Trang privacy có thêm p4 về Gemini và ảnh của nhà xuất bản.
- Bản sửa AC-SITE-02 chỉ đụng `SearchDialog.tsx`; `search.spec.ts` không đổi.

### 8. Test
- Mỗi AC có đúng một test Playwright (AC-NEWS-01…06, AC-AI-01…04). Không có sleep hay `waitForTimeout`. CI dùng các provider mock.
- Các test cũ bị sửa đều thuộc danh sách §10 hoặc plan A1 và không bị nới lỏng:
  - `errors.spec`: tăng lên 26 mã lỗi.
  - `symbols.int-spec`: thêm `descriptionViSource`.
  - AC-UI-09 / AC-UI-11: thêm menu News.
  - AC-SITE-01: thêm phần tin tức.
  - AC-COIN-01: thêm tab News.
  - `menuItems.test`, `env.spec`.
  - `rss.spec.ts`: trước đây kiểm "không đọc full text", nay kiểm "có full text". Đây là thay đổi bắt buộc theo §13 ruling 1a, và mức chặt của assertion giữ nguyên.
- TRACEABILITY ghi 155 AC, khớp với SPEC. Test id trong CONTEXT khớp với code.

### 9. Docs
API.md, DATABASE.md, DATA-SOURCES.md (gồm việc đổi URL Bitcoin Magazine và có giải thích), ARCHITECTURE (env, ADR-21), CLAUDE.md (đúng câu chữ §13.1#1), `.env.example` đều khớp code, trừ các mục MINOR dưới đây.

## Findings

### MINOR-1 · Bảo mật (SSRF, phần còn sót lại): kiểm DNS rồi `fetch` lại tự phân giải DNS lần nữa
- **File:** `backend/src/modules/news/providers/web/web-article.provider.ts` dòng 60–67.
- **Vấn đề:** `request()` phân giải tên miền bằng `dns.lookup` và kiểm từng IP. Nhưng sau đó `fetch(url)` tự phân giải tên miền một lần nữa khi mở kết nối. Nếu DNS trả hai kết quả khác nhau giữa hai lần (kiểu tấn công "DNS rebinding"), kết nối thật có thể đi tới một IP chưa được kiểm.
- **Ảnh hưởng (giải thích đơn giản):** server kiểm "địa chỉ này an toàn", nhưng lúc gửi request thật lại hỏi DNS lần nữa và có thể nhận một địa chỉ nội bộ. Rủi ro thực tế thấp: host bị khoá vào 5 domain nhà xuất bản cố định và subdomain của chúng, nên kẻ tấn công phải kiểm soát được DNS của chính nhà xuất bản. Yêu cầu chữ của §13.1#2 ("resolve host đầu và mọi redirect") vẫn được đáp ứng, nên tôi chỉ xếp mức MINOR.
- **Cách sửa:** kiểm IP ngay lúc mở kết nối, không kiểm trước. Không cần thêm dependency:
  - Gửi request bằng `node:https.request(url, { lookup })` thay cho `fetch`.
  - Hàm `lookup` gọi `dns.lookup(host, { all: true })`, gọi callback lỗi `REFUSED_ADDRESS` nếu có bất kỳ địa chỉ nào không qua `isPublicAddress`, nếu không thì trả về địa chỉ đã kiểm.
  - Giữ nguyên logic redirect thủ công, giới hạn 10 s / 2 MB và hàng đợi theo host.
  - Thêm một unit test: `lookup` lần 1 trả IP public, lần 2 trả `127.0.0.1` → request phải bị từ chối.

### MINOR-2 · SPEC mâu thuẫn với file decision: nhãn mô tả tiếng Anh trong AC-AI-02
- **File:** `docs/SPEC.md` dòng 346 (AC-AI-02) so với `reviews/phase-7d-news-ai.decision.md` §3 (dòng 30) và §9 (dòng 84).
- **Vấn đề:**
  - Decision ghi nhãn là "Bản gốc tiếng Anh" và cho phép chép nguyên văn các AC ở §9 vào SPEC (§8).
  - SPEC lại ghi "Mô tả gốc bằng tiếng Anh". Code và test (`translation.spec.ts`) cũng dùng chữ này, vì builder giữ key cũ `symbol.project.originalEnglish`.
  - Quyết định giữ key cũ chỉ được ghi trong `docs/PROGRESS.md` ("ruling: existing key `originalEnglish` kept") và `docs/AI.md` §9, không có trong file decision nào.
- **Ảnh hưởng:** chức năng không bị gì. Nhưng hai tài liệu chuẩn đang nói hai câu chữ khác nhau. Một review hoặc một lần sửa sau làm theo decision sẽ đổi nhãn và làm hỏng AC-COIN-04, AC-SYM-08 và AC-AI-02.
- **Cách sửa (không đụng code):** coordinator ghi một dòng ruling vào decision 7d, ví dụ thêm vào §13.1 hoặc một mục mới: "AC-AI-02 dùng nhãn hiện có 'Mô tả gốc bằng tiếng Anh' (key `symbol.project.originalEnglish`); câu chữ trong SPEC là chuẩn". Như vậy SPEC giữ nguyên và không cần sửa gì khác.

### MINOR-3 · Trang privacy nói ảnh tải "từ máy chủ của nguồn tin", nhưng bộ lọc cho phép ảnh từ bất kỳ host https nào
- **File:**
  - `frontend/src/shared/i18n/locales/vi.json` dòng 610 (`static.privacy.p4`)
  - `frontend/src/shared/i18n/locales/en.json` dòng 610
  - đối chiếu với `backend/src/modules/news/article-html.ts` dòng 104–106
- **Vấn đề:** `sanitizeArticle` giữ mọi ảnh `https:` bất kể host. Ảnh trong bài thường nằm trên CDN hoặc dịch vụ của bên thứ ba, không phải máy chủ của nhà xuất bản. Đoạn privacy lại nói trình duyệt chỉ tải ảnh "trực tiếp từ máy chủ của nguồn tin, nên nguồn tin có thể thấy địa chỉ IP của bạn".
- **Ảnh hưởng:** đoạn văn bản pháp lý nói hẹp hơn thực tế. IP của người đọc có thể bị lộ cho cả máy chủ ảnh của bên thứ ba. `no-referrer` vẫn giữ kín trang người đọc đang xem.
- **Cách sửa (chọn 1):**
  - (a) Sửa câu vi: "…được trình duyệt của bạn tải trực tiếp từ máy chủ của nguồn tin hoặc dịch vụ lưu ảnh mà nguồn tin dùng, nên các máy chủ này có thể thấy địa chỉ IP của bạn." Sửa câu en tương ứng: "…from the publisher's servers or the image hosts it uses, so these servers can see your IP address."
  - (b) Giữ nguyên câu chữ, nhưng trong transform `img` chỉ giữ ảnh có host bằng `site` của nhà xuất bản hoặc là subdomain của nó. Cách này cần thêm tham số `site` vào `ArticleContext` và một test.
  - Phương án (a) đơn giản hơn và không làm mất ảnh.

### MINOR-4 · docs/AI.md §3 liệt kê thiếu `HTTP_408` trong nhóm "outage"
- **File:** `docs/AI.md` dòng 48 so với `backend/src/modules/ai/ai.service.ts` dòng 46.
- **Vấn đề:** regex `OUTAGE` trong code gồm `401|403|404|408|429|5xx`, còn AI.md chỉ liệt kê `HTTP_429`, `HTTP_401`, `HTTP_403`, `HTTP_404`, `HTTP_5xx`, `TIMEOUT`, `NETWORK`.
- **Ảnh hưởng:** chỉ là tài liệu chưa khớp code; khi Gemini trả 408, hệ thống chạy đúng (dừng lượt chạy, không tính lần thử).
- **Cách sửa:** trong AI.md §3, thêm `HTTP_408` vào danh sách outage.

## Ghi chú (không phải finding)
- `docs/PROGRESS.md` ghi nhận chủ dự án đang chạy `npm run dev` với Gemini thật và các site thật trong lúc builder làm addendum, nên lượng traffic thật nhiều hơn mức đã duyệt. Builder đã tự báo việc này và hứa từ nay sẽ kiểm port trước. Không có vi phạm trong code.
- Trước khi merge vẫn còn các việc của chủ dự án ở §12 (DB Railway có pgvector, biến môi trường). Tag `v0.7.4` chưa tạo, đúng vì tag được tạo lúc merge.

## Tóm tắt cho chủ dự án
- Kết quả: **PASS**. Phase 7d và phần "full text" làm đúng decision. CI xanh trên commit cuối; lint và unit test (backend 498, frontend 251) tôi đã chạy lại và đều qua.
- Quy tắc "AI chỉ chạy một lần" đúng: xem trang không gọi AI, không tải trang báo. Trường hợp duy nhất có gọi AI trong request là tìm kiếm khi đã đăng nhập, và mỗi câu tìm chỉ gọi một lần rồi lưu cache.
- Bộ lọc HTML của bài viết chặn được mọi kiểu tấn công tôi thử. Việc tải trang báo bị khoá vào domain nhà xuất bản và chặn địa chỉ nội bộ.
- Còn 4 lỗi nhỏ, không chặn merge: (1) nên kiểm IP ngay lúc kết nối để chống DNS rebinding; (2) ghi vào file decision quyết định dùng nhãn "Mô tả gốc bằng tiếng Anh"; (3) sửa một câu trên trang privacy về ảnh; (4) thêm `HTTP_408` vào AI.md.
