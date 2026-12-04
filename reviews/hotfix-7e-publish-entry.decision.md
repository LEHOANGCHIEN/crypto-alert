# Decision — hotfix after 7e: a visible way to publish an idea (owner, 2026-12-05)

Owner: "/ideas has no button to add an idea; not everybody knows they must open Supercharts." Coordinator's error in decision 7e §3 (publishing only from the chart, `/ideas/new` without a snapshot only showed a text). Goes into the same branch `hotfix-idea-length` and the same tag `v0.7.5.1`, BEFORE the merge. Copy this file into `reviews/hotfix-7e-publish-entry.decision.md` and commit it.

## 1. Entry points (button label vi "Đăng ý tưởng" / en "Publish idea", primary button, existing tokens)
- `/ideas`: next to the page title (right side of the title row; below the title on < 768 px). Also inside the empty state ("Chưa có ý tưởng nào." + the button).
- `/symbols/<SYMBOL>/community`, sub-tab Ý tưởng: the same button, preset to that coin. Same in its empty state.
- `/me/ideas` empty state and the user's own profile empty Ideas tab: the same button.
- Header Community menu: add "Đăng ý tưởng" (`/ideas/new`) as the first item, with a one-line description "Chụp biểu đồ và chia sẻ nhận định" / "Capture a chart and share your view". AC-UI-09/11 menu lists change accordingly (3 → 4 items; no href twice).
- Guests clicking any of them → `/login` with return-to `/ideas/new` (with the coin parameter if any).

## 2. `/ideas/new` without a captured chart = step 1 (replaces the "Ý tưởng được đăng từ Siêu biểu đồ" text)
- Short explanation: "Ý tưởng luôn kèm một biểu đồ. Chọn coin và khung giờ, chỉnh biểu đồ như bạn muốn rồi chụp." (+ en).
- Coin select (same component as the minds composer; default `?symbol=` → last symbol → BTCUSDT) and interval pills (the app's chart intervals; default the user's default interval).
- Primary button "Mở biểu đồ để chụp" → `/chart/<SYMBOL>?tf=<interval>&publish=1`.
- Step indicator text "Bước 1/2" / "Bước 2/2" (plain text, no stepper widget).

## 3. Supercharts with `?publish=1` = step 2
- A slim bar at the top of the chart area (same pattern as the idea bar of "Mở biểu đồ này"): "Bước 2/2 · Chỉnh khung giờ, chỉ báo và vùng nhìn như bạn muốn, rồi bấm" + primary button "Chụp biểu đồ và tiếp tục" + text button "Huỷ" (drops `publish` from the URL).
- The primary button runs exactly the existing PublishIdeaButton flow (capture → draft store → `/ideas/new`), which then shows the form (step 2 of the form = existing form with the preview).
- The existing icon button in the chart header stays; at ≥ 1280 px it also shows its text label "Đăng ý tưởng" so it is discoverable.
- `publish=1` changes nothing else (settings, localStorage) and is dropped after the capture, on pair change and on leaving the page.

## 4. Tests and docs
- I, the owner, authorize exactly this docs/SPEC.md edit: append to AC-COMM-02: "; `/ideas` shows a 'Đăng ý tưởng' button (also in its empty state) that leads through `/ideas/new` (coin + interval) to the chart with a capture bar and back to the form with that coin and interval; guests go to `/login` and return to `/ideas/new`". And in AC-UI-09 the Community menu list gains "Đăng ý tưởng (`/ideas/new`)" first. Nothing else in SPEC.
- Playwright: extend AC-COMM-02 with the path /ideas → button → step 1 (choose ETHUSDT, 4h) → chart shows ETHUSDT 4h and the capture bar → capture → `/ideas/new` form shows ETHUSDT · 4h and the preview; guest path; the empty-state button. Update AC-UI-09/11 for 4 Community items. Old → new assertions in the PROGRESS log line. Nothing weakened.
- API.md unchanged (no API change). frontend/CONTEXT.md test ids.

## 5. Design gate (before the merge)
Screenshots (vi, dark and light, 1440×900 and 390×844) into `~/Projects/crypto-alert-pending/publish-entry-preview/`: `/ideas` (with ideas) and `/ideas` empty state, `/ideas/new` step 1, `/chart/BTCUSDT?tf=1h&publish=1` with the bar, `/ideas/new` form with a body-less idea ready to publish. STOP and tell the owner in Vietnamese to send them to the coordinator; merge only after approval.
