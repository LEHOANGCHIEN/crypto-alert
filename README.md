# Crypto Alert

**Xây dựng ứng dụng web theo dõi thị trường tiền mã hóa với biểu đồ kỹ thuật thời gian thực và cảnh báo giá**

Đồ án chuyên ngành — Trường Đại học Công nghệ Thông tin (UIT, ĐHQG-HCM).

**Bản chạy thật:** https://web-production-49fda79f.up.railway.app · [English summary](#english-summary)

![Trang chủ](docs/screenshots/home-dark.png)

## Tính năng

- **Thị trường:** tổng quan, bộ lọc coin (lọc được bằng câu chữ), bản đồ nhiệt, trang riêng cho từng coin (tổng quan, kỹ thuật, mùa vụ, cặp giao dịch, phái sinh, tin tức, cộng đồng).
- **Siêu biểu đồ:** nến thời gian thực (nến / thanh / đường / vùng), khung 1m–1d, chỉ báo MA, RSI, MACD, chụp ảnh biểu đồ.
- **Theo dõi và cảnh báo:** danh sách theo dõi, tối đa 20 cảnh báo giá đang chạy, thông báo trong ứng dụng ngay khi giá chạm mức.
- **Tin tức:** gom từ các trang tin công khai, tóm tắt và gắn coin bằng AI, tìm theo nghĩa và "tin liên quan" (tìm kiếm véc-tơ, RAG), dịch bài sang tiếng Việt.
- **Cộng đồng:** đăng ý tưởng kèm biểu đồ, minds, bình luận, thích, theo dõi người khác, bình chọn xu hướng; kiểm duyệt bằng AI, báo cáo và trang quản trị.
- **Trợ lý AI:** hỏi đáp dựa trên số liệu lấy bằng công cụ (giá, chỉ báo, tin tức, bộ lọc), soạn cảnh báo để người dùng bấm xác nhận.
- **Tài khoản:** đăng ký bằng email hoặc Google, xác minh email, đặt lại mật khẩu, cài đặt hiển thị / ngôn ngữ / múi giờ.
- **Giao diện:** tiếng Việt và tiếng Anh, tối và sáng, dùng được trên điện thoại.

| | |
|---|---|
| ![Siêu biểu đồ](docs/screenshots/chart-indicators.png) | ![Trợ lý AI](docs/screenshots/assistant.png) |
| ![Ý tưởng cộng đồng](docs/screenshots/ideas.png) | ![Cảnh báo giá](docs/screenshots/alerts.png) |

Thêm ảnh trong [docs/screenshots/](docs/screenshots/) (chụp bằng dữ liệu giả lập).

## Dùng thử bằng tài khoản demo

Ở trang đăng nhập, bấm **"Dùng tài khoản demo"**. Trên máy của bạn cũng có thể đăng nhập bằng `demo@example.com` / `Demo@123456` sau khi chạy `npm run db:seed`.

Trên bản chạy thật, đây là một tài khoản dùng chung cho mọi người:

- Dữ liệu được đặt lại mỗi ngày lúc **07:00 giờ Việt Nam** (00:00 UTC).
- Xem, tạo cảnh báo, sửa danh sách theo dõi và đổi cài đặt đều được.
- **Không** đăng ý tưởng, minds, bình luận, thích, bình chọn, báo cáo hay theo dõi người khác; **không** đổi mật khẩu, tên hiển thị hay thông tin tài khoản.
- Trợ lý AI: 5 tin nhắn mỗi ngày; bộ lọc bằng câu chữ: 5 lần mỗi ngày. Hai giới hạn này **tính chung cho tất cả người đang dùng tài khoản demo**.

## Chạy trên máy

Yêu cầu: Node.js 22.12 trở lên và Docker.

```bash
docker compose up -d     # PostgreSQL 16 (pgvector): crypto_alert + crypto_alert_test
cp .env.example .env     # rồi đặt JWT_ACCESS_SECRET (ít nhất 32 ký tự ngẫu nhiên)
npm install
npm run db:migrate
npm run db:seed          # tài khoản demo + nội dung cộng đồng mẫu (chỉ trên máy bạn)
npm run dev              # backend :3000, frontend :5173 → mở http://localhost:5173
```

Không cần khoá API nào để chạy thử: đặt `MARKET_DATA_PROVIDER`, `CATALOG_PROVIDER`, `DERIVATIVES_PROVIDER`, `SENTIMENT_PROVIDER`, `NEWS_PROVIDER`, `NEWS_FULLTEXT`, `LLM_PROVIDER` thành `mock` để dùng dữ liệu giả lập. Ý nghĩa từng biến: [.env.example](.env.example) và [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) §10.1.

Kiểm tra toàn bộ (kiểu, lint, unit, integration, e2e):

```bash
npm run check
```

## Kiến trúc

```
Trình duyệt (React) ──HTTPS /api/v1 + Socket.IO──► Một tiến trình NestJS ──► PostgreSQL 16 (pgvector)
                                                     │
                                                     └─► Binance, CoinGecko, RSS, Gemini, Google, Brevo
```

