# Phase 7e Review — Community (branch `phase-7e-community`)

Người review: phiên review độc lập, chỉ đọc · 2026-12-04 · commit cuối `d47196b` · nguồn sự thật: `reviews/phase-7e-community.decision.md`

VERDICT: **PASS**

Không có lỗi Blocker hay Major. Có 6 lỗi Minor (bên dưới), không chặn việc merge.

## Đã kiểm tra

| Mục | Kết quả |
|---|---|
| Working tree | Sạch, đang ở `phase-7e-community`. Tôi không đổi nhánh, không commit, chỉ tạo file này. |
| Diff `main...phase-7e-community` | 250 file, 16 commit. 1 migration mới `20261204070000_phase7e_community`; không sửa migration cũ; không có `db push`. |
| SPEC.md | 12 AC mới (AC-COMM-01…11, AC-AI-05) giống **từng chữ** với decision §9 (tôi so bằng script). Các sửa khác: §3 routes, AC-UI-09, AC-SITE-01, AC-COIN-01, AC-AI-02 (decision §8) và các sửa thêm mà chủ dự án đã cho phép (route `/minds/:id`, ngoại lệ "admin pages" ở §1, câu về `role` ở §2, đuôi của AC-NOTIF-02/03 và AC-ALERT-11). Không có sửa nào ngoài danh sách này. |
| CLAUDE.md | Chỉ đổi dòng 7e trong bảng model (được phép). |
| CI | `gh` không có trong máy ảo, tôi đọc qua GitHub API: run cho `d47196b` (commit cuối) **success**, tất cả các bước xanh (migrate, secrets, typecheck, lint, unit, integration, build, e2e). Run của `6666581` cũng xanh. |
| `npm run check` | Typecheck: frontend + e2e qua; ở backend `prisma generate` bị môi trường chặn (không được ghi đè `node_modules/.prisma`), nên tôi chạy `tsc -p tsconfig.check.json` với client đã sinh sẵn (đã có model mới) → qua. Lint qua. Unit: backend 582/582, frontend 265/265. **Integration và Playwright không chạy được** (máy ảo không có Postgres/Docker) → dựa vào CI xanh. `secrets:check --all` qua (946 file). |
| Scripts trong `package.json` | `dev`, `start:dev`, `db:migrate`, `db:seed`, `build`, `start` không đổi trong phase này và đúng cú pháp với các CLI đã cài (`concurrently`, `dotenv-cli` v11 `-e … --`, `nest`, `prisma`, `tsx`). |
| Dependency | Chỉ thêm `@types/multer` (dev, backend) ✔ |
| AC → test | Mỗi ID có đúng 1 Playwright test có tên bắt đầu bằng ID; không có `skip`/`fixme`/`only`; `retries: 0`. Các test kiểm tra thật nội dung của SPEC (xem Issue 1–2 cho 2 chỗ còn hở). TRACEABILITY 167 AC, 165 passing, 2 pending của Phase 8 — đúng. |
| Test cũ đổi assertion | Đúng danh sách decision §10 cộng các thay đổi bắt buộc do budget-0 và task `moderate` (đếm `moderate: 0`, `dailyBudget` 960 → 1000, test đặt budget dịch coin). Không có assertion nào bị nới lỏng; `health.int-spec` còn chặt hơn (`/users_email_lowercase/`). |
| Migration + backfill | Backfill chỉ đọc `id, display_name` (không bao giờ dùng email): lower → NFD → bỏ dấu `[̀-ͯ]` → `đ/Đ`→`d` → `_` → trim → 16 ký tự → `user` nếu < 3 → trùng/reserved thêm `_<id>`. Giống hàm TypeScript; `username-backfill.int-spec` chạy chính đoạn SQL này trên 25 tên mẫu. Có kiểm tra `SHOW server_encoding = UTF8`. CHECK `users_username_format`, UNIQUE, tất cả FK `ON DELETE CASCADE`. |
| DATABASE.md ↔ `schema.prisma` | Mọi model/enum mới giống nhau (khác biệt duy nhất `CoinCatalog` đã có từ trước phase này). |
| API.md | Routes, kiểu, mã lỗi (8 mã mới + `INVALID_FORMAT`, `RESERVED`), test endpoints, socket — khớp code. Cả `vi.json` và `en.json` có đủ key (bộ key giống hệt nhau). |
| Ảnh chụp đã duyệt | Đã mở các file trong `crypto-alert-pending/community-preview/` (`*-v2.png` ưu tiên). Tôi không render được app (không có DB), nên so bằng code: sau commit duyệt thiết kế `7e568b2`, các trang ý tưởng/hồ sơ/minds chỉ đổi định dạng code và thêm trang mới (`/me/ideas`, `/me/moderation`, hộp báo cáo) — bố cục đã duyệt không đổi. |
| App live | `GET /api/v1/health` (qua WebFetch): `db: up`, provider `binance`, `connected: true` ✔. `POST /api/v1/test/reset`: **bỏ qua** — proxy mạng của tôi chặn kết nối tới `railway.app` từ shell (HTTP 403 của proxy), còn WebFetch chỉ gửi được GET. |
| Commit | Conventional Commits; không có `Co-Authored-By`, `Generated with`, không nhắc Claude. Chữ "AI" chỉ là tên tính năng/module (`feat(ai)`, "AI moderation job"), giống tiền lệ Phase 7d. Tác giả là git identity của chủ dự án. |

