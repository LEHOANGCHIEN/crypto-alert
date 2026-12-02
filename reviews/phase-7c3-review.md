# Review — Phase 7c3 "Forgot password + email verification" (branch `phase-7c3-email`)

Ngày: 2026-12-02 · Reviewer: độc lập, read-only · Commit được review: `8930900` (code cuối: `2eaa7fe`)
Nguồn đối chiếu: `reviews/phase-7c3-email.decision.md` (gồm §14), `phase-7a-foundation.decision.md`, `phase-7c2-google-auth.decision.md`, SPEC/API/DATABASE/ARCHITECTURE/DATA-SOURCES/PROGRESS/TRACEABILITY, CLAUDE.md, hai file CONTEXT.

## VERDICT: PASS

Không có lỗi Blocker hay Major. Có 2 lỗi Minor (bên dưới).

## Issues

1. **Minor** · `docs/API.md` dòng 250 (bảng §3.1, `POST /auth/resend-verification`) so với `reviews/phase-7c3-email.decision.md` dòng 44 (§4).
   Decision ghi quyền truy cập là `user + cookie`, API.md ghi `user`; code (`backend/src/modules/auth/email-auth.controller.ts`, `resendVerification`) chỉ dùng `JwtAuthGuard`, không đọc cookie. Đây là sai lệch chưa được khai báo trong log PROGRESS.
   Hai tài liệu đang nói khác nhau về việc endpoint này có cần cookie hay không. Về bảo mật không có hại (endpoint chỉ gửi email cho chính user đã đăng nhập), nhưng tài liệu phải thống nhất: hoặc ghi nhận "user" là đúng trong file decision, hoặc sửa API.md + code theo "user + cookie".

2. **Minor (bảo mật, rủi ro thấp)** · `backend/src/modules/auth/email-account.service.ts` dòng 26–38 (`forgotPassword`).
   Với địa chỉ có tài khoản, request chờ ghi token (một transaction gồm `SELECT … FOR UPDATE`, `deleteMany`, `updateMany`, `create`) rồi mới trả lời; với địa chỉ không tồn tại thì chỉ có một `SELECT`. Nội dung response giống hệt nhau (`200 null`, đã kiểm tra), nhưng thời gian trả lời chênh nhau vài ms.
   Kẻ tấn công đo thời gian nhiều lần có thể đoán email nào đã có tài khoản (bucket `email` 5 lần/phút/IP làm việc này chậm lại nhưng không chặn hẳn). Code đang làm đúng câu chữ của decision §1 ("the token row is written in the request"), nhưng chưa đạt mục tiêu ghi ngay trong câu đó ("the response time does not depend on whether the account exists"). Cách sửa gợi ý: đưa cả bước ghi token vào phần chạy nền sau response (cùng chỗ gửi mail), hoặc ghi rõ hạn chế này trong ADR-19 như một rủi ro đã chấp nhận.

## Những gì đã kiểm tra

### CI và `npm run check`
- GitHub Actions trên `phase-7c3-email`: run `46849065917` cho **`8930900` (commit mới nhất, chỉ đổi docs) = success**, attempt 1, job `check` không có bước nào lỗi. Run `46847052034` cho `089c8a5` = success (khớp log PROGRESS). Run của `2eaa7fe` bị `cancelled` vì có commit mới hơn đẩy lên (concurrency), không phải lỗi.
- `npm run check` trên máy review (sandbox): **typecheck** frontend + e2e OK; backend: `prisma generate` bị môi trường chặn (EPERM khi xoá file trong `node_modules/.prisma`), nên tôi chạy `tsc -p tsconfig.check.json` trực tiếp với Prisma client đã sinh sẵn (có `emailVerifiedAt`/`EmailToken`) → 0 lỗi. **lint** OK (0 lỗi; 1 warning có từ trước ở `ScrollManager.tsx`, file này không đổi trong phase). **Unit**: backend Jest 42 suites / 314 tests pass; frontend Vitest 213 tests pass. **Integration + Playwright**: sandbox không có Postgres/Docker → không chạy được; dựa vào CI (bước Integration tests và End-to-end tests đều success trên `8930900`).
- `npm run secrets:check -- --all`: OK (658 file). Chuỗi `xkeysib-…` duy nhất trong diff là key giả tạo trong `env.spec.ts` để chứng minh key không bị in ra.