- Trình duyệt **không bao giờ** gọi API bên ngoài; chỉ máy chủ gọi. (Ảnh trong bài báo được tải thẳng từ trang của nhà xuất bản.)
- Máy chủ giữ **một** kết nối WebSocket tới Binance rồi phát lại cho mọi người qua Socket.IO.
- Mỗi nguồn bên ngoài nằm sau một giao diện riêng, có bản thật và bản giả lập; kiểm thử và CI chỉ dùng bản giả lập.
- Công việc nền lưu dữ liệu vào cơ sở dữ liệu; trang web đọc từ đó nên khởi động lại không làm mất dữ liệu và không tốn thêm hạn mức.
- Kiểm thử: mỗi tiêu chí nghiệm thu có một kịch bản Playwright; GitHub Actions chạy toàn bộ trước khi Railway triển khai.

| Tài liệu | Nội dung |
|---|---|
| [docs/SPEC.md](docs/SPEC.md) | Phạm vi, quy tắc, tiêu chí nghiệm thu |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Kiến trúc, luồng dữ liệu, giao diện, bảo mật |
| [docs/API.md](docs/API.md) | Hợp đồng REST + Socket.IO |
| [docs/DATABASE.md](docs/DATABASE.md) | Lược đồ cơ sở dữ liệu |
| [docs/DATA-SOURCES.md](docs/DATA-SOURCES.md) | Nguồn dữ liệu, hạn mức, ghi công |
| [docs/AI.md](docs/AI.md) | Mô hình, công cụ, RAG, đánh giá trợ lý |
| [docs/TRACEABILITY.md](docs/TRACEABILITY.md) | Tiêu chí → kiểm thử → trạng thái |
| [docs/PROGRESS.md](docs/PROGRESS.md) | Các giai đoạn và nhật ký |

## Công nghệ

TypeScript · NestJS · Prisma · PostgreSQL 16 + pgvector · Socket.IO · React + Vite · Tailwind CSS v4 · TanStack Query · React Router · react-i18next · Lightweight Charts v5 · Jest · Vitest · Playwright · GitHub Actions · Railway (Singapore).

## Nguồn dữ liệu và ghi công

| Nguồn | Dùng cho |
|---|---|
| [Binance](https://www.binance.com/) (spot, dữ liệu công khai) | Giá, nến |
| [Binance Futures](https://www.binance.com/en/futures) | Dữ liệu phái sinh |
| [CoinGecko](https://www.coingecko.com/) | Vốn hóa và thông tin coin |
| [alternative.me](https://alternative.me/crypto/fear-and-greed-index/) | Chỉ số Sợ hãi & Tham lam |
| [CoinDesk](https://www.coindesk.com/), [Cointelegraph](https://cointelegraph.com/), [Decrypt](https://decrypt.co/), [Bitcoin Magazine](https://bitcoinmagazine.com/), [The Block](https://www.theblock.co/) | Tin tức; nội dung thuộc về nhà xuất bản, mỗi tin có liên kết tới bài gốc |
| [Google Gemini](https://ai.google.dev/) | Tóm tắt, dịch, kiểm duyệt, trợ lý, véc-tơ tìm kiếm |
| [NASA's Goddard Space Flight Center](https://svs.gsfc.nasa.gov/30878) | Video nền trang chủ |
| [TradingView Lightweight Charts™](https://www.tradingview.com/lightweight-charts/) | Thư viện biểu đồ |

**Giấy phép biểu tượng:** logo mạng xã hội và Google lấy từ [Simple Icons](https://simpleicons.org/) (CC0); logo LinkedIn lấy từ [Bootstrap Icons](https://icons.getbootstrap.com/) (MIT).

> Thông tin trong ứng dụng chỉ mang tính tham khảo, không phải khuyến nghị đầu tư.

---

## English summary

**Crypto Alert** is a university capstone project (UIT, VNU-HCM): a TradingView-style web app for crypto spot markets, deployed at https://web-production-49fda79f.up.railway.app.

- Market overview, screener, heatmap and per-coin pages; real-time candlestick charts with MA, RSI and MACD.
- Watchlist and price alerts with in-app notifications.
- News with AI summaries and semantic search (RAG), a community (chart ideas, short posts, comments, moderation) and an AI assistant that answers only from tool results and drafts alerts for the user to confirm.
- Vietnamese and English, dark and light, usable on phones.
- **Demo account:** "Use the demo account" on the login page. It is shared, reset every day at 00:00 UTC, cannot post or change account details, and allows 5 assistant messages and 5 text filters per day across all visitors.
- **Stack:** TypeScript, NestJS, Prisma, PostgreSQL 16 with pgvector, Socket.IO, React, Vite, Tailwind CSS, Lightweight Charts; Jest, Vitest and Playwright (one end-to-end test per acceptance criterion) on GitHub Actions; hosted on Railway.
- **Run locally:** the commands under [Chạy trên máy](#chạy-trên-máy); every external source has a `mock` provider, so no API key is needed.

Data sources and licences are listed above. Nothing in the app is investment advice.