### Decision §11 — kiểm tra từng mục

| Mục | Kết quả |
|---|---|
| An toàn upload ảnh | `image-info.ts` đọc loại từ magic bytes (PNG có IHDR đầu + IEND cuối; RIFF/WEBP với kích thước RIFF = kích thước file, VP8/VP8L/VP8X), bỏ qua tên file và mime khai báo; ≤ 1 MB (multer `fileSize` + kiểm tra lại); 200–2000 × 150–1400; SVG/text bị `IMAGE_INVALID`. Trả về với `nosniff`, `Content-Disposition: inline`, cache `public…immutable` chỉ khi PUBLISHED, `private, no-store` cho tác giả/admin. Ảnh của ý tưởng ẩn → 404 với người khác; frontend tải ảnh ẩn bằng token (blob). ✔ |
| Chữ người dùng | Không có `dangerouslySetInnerHTML` nào trong frontend. `UserText` chỉ tạo link cho http(s), bỏ URL có `user:pass@`, `rel="noopener noreferrer nofollow ugc"`, `target="_blank"`. Server bỏ ký tự điều khiển và ký tự đảo chiều chữ. ✔ |
| Quyền xem theo trạng thái | `visibility.ts` (`PUBLIC`, `visibleTo`, `canSee`, `canEdit`) được dùng cho feed, chi tiết, ảnh, bình luận, like, báo cáo, tìm kiếm, hồ sơ, số đếm, popular SQL (`PUBLIC_SQL`). Còn vài chỗ tự so `status === 'PUBLISHED'` (Issue 4). ✔ |
| Quyền sửa/xoá/admin | Sửa/xoá: `lockOwn` → người khác nhận `*_NOT_FOUND`. Admin: `AdminGuard` → `FORBIDDEN`; khách → `UNAUTHENTICATED`. ✔ |
| Bộ đếm | `like_count` đổi theo số dòng thật sự ghi (`createMany skipDuplicates`/`deleteMany`) trong cùng transaction; `comment_count` qua `changeStatus` (chỉ đếm bình luận PUBLISHED); có khoá dòng `FOR UPDATE`. ✔ |
| Thông báo | Dedupe bằng UNIQUE (`user_id`,`dedupe_key`) + `skipDuplicates`; chỉ gửi socket cho dòng đã ghi, sau commit; loại người tự làm; không báo cho người không mở được bài; ≤ 1000 follower mới nhất, chạy nền. ✔ |
| Không lộ email/id/role | `authorSelect`/`profileCardSelect` chỉ có `username`, `displayName`, `bio`; `joinedAt` theo tháng. Payload AI chỉ có `{id: số thứ tự trong lô, text}`. ✔ |
| AI moderation | Một lần cho mỗi `content_hash` (`mod_input_hash`), ≤ 30/lần chạy, lô ≤ 10, budget `llm:moderate` 100, tối đa 3 lần thử rồi `SKIPPED`, 429/5xx/timeout dừng lượt chạy. Chỉ job `ai-moderate` gọi; không handler nào gọi Gemini. CI dùng `LLM_PROVIDER: mock`. ✔ |
| Budget 0 | `isEnabled(key)` = false khi limit 0 → `hasWork()` false, không đếm, không làm `/health` thành `budget_exhausted`; `AI_BUDGET_COIN_TRANSLATE` mặc định 0 (env, `.env.example`, ARCHITECTURE §10.1, AI.md). Có unit test. ✔ |
| Rate limit | 5 ý tưởng/giờ, 20 minds/giờ, 30 bình luận/10 phút, 120 react/phút, 20 báo cáo/ngày; chỉ tính yêu cầu hợp lệ; `RATE_LIMITED` + `Retry-After`. ✔ |
| CASCADE khi xoá user | Mọi FK tới `users` là CASCADE; có integration test xoá dòng user. ✔ |
| Seed cộng đồng | Chỉ chạy khi host của `DATABASE_URL` là `localhost`/`127.0.0.1`/`[::1]`; chạy 2 lần không đổi gì; `demo@example.com` có username `demo`. ✔ (xem Issue 6 về mâu thuẫn với Phase 8) |
| Thiết kế | Đã dừng chờ duyệt, 4 thay đổi đã áp dụng, ảnh `-v2` có. ✔ |

