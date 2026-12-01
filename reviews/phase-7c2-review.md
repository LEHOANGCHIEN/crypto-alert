# Review Phase 7c2 — Google sign-in (+ O1 mô tả coin tiếng Việt)

Ngày: 2026-12-02 · Reviewer: Opus 5.5 + High (phiên chỉ đọc) · Branch `phase-7c2-google-auth`, HEAD `45df4e3` (working tree sạch, trùng `origin/phase-7c2-google-auth`)
Nguồn chuẩn: `reviews/phase-7c2-google-auth.decision.md` (§0–§10), sau đó SPEC / API / DATABASE / ARCHITECTURE.

VERDICT: **PASS** (0 Blocker, 0 Major, 5 Minor)

## Đã kiểm tra

| Hạng mục | Kết quả |
|---|---|
| CI | Run `46714749841` cho `45df4e3` (commit mới nhất): **success**, attempt 1, event push (không re-run tay). Mọi bước xanh: secrets `--all`, typecheck, lint, unit, integration, build, e2e. Hai run trước (`cc2c3ef`, `a53561e`) cũng xanh, attempt 1. |
| `npm run check` trên máy review | Môi trường chặn một phần: `prisma generate` lỗi `EPERM unlink` (sandbox không cho xoá file) và không có Postgres → **không chạy được integration + Playwright**, dựa vào CI. Phần chạy được đều OK: `tsc` backend (chạy trực tiếp `tsc -p tsconfig.check.json`, client Prisma trong máy đã có `UserIdentity`/`descriptionVi`), typecheck frontend + e2e, lint toàn bộ, Jest 300/300, Vitest 198 test (28 file), `secrets:check --all` OK (623 file). |
| Sửa SPEC | Chỉ đúng các chỗ decision cho phép: C5, heading F1 (§10), out-of-scope, AC-OAUTH-01…05 (so từng dòng với decision §5: **giống hệt**), câu AC-COIN-04 và AC-SYM-08 (§9). Không có thay đổi SPEC nào khác (15 dòng +/-). |
| Doc khác | API.md, DATABASE.md, ARCHITECTURE (§6, §10.1, ADR-18), CLAUDE.md MUST 7 (đúng nguyên văn §3), DATA-SOURCES dòng `localization=true` (được §10 chấp nhận), PROGRESS, TRACEABILITY, frontend/CONTEXT.md, `.env.example` (5 biến mới). Nhất quán giữa các file (endpoint, mã lỗi, type, cookie, env). Một chỉnh sửa ngoài danh sách: xem Issue 5. |
| Migration / DB | 2 migration mới (`phase7c2_google_auth`, `phase7c2_profile_vi` có thêm `UPDATE coin_profiles SET updated_at='1970-01-01'`); **không sửa migration đã áp dụng**; `users.password_hash` NULL; `user_identities` đúng §4 (UNIQUE `(provider, subject)`, index `user_id`, FK CASCADE); không có BigInt. |
| Dependency | Không đổi `package.json` / lock nào. `simple-icons` đã có từ trước. Chỉ dùng `node:crypto` + `fetch`. |
| Commit | 8 commit Conventional Commits; không có `Co-Authored-By`, "Generated with", Claude/AI. |
| Secret grep | `git log -p main..phase-7c2-google-auth \| grep -nE "CG-…\|GOCSPX-"` **không rỗng**: 1 dòng là hằng số giả trong test — xem Issue 1. Không có secret thật. |
| Live app | `GET /api/v1/health` → `status: "ok"` (bản 7c; nguồn `catalog` đang `stale` lỗi `NETWORK` — của bản đang chạy, không thuộc phase này). Không POST lên production. |

### Bảo mật (mục 5 của yêu cầu)