### AC-EMAIL-01…07 (`e2e/tests/core/email.spec.ts`)
- Có đúng 7 test, mỗi test mở đầu bằng đúng ID; không có `skip`/`fixme`/`only`.
- Đã đối chiếu từng bước với SPEC: 01 (link quên mật khẩu, 1 mail tới `demo@example.com`, tiêu đề tiếng Việt, link `…/reset-password#token=<43>`, token biến khỏi thanh địa chỉ, toast, mật khẩu cũ `INVALID_CREDENTIALS`, mật khẩu mới đăng nhập được, phiên ở browser B bị đăng xuất); 02 (body `200 null` giống từng byte cho email có/không có tài khoản, không có mail cho email lạ, tài khoản chỉ có Google nhận mail và đặt được mật khẩu, cửa sổ 60 s, request thứ 6 → `RATE_LIMITED` trên UI + 429 trên API trong khi login vẫn 200, body 4 endpoint không chứa token/hash); 03 (link đã dùng, hết hạn, bị thay thế, sai mục đích, mật khẩu yếu rồi dùng lại cùng link); 04 (đăng ký tiếng Anh, banner, mail tiếng Anh, xác minh khi đã đăng xuất, `emailVerified:true`, `email-verified-status`, link dùng lần 2 bị từ chối); 05 (gửi lại, link cũ hết hiệu lực, lần bấm 2 → `RATE_LIMITED`, user chưa xác minh vẫn thêm watchlist/tạo alert được, demo → `EMAIL_ALREADY_VERIFIED`); 06 (tắt provider: ẩn link, `forgot-unavailable`, không banner, outbox rỗng, API → `EMAIL_UNAVAILABLE` 503); 07 (liên kết Google vào tài khoản chưa xác minh: `hasPassword:false`, `emailVerified:true`, `identities:["google"]`, mật khẩu cũ bị từ chối, phiên cũ bị đăng xuất; user Google mới đã xác minh, không banner). Không thấy assertion nào hời hợt hay bị nới lỏng.
- TRACEABILITY: 135 dòng AC, tóm tắt "135 ACs · passing 133 · pending 2", 7 dòng AC-EMAIL ghi đúng file và tiêu đề test.

### Hợp đồng và quy tắc
- **SPEC.md**: chỉ thay đổi đúng §9 (C5, §1 out of scope, tiêu đề F1, AC-EMAIL-01…07 sau AC-OAUTH-05, dòng Security §6). Không có thay đổi nào khác.
- **API.md**: 3 mã lỗi (400/409/503) khớp `error-codes.ts`; `UserMe.emailVerified`, `Providers.email`, `sources.email`; 4 endpoint + câu về register; §3.1.1 quy tắc liên kết; §3.1.2; §3.8 có 4 test endpoint (gồm `reset-limits`) + câu reset + `EMAIL_PROVIDER` trong điều kiện; §5 key dịch. Chỉ lệch ở Issue 1.
- **DATABASE.md + migration** `20261202081708_phase7c3_email`: enum, cột `users.email_verified_at` timestamptz(3), bảng `email_tokens` (`token_hash` CHAR(64) UNIQUE, index `(user_id, purpose)`, FK ON DELETE CASCADE), backfill `UPDATE … WHERE id IN (SELECT user_id FROM user_identities)` nằm cuối cùng migration. Đây là migration mới (`migrate dev`), không sửa migration cũ, không dùng `db push`. Phần thay đổi khác trong `schema.prisma` chỉ là format lại khoảng trắng. Seed: demo đã xác minh.
- **CLAUDE.md**: MUST 7 đã thêm `account email (EmailProvider)`; mọi việc gửi mail đều đi qua `EmailProvider`. Biến môi trường mới có trong `.env.example`, ARCHITECTURE §10.1, CI và `e2e/start-server.mjs`.
- **Không thêm dependency**: không có `package.json`/lock nào thay đổi; chỉ dùng `node:crypto` + `fetch`. Bốn file `package.json` là JSON hợp lệ; các script mà CLAUDE.md Commands dùng không bị đổi.
- **PROGRESS**: mục Phase 7c3 đã tick đủ checklist §11, dòng trạng thái 7c3, có log line (deviations, các assertion "old → new", CI run).
- **Commits**: 8 commit đều theo Conventional Commits (`docs:`/`feat:`/`test:`); `git log main..phase-7c3-email --format=%B` không chứa "Co-Authored-By", "Generated with", Claude hay AI.