### Các sai lệch builder tự khai (PROGRESS log 7e)

| Sai lệch | Đánh giá |
|---|---|
| Nút trong hàng đợi của mục vẫn công khai ghi "Giữ lại" thay vì "Khôi phục" (cùng hành động) | Chấp nhận. Mục bị ẩn vẫn ghi "Khôi phục" như AC-COMM-10. |
| Khách không có menu "⋯" | Chấp nhận. Khách không báo cáo/sửa được; AC không yêu cầu menu cho khách. |
| Ẩn/xoá bài thì xoá tiêu đề và trích dẫn khỏi thông báo của người khác | Chấp nhận (bảo vệ riêng tư tốt hơn); câu thông báo vẫn có bản dự phòng theo symbol trong cả hai ngôn ngữ. Khôi phục bài không đưa tiêu đề trở lại — không ảnh hưởng AC. |
| Nội dung seed được coi là đã duyệt, không tốn lượt AI | Chấp nhận (chỉ dữ liệu local; đã ghi ở DATABASE.md §6). |
| Header site thu hẹp padding và ẩn tên hiển thị khi hẹp (vì menu thứ 4 làm tràn ở 1024 px) | Chấp nhận. AC-UI-09/11/12 vẫn qua, không đổi token. |

## Issues

1. **Minor** · `e2e/tests/community/limits.spec.ts:37` · Test AC-COMM-11 mở `/ideas?tab=popular` và `/ideas?symbol=BTCUSDT`, nhưng app dùng tham số `?sort=popular` và `?coin=BTCUSDT` (`frontend/src/features/community/lib/feed.ts`). Hai lần mở này chỉ là feed "Mới nhất" lặp lại, nên tab "Phổ biến" và bộ lọc coin trên `/ideas` chưa thật sự được kiểm tra là không hiện nội dung bị ẩn.
   Nói đơn giản: test tưởng là đã thử tab "Phổ biến" nhưng thật ra gõ sai địa chỉ. Code hiện đúng (trang chủ và integration test đã phủ phần này), chỉ cần sửa địa chỉ thành `/ideas?sort=popular` và `/ideas?coin=BTCUSDT`.

2. **Minor** · `e2e/tests/community/reactions.spec.ts:57` · AC-COMM-06 yêu cầu "no button on your own profile/ideas". Test chỉ kiểm tra hồ sơ của chính mình (và một mind), không mở trang ý tưởng của chính mình để xác nhận không có `follow-button`.
   Nói đơn giản: code đã ẩn nút đúng (`FollowButton` trả `null` khi là chính mình), nhưng test thiếu một bước: mở `/ideas/<id của mình>` và kiểm tra `follow-button` có số lượng 0.