| Yêu cầu | Kết quả | Vị trí |
|---|---|---|
| state, PKCE verifier, nonce: 32 byte `randomBytes`, base64url; challenge S256 | Đạt (unit test RFC 7636 appendix B) | `identity/state-cookie.ts` |
| state so sánh constant-time; nonce kiểm trong ID token | Đạt (`safeEqual` = `timingSafeEqual` sau khi so độ dài) | `google-auth.controller.ts` callback, `identity/id-token.ts` |
| Cookie `oauth_google`: HMAC-SHA256 + so sánh constant-time, `exp` kiểm ở server (≤ 600 s), Max-Age 600, HttpOnly, SameSite=Lax, Path `/api/v1/auth/google`, Secure theo `COOKIE_SECURE` | Đạt | `state-cookie.ts`, `google-auth.controller.ts` `cookieOptions()` |
| Cookie bị xoá ở mọi kết quả callback | Đạt — `clearCookie` chạy ngay sau khi đọc, trước mọi nhánh return/throw; integration `expectRefused` kiểm cả nhánh lỗi | `google-auth.controller.ts` callback |
| ID token: iss, aud (+azp khi nhiều aud), exp, nonce, sub; email bắt buộc | Đạt; thiếu một trường hợp azp — xem Issue 2 | `identity/id-token.ts` |
| `email_verified` bắt buộc cho cả tạo mới và liên kết | Đạt (kiểm trước `resolve`, không ghi gì) | callback |
| returnTo chỉ đường dẫn tương đối (`/`, không `//`, `/\`, URL tuyệt đối, ký tự điều khiển, ≤ 512) | Đạt (validate ở `start`, lưu trong cookie đã ký) | `identity/return-to.ts` |
| Không token/code/secret/ID token trong URL, log, body | Đạt — chỉ `code` của Google trên callback; filter chỉ log tên lớp lỗi; integration test spy mọi Logger; `Referrer-Policy: no-referrer` trên callback | `oauth-redirect.filter.ts`, `oauth.int-spec.ts` "logging" |
| Account resolution trong 1 transaction | Đạt (+ thử lại 1 lần khi P2002; test rollback và 2 request đồng thời) | `google-account.service.ts` |
| Lần liên kết đầu tiên với tài khoản có mật khẩu → thu hồi mọi refresh token (decision §10); ADR-18 ghi rủi ro còn lại | Đạt (revoke trong cùng transaction, session Google cấp sau commit; test `REFRESH_TOKEN_INVALID`, lần sau không revoke, rollback trả lại) ; ADR-18 có đoạn "Residual risk" | `google-account.service.ts`, ARCHITECTURE ADR-18 |
| Đăng nhập mật khẩu vào tài khoản không mật khẩu → Argon2 dummy + cùng `INVALID_CREDENTIALS` | Đạt (unit test: đúng 1 lần dummy verify) | `auth.service.ts` login |
| set-password / change-password: `PASSWORD_ALREADY_SET`, `PASSWORD_NOT_SET`, revoke session khác | Đạt (set-password nguyên tử bằng `updateMany … passwordHash: null`) | `auth.service.ts` |
| Production từ chối `AUTH_GOOGLE_PROVIDER=mock`; secret ≥ 32 khi khác `off` | Đạt | `config/env.ts` |
| Test endpoint chỉ khi `ENABLE_TEST_ENDPOINTS=true` và mọi provider (kể cả Google) là mock | Đạt | `config/env.ts` `testEndpointsEnabled`, API.md §3.8 |
| Rate limit: `start` dùng chung bucket với login/register | Đạt (integration: 3 login + 2 start → start thứ 6 bị chặn và login cũng 429) | `auth-rate-limit.guard.ts` |

### O1 (decision §9)
Đạt: `localization=true` (vẫn 1 call/coin), `description_vi` qua cùng `htmlToPlainText` (≤ 3000, rỗng → NULL), migration re-queue các dòng cũ, `SymbolProfile.descriptionVi`, `pickDescription`: vi dùng `descriptionVi`, thiếu thì tiếng Anh + nhãn "Mô tả gốc bằng tiếng Anh" (`profile-description-lang`, FAQ `faq-description-lang`); giao diện tiếng Anh luôn dùng `description`, không nhãn. Fixture: BTC có `vi`, ETH `vi: ""`.

### AC và test
| AC | Test Playwright | Nhận xét |
|---|---|---|
| AC-OAUTH-01 | `core/oauth.spec.ts:16` | Đủ: nút ở /login + /register (nhãn vi, `svg[data-icon=google]`), /alerts → /login → Google → /alerts, tên header, `/users/me` `hasPassword:false` `identities:["google"]`, URL cuối không query/hash/code/token, reload giữ session. |
| AC-OAUTH-02 | `:51` | Đủ: email khác hoa/thường → cùng id, 3 alert + 3 watchlist còn nguyên, `hasPassword:true`; cùng sub email khác → vẫn demo; unverified (email lạ và email demo) → thông báo vi, không cookie, không tạo/không liên kết. |
| AC-OAUTH-03 | `:106` | Gần đủ; thiếu kiểm "no account written" ở Playwright — Issue 3. |
| AC-OAUTH-04 | `:176` | Đủ. |
| AC-OAUTH-05 | `:244` | Đủ. |
| AC-COIN-04 (sửa) | `symbol/coin.spec.ts:281` | Đủ: BTC vi (không nhãn), ETH vi (tiếng Anh + nhãn), en cả hai không nhãn. |
| AC-SYM-08 (sửa) | `symbol/symbol.spec.ts:411` | Đủ: BTC vi 2 câu tiếng Việt, ETH vi 2 câu tiếng Anh + nhãn, BTC en tiếng Anh không nhãn. |

TRACEABILITY: 5 dòng mới đúng file + tiêu đề test; AC-COIN-04 / AC-SYM-08 có ghi chú 7c2. Không có `test.skip/fixme/only`. Phần tóm tắt sai — Issue 4.

Test cũ được sửa ("old → new"): `errors.spec` 20 → 22 (thêm assert 2 mã mới), `env.spec` (thêm case `google`/`off`), `health.int-spec` (chỉ thêm `!`), `auth.int-spec` và e2e AC-AUTH-09 (chỉ bỏ đúng chuỗi `"hasPassword":true|false` rồi vẫn cấm "password"/"hash", thêm assert `hasPassword`), `symbols.int-spec` / parsers spec (thêm `descriptionVi`), AC-COIN-04 / AC-SYM-08. **Không test nào yếu đi.**

### Các deviation trong log PROGRESS
| Deviation | Đánh giá |
|---|---|
| `exchange(code, codeVerifier, redirectUri, nonce)` | Được §10 chấp nhận. OK. |
| Test endpoint cần thêm `AUTH_GOOGLE_PROVIDER=mock`; production từ chối `mock` | Được §10 chấp nhận; có trong API.md §3.8, ARCH §10.1, env.spec. OK. |
| Migration riêng `phase7c2_profile_vi` | Được §10 chấp nhận; DATABASE §3.5 mô tả. OK. |
| DATA-SOURCES dòng 36 `localization=true` | Được §10 chấp nhận. OK. |
| Login API trong AC-OAUTH-02 tính 1 lượt rate limit, các đoạn tách bằng `resetApp` | Chi tiết test, không quá giới hạn 5. OK. |
| Test id `faq-description-lang` | Hợp lý ("same rule for the FAQ"), đã ghi trong frontend/CONTEXT.md. OK. |
| `secrets:check` chỉnh 2 hằng số spec, scanner không đổi | Đúng là `scripts/check-secrets.mjs` không đổi. Nhưng còn 1 hằng số khớp grep của reviewer — Issue 1. |
| Không khai báo trong log nhưng thấy trong code: `RefreshCookieService` tách ra (thuộc tính cookie giữ nguyên), redirect URI rỗng cũng = off (chặt hơn decision, có ghi ARCH §10.1) | OK. Riêng hàng "Rate limit" ARCH §6 — Issue 5. |

## Issues

1. **Minor** · `backend/src/modules/auth/identity/google.provider.spec.ts:5` (commit `641034b`) · `const SECRET = 'GOCSPX-super-secret-value';` làm lệnh grep bắt buộc rỗng (`GOCSPX-`) trả về 1 dòng. Đây là giá trị giả trong unit test (secret thật của Google có dạng `GOCSPX-` + 28 ký tự ngẫu nhiên), không phải lộ secret, nên không cần viết lại lịch sử git. Sửa: đổi thành giá trị không khớp mẫu, ví dụ `'test-client-secret-value'` (các assert trong file dùng biến `SECRET` nên tự theo).
   *Tiếng Việt đơn giản:* Trong file test có một "mật khẩu Google giả" trông giống mật khẩu thật, nên công cụ dò secret của bạn báo động nhầm. Chỉ cần đổi tên giá trị giả đó.

2. **Minor** · `backend/src/modules/auth/identity/id-token.ts:38-45` · Khi `aud` là chuỗi, trường `azp` (nếu có) không được so với client id; chỉ kiểm `azp` khi `aud` là mảng. OIDC Core §3.1.3.7 mục 5 ("SHOULD"). Tôi không xếp Major vì decision §1 chỉ yêu cầu `aud = client id`, phần nhiều-audience đã kiểm `azp`, và ID token được lấy thẳng từ token endpoint của Google bằng chính `client_secret` của app qua TLS, nên không có đường tấn công thực tế. Sửa: sau khối kiểm `aud`, thêm `if (c.azp !== undefined && c.azp !== expected.clientId) throw new IdentityError('ID_TOKEN_AUD');` và một case unit test `{ aud: CLIENT, azp: 'other' }` → `ID_TOKEN_AUD`.
   *Tiếng Việt đơn giản:* Khi kiểm "vé đăng nhập" của Google, code chưa kiểm thêm một ô phụ trong một trường hợp hiếm. Hiện không gây lỗ hổng thật, thêm 1 dòng cho đúng chuẩn.

3. **Minor** · `e2e/tests/core/oauth.spec.ts:122-147` (AC-OAUTH-03) · SPEC nói 3 trường hợp (sai `state`, không có cookie, `fail-next`) phải "no account written", nhưng test Playwright không kiểm điều này; riêng trường hợp sai `state` chỉ kiểm header `Location`, không kiểm thông báo tiếng Việt trên `/login`. Integration test (`oauth.int-spec.ts:276-282`, `expectRefused` đếm user/identity) đã bao phủ, nên rủi ro thấp. Sửa: cuối đoạn fail-next, thêm `expect((await request.post('/api/v1/auth/register', { data: { email: 'google.user@gmail.com', password: 'Passw0rdX1', displayName: 'Google User' } })).status()).toBe(201);` (email mặc định của mock, như cách AC-OAUTH-02 làm); với sai `state`, mở URL đó bằng `page.goto` rồi kiểm `form-error` = `VI_OAUTH.GOOGLE_AUTH_FAILED`.
   *Tiếng Việt đơn giản:* Test tự động đã kiểm "không đăng nhập được", nhưng chưa kiểm "không có tài khoản nào bị tạo ra". Phần này đã có test ở tầng backend; nên bổ sung để test giao diện khớp đúng câu trong SPEC.

4. **Minor** · `docs/TRACEABILITY.md:7` · Tóm tắt ghi "127 ACs · passing 127 · pending 0 · last CI run: … (phase-7c-symbol)", nhưng dòng 91 AC-OPS-02 đang `pending` (Phase 8) và lần CI mới nhất là của `phase-7c2-google-auth`. Lỗi đếm có từ trước (main ghi 122/122) nhưng builder đã viết lại dòng này. Sửa: `**Summary:** 127 ACs · passing 126 · failing 0 · pending 1 · last CI run: see PROGRESS log (phase-7c2-google-auth)`.
   *Tiếng Việt đơn giản:* Dòng tổng kết trong bảng theo dõi AC đếm sai 1 mục và ghi tên phase cũ. Chỉ là sửa chữ.

5. **Minor** · `docs/ARCHITECTURE.md:188` (§6, hàng "Rate limit") · Builder sửa thêm hàng có sẵn này (thêm câu "`GET /auth/google/start` shares the same bucket"), trong khi decision §4 chỉ cho phép 2 hàng mới ở §6; log PROGRESS ghi "§6 two rows" nên chỉnh sửa này không được khai báo. Nội dung đúng và khớp decision §1 + API.md §3.1 (không sửa thì ARCHITECTURE lại mâu thuẫn). Sửa: điều phối viên chấp nhận chỉnh sửa này trong decision file; builder đổi trong log PROGRESS "ARCHITECTURE (§6 two rows" thành "ARCHITECTURE (§6 two new rows + one sentence in the Rate limit row". Không cần đổi nội dung tài liệu.
   *Tiếng Việt đơn giản:* Builder sửa thêm một câu trong tài liệu kiến trúc mà không có trong danh sách được phép và không ghi lại. Câu đó đúng; chỉ cần ghi nhận cho minh bạch.

## Tóm tắt cho chủ dự án
- Phase 7c2 (đăng nhập bằng Google + mô tả coin tiếng Việt) **đạt**: không có lỗi nghiêm trọng, CI xanh cho commit mới nhất, app đang chạy vẫn khỏe.
- Phần bảo mật làm kỹ: chống giả mạo (state, PKCE, nonce, cookie có chữ ký), không lộ mã/token, chỉ liên kết khi Google xác nhận email, tự đăng xuất các phiên cũ khi liên kết lần đầu.
- Có 5 lỗi nhỏ: một giá trị giả trong test trông giống secret, một bước kiểm tra phụ trong vé Google, test giao diện thiếu một ý, dòng tổng kết TRACEABILITY sai, một câu tài liệu sửa mà không ghi lại.
- Trước khi merge, bạn vẫn cần tự tạo OAuth client trên Google Cloud và đặt biến môi trường trên Railway (decision §7); đừng dán secret vào chat.