### "Check specifically" (decision §13)
- Raw token không bao giờ được lưu, log hay trả về: DB chỉ giữ SHA-256 hex (integration test so `SELECT *` với raw token); log chỉ có `{ purpose, userId, provider, result }`; mọi body thành công đều là `null`.
- Token chỉ nằm trong fragment: link được tạo dạng `…#token=`; không tìm thấy `?token` ở backend/frontend; trang đọc fragment rồi `history.replaceState` ngay, sau đó POST token trong JSON body.
- Dùng một lần, atomic, trong cùng transaction với tác dụng: `UPDATE … WHERE used_at IS NULL AND expires_at > now() RETURNING user_id` chạy bên trong `$transaction` của reset/verify; integration test chạy 3 request song song → kết quả `[200, 400, 400]`.
- Chỉ link mới nhất có hiệu lực: `issue()` khoá dòng user (`FOR UPDATE`) rồi đánh dấu các token cũ chưa dùng của cùng mục đích là đã dùng.
- Reset thu hồi mọi refresh token: có, trong cùng transaction.
- Forgot-password: response giống hệt nhau cho email có tài khoản / không có / chỉ có Google, và không chờ provider (test với delay 1,5 s trả lời < 1 s). Riêng thời gian xử lý: xem Issue 2.
- Bucket `email` riêng (`EmailRateLimitGuard`, prefix `email:`, giới hạn `EMAIL_RATE_LIMIT_PER_MINUTE`); cửa sổ 60 s cho từng địa chỉ (forgot) và từng user (resend). Email lúc đăng ký không bắt đầu cửa sổ resend (§14).
- Xác minh mềm: không có guard nào chặn user chưa xác minh; AC-EMAIL-05 chứng minh watchlist + alert vẫn chạy.
- Quy tắc liên kết Google §5: tài khoản chưa xác minh → `passwordHash = NULL`, thu hồi mọi phiên, `emailVerifiedAt = now()`; tài khoản đã xác minh giữ nguyên hành vi 7c2; user Google mới được xác minh luôn; có integration test cho trường hợp rollback.
- `EMAIL_PROVIDER=mock` bị từ chối khi `NODE_ENV=production` (zod refine + test); test endpoint yêu cầu `EMAIL_PROVIDER=mock`.
- `BREVO_API_KEY` không bao giờ bị log hay in ra: lỗi chỉ mang mã `HTTP_<status>`/`TIMEOUT`/`NETWORK`; thông báo env không lộ key (có test).
- Request tới Brevo đúng mẫu: `POST https://api.brevo.com/v3/smtp/email`, header `api-key`, `AbortSignal.timeout(10_000)`, body `{sender, to, subject, htmlContent, textContent}` (có unit test với fetch giả).
- HTML escape `displayName` (và cả link); không có ảnh, script hay tracking. Footer có tên đề tài khớp CLAUDE.md và `APP_PUBLIC_URL`.
- StrictMode không thể POST token hai lần: `useFragmentToken` giữ lần đọc đầu bằng ref; `VerifyEmailPage` có ref `started`; trang reset chỉ POST khi bấm submit. `main.tsx` có bật StrictMode.
- Test auth / OAuth / profile cũ không bị nới lỏng: chỉ đổi đúng các chỗ ghi trong §11 (`errors.spec` 22 → 25 và thêm kiểm tra status, `env.spec` mở rộng, `providers` thêm `email` vẫn dùng `toEqual` chặt, `auth.service.spec` thêm 1 tham số constructor). Các file AC-AUTH/AC-PROF e2e không bị sửa.

### Các sai lệch builder đã khai báo
1. `POST /test/email/reset-limits`: được chấp nhận ở decision §14; có trong API §3.8; chỉ chạy khi test endpoint được bật (mock). Test chỉ dùng nó **sau khi** đã kiểm tra xong cửa sổ 60 s / giới hạn tương ứng (AC-EMAIL-02), hoặc để tạo yêu cầu reset thứ hai (AC-EMAIL-03). AC-EMAIL-05 không dùng, nên `RATE_LIMITED` vẫn được kiểm tra thật. **Chấp nhận.**
2. Lỗi trường `token` dùng lại `INVALID_TYPE`/`TOO_SHORT`/`TOO_LONG`: được chấp nhận ở §14, có ghi trong API §3.1.2. **Chấp nhận.**
3. Xử lý `hashchange` khi chỉ đổi phần `#` trên cùng trang: chỉ là chi tiết frontend, không đổi hợp đồng nào. Trường hợp này được e2e đi qua thật (AC-EMAIL-03 mở link mới trong khi đang ở `/reset-password`); token vẫn bị xoá khỏi URL. **Chấp nhận.**
- Các assertion "old → new" trong log khớp với diff và với danh sách §11; không cái nào làm AC dễ qua hơn.

### App đang chạy (v0.7.3.1, chưa deploy 7c3)
- `GET /api/v1/health` → `status: ok`, `db: up`, `marketData.provider: binance`, `connected: true`; `sources` chỉ có catalog/derivatives/sentiment (chưa có `email`, đúng vì 7c3 chưa deploy).
- `POST /api/v1/test/reset` → **404** `NOT_FOUND`. ✔
- (Sandbox không gọi được host Railway qua curl, nên tôi gọi bằng `fetch` trong trình duyệt tích hợp, mở trên chính domain của app.)

## Tóm tắt cho chủ dự án
- Phase 7c3 (quên mật khẩu + xác minh email qua Brevo) **ĐẠT (PASS)**: CI xanh trên commit mới nhất, đủ 7 test AC-EMAIL và các test đều kiểm tra thật.
- Các điểm bảo mật quan trọng đều làm đúng: token chỉ lưu dạng băm, mỗi link dùng được một lần, link nằm sau dấu `#`, đặt lại mật khẩu thì đăng xuất mọi phiên, và lỗ hổng "đăng ký trước email của người khác" của 7c2 đã được đóng.
- Có 2 lỗi nhỏ: tài liệu API ghi quyền của endpoint "gửi lại email" khác với file decision; và trang quên mật khẩu trả lời chậm hơn vài ms khi email có tài khoản (rủi ro thấp).
- Trước khi merge, bạn vẫn cần tự làm các bước Brevo ở decision §12 (tạo key, xác minh người gửi, tắt chặn IP) và tự đặt biến môi trường trên Railway. Không dán key vào chat.