3. **Minor** · `docs/API.md:249` (chú thích của `PostStatus`) và `:259` (`Comment`) · Chú thích nói người không phải tác giả/admin "chỉ nhận `'published'`", nhưng một bình luận gốc bị ẩn/gỡ mà còn câu trả lời được trả về cho mọi người với `status: 'hidden'`/`'removed'` (body và author là `null`; `community.int-spec.ts:140` kiểm tra đúng như vậy). Tài liệu và code mâu thuẫn.
   Nói đơn giản: người lạ vẫn biết bình luận đó "bị ẩn" hay "bị gỡ". Cần chọn một: sửa chú thích trong API.md cho đúng hành vi hiện tại, hoặc trả về cùng một trạng thái (ví dụ `'deleted'`) cho người không có quyền xem.

4. **Minor** · `backend/src/modules/community/community-notifier.service.ts:78` và `:87`, `backend/src/modules/community/ideas.service.ts:109` · Các chỗ này tự viết lại luật "ai được xem" bằng `status === 'PUBLISHED'` thay vì dùng `visibility.ts`. `backend/CONTEXT.md` dòng 73 ghi "never write `status: 'PUBLISHED'` somewhere else" và decision/yêu cầu review muốn mọi luật xem đi qua `visibility.ts`. Hiện chưa gây lỗi.
   Nói đơn giản: luật đúng, nhưng nằm rải rác; sau này sửa luật ở một chỗ có thể quên chỗ kia. Nên thêm một helper trong `visibility.ts` (ví dụ `isPublic(item)` / dùng `canSee`) và gọi nó ở 3 chỗ này.

5. **Minor** · `docs/PROGRESS.md` mục Phase 7e (dòng 439–440) · Không có dòng log cho mục 0 (`docs: open phase 7e community`), và log không ghi lại việc chủ dự án đã cho phép các sửa SPEC ngoài decision §8 (route `/minds/:id`, ngoại lệ §1, câu §2, đuôi AC-NOTIF-02/03 và AC-ALERT-11). Dòng log cuối còn ghi "SPEC.md only the edits authorized for item 0". CLAUDE.md (Definition of Done 4) yêu cầu liệt kê mọi thay đổi tài liệu trong log.
   Nói đơn giản: các sửa đó đã được phép, nhưng trong repo không có chỗ nào ghi lại là ai cho phép và khi nào. Cần thêm một dòng log liệt kê các sửa này và ngày chủ dự án đồng ý.

6. **Minor** · `docs/PROGRESS.md:458` (Phase 8) ↔ `backend/prisma/seed.ts:10`, `docs/DATABASE.md:1123` · Phase 8 ghi "seed demo data (incl. community samples) on production", trong khi Phase 7e cố ý chặn seed cộng đồng với mọi database không phải local ("any other database gets only the demo user"). Hai tài liệu mâu thuẫn; hiện code đúng với decision 7e.
   Nói đơn giản: Phase 8 sẽ không làm được bước này nếu không có quyết định mới. Điều phối viên nên quyết trước: bỏ phần "community samples" khỏi Phase 8, hoặc cho phép một cách seed riêng có kiểm soát.

## Tóm tắt cho chủ dự án

- Kết quả: **PASS**. Phase 7e (ý tưởng, minds, bình luận, thích, theo dõi, bình chọn, báo cáo, hàng đợi kiểm duyệt, AI kiểm duyệt) làm đúng decision; CI xanh trên commit cuối; lint và unit test (backend 582, frontend 265) tôi đã chạy lại và đều qua.
- Các điểm an toàn quan trọng đều đạt: ảnh chỉ nhận PNG/WebP thật, chữ người dùng luôn hiện dạng chữ, bài bị ẩn không lộ ra ngoài, hồ sơ công khai không có email/id/role, AI chỉ đọc mỗi nội dung một lần và không bao giờ chạy khi bạn mở trang.
- Có 6 lỗi nhỏ (2 chỗ test còn hở, 1 chỗ tài liệu API mâu thuẫn, luật xem bài viết lặp ở 3 chỗ, log thiếu ghi chép, kế hoạch Phase 8 mâu thuẫn với seed) — không chặn merge.
- Trước khi merge vẫn cần làm các việc của bạn trong decision §12: kiểm tra `SHOW server_encoding;` = `UTF8` trên Railway và sao lưu `pg_dump`; sau merge thì đặt tài khoản của bạn thành admin.
- Tôi chưa kiểm tra được `POST /test/reset` trên app thật vì mạng của tôi bị chặn tới Railway; `/health` thì vẫn bình thường.
