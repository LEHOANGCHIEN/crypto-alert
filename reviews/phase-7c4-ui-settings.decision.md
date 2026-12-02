# Decision — Phase 7c4 "Interface + Settings" (owner request, mockup approved)

Date: 2026-12-02 · Decided by: project coordinator (on behalf of the owner) · Owner approval: scope 2026-12-02 16:58, mockup 2026-12-02 17:31, hero source = NASA video (option B) 17:14.
Direct owner request (coordination rule 5). Parents: `reviews/phase-7a-foundation.decision.md` (shared rules), `reviews/phase-7c2-review.decision.md` (ScrollManager / `#hash` scrolling). Where this file and an older doc/decision differ for this phase, this file wins.
Approved mockup (owner's canvas, not in the repo): every number the builder needs is written below; do not invent other values.

## 0. Scope
**Build:** (1) header + mega-menus without duplicates, one language toggle, theme moved out of the site header; (2) a larger rem-based type scale and a Settings page (`/settings`) with font size, theme incl. "system", reduce motion, language, timezone, number format, default chart interval; (3) restrained visual rules (radius, shadows only on floating layers, short purposeful motion); (4) a full-screen home hero with a looping NASA "Black Marble" globe video; (5) a `/watchlist` page (the approved Products menu lists it).
**Do NOT build:** News/Community menus (7d/7e), new data sources, page transitions, hover-lift/bounce/glow/gradient effects, a 3D/WebGL globe, user-uploaded themes, any new npm dependency (stop and ask if one seems needed).
Phase plan: branch `phase-7c4-ui-settings` from `main` after 7c3 is merged (tag `v0.7.3.2` exists), tag **`v0.7.3.3`**, settings **Sonnet 5.5 + High** (many layout tests), review Opus 5.5 + High.
The owner's taste rule (2026-12-02): "like the big sites, not like AI-made sites that overuse shadows and rounded corners". When in doubt, less.

## 1. Header and menus (site shell; the chart shell header keeps AC-UI-01)
- Site header height **72 px**; logo icon 28 px; search button 360×46 px ("Tìm coin, trang… (Ctrl+K)"); top-menu buttons 46 px high, 17 px text; icons 24 px; avatar 36 px.
- **Products** (2-column panel, 6 items, icon + label + one-line description): Supercharts `/chart/<last symbol>` · Screener `/screener` · Heatmap `/heatmap` · Price alerts `/alerts` · Watchlist `/watchlist` · Notifications `/notifications`. Coin overview leaves the menu (still reached from every coin row, search and the chart header).
- **Markets** (1-column panel, 4 items, all on `/markets/crypto`): Crypto overview `#overview` · Top gainers / losers `#movers` · Derivatives `#derivatives` · Fear & Greed `#fear-greed`. The page gets these four `id`s on the matching sections (global card, gainers/losers lists, derivatives card, Fear & Greed 30-day chart); the 7c2 ScrollManager already scrolls `#hash` targets into view.
- **No href appears in both menus.** Screener and Heatmap are only in Products.
- Right side: **one language button** showing the current language code (`VI` / `EN`, `data-testid="lang-toggle"`, `aria-label` "Đổi ngôn ngữ sang English" / "Switch language to Tiếng Việt") that switches to the other language; bell (logged in); avatar menu (logged in: name, Account `/account`, **Settings** `/settings`, **Theme** item cycling Light → Dark → System, Logout) or, for guests, a settings icon button (`aria-label` "Cài đặt", → `/settings`) + Login/Register. No theme toggle in the site header.
- The chart-shell header (AC-UI-01) keeps its theme toggle; its language control becomes the same `lang-toggle` button.
- Below 1024 px the drawer (MobileDrawer) lists the same items and a Settings link.

## 2. Type scale, tokens, settings-driven root size
- Every text size token becomes **rem**. Root `html { font-size }` = 14 / **16** / 18 / 20 px for Settings font size `sm` / **`md` (default)** / `lg` / `xl` (`<html data-font-size="md">`).
- Site tokens at `md`: meta **14 px** (0.875rem) · table row **15 px** (0.9375rem) · body **16 px** (1rem) · section title **32 px** (2rem) · page title **40 px** (2.5rem) · menu label 17 px · menu description 15 px · card title 19 px · card price 22 px (mono).
- Chart-shell tokens at `md` (denser on purpose): meta 12 px · row 14 px · body 14 px; panel widths of AC-UI-01/05 stay **px** (240/320/340/400).
- Spacing that is in rem scales with the root; fixed layout numbers in ACs (px) are measured at `md` only.
- Radius tokens: chip **4 px**, button/input **6 px**, card/menu/dialog **8 px** (`--radius-site-card` 16 → 8). Only avatars and switches are fully round. *Extended by reviews/phase-7c4-review.decision.md ruling 10:* fully round = avatars, switches, status/unread dots, count badges and thin progress/dominance bars (indicators, not containers); buttons, chips, tabs, inputs, cards stay at their tokens.
- Shadows: **two levels only** — none on cards (1 px border instead); `--shadow-popover` = `0 1px 2px rgba(16,24,40,.06), 0 12px 32px rgba(16,24,40,.12)` (light) for menus, popovers, dialogs, toasts. Dark theme: popovers use `--color-surface-2` + border `#333333` + `0 12px 32px rgba(0,0,0,.6)`; segmented-control selected item = `#333333` background (no shadow).
- Motion tokens: hover color/border 120 ms · menu/popover open: opacity 0→1 + translateY(−4 px→0) 140 ms ease-out · dialog: opacity + scale .98→1 160 ms · toast slide-up 160 ms · skeleton shimmer 1.2 s. **Forbidden:** card lift on hover, bounce, glow, gradient washes, page transitions.
- Reduce motion (§3): `<html data-reduce-motion="true">` sets every duration to 0, stops the shimmer and the hero video (§4). The price flash of AC-MKT-03 stays as an instant 600 ms color change (information, not decoration).

## 3. Settings page `/settings` (public: guests and users)
Layout (desktop): breadcrumb Home › Account › Settings, `h1` "Cài đặt"; left section nav (Display · Language and region · Chart · Account ↗ `/account`), right column of section cards (border, radius 8, no shadow); each row = label + one-line description on the left, control on the right; under 1024 px the nav stacks above. Changes apply **immediately without reload** and are saved immediately (no Save button); footer line "Thay đổi được lưu ngay…".
- **Display:** Font size — segmented Nhỏ / Vừa / Lớn / Rất lớn + live preview box (sample price line + meta line). Theme — segmented Sáng / Tối / Theo hệ thống (`system` follows `prefers-color-scheme` live). Reduce motion — switch (`role="switch"`); effective = switch on **or** OS `prefers-reduced-motion: reduce`.
- **Language and region:** Language (select Tiếng Việt / English). Timezone (select; moved here from `/account`, same validation as today). Number format — segmented `1.234,56` / `1,234.56`; until the user picks one it follows the language (stored as `null`).
- **Chart:** Default timeframe — segmented 1m · 15m · 1h · 4h · 1D (default 1h). Used when `/chart/<symbol>` opens without `?tf`; a `?tf` in the URL still wins (AC-CHART-02 unchanged otherwise).
- Persistence = the AC-I18N-05 rules for every setting: guest → browser storage (one versioned key); user → `PATCH /users/me/settings`; after login the account values override the guest values.
- `/account` keeps profile, password, email verification, linked identities, and shows a link "Cài đặt hiển thị và khu vực →" to `/settings`.

### Data/API
- Migration `phase7c4_settings` (+ DATABASE.md): enum `Theme` gains `system`; `user_settings` gains `font_size` enum `FontSize` {`sm`,`md`,`lg`,`xl`} default `md`; `reduce_motion` BOOLEAN default false; `number_format` enum `NumberFormat` {`comma_decimal`,`dot_decimal`} NULL; `default_interval` VARCHAR(3) default `'1h'` with CHECK in (`1m`,`15m`,`1h`,`4h`,`1d`).
- API: `UserSettings` = `{ locale, theme: 'dark'|'light'|'system', timezone, fontSize, reduceMotion, numberFormat: 'comma_decimal'|'dot_decimal'|null, defaultInterval }`; `PATCH /users/me/settings` accepts each of them (≥ 1 field; `INVALID_ENUM` / `INVALID_TYPE` field codes). AC-THEME-01 default stays **dark** for a first visit.
- All number formatting goes through `frontend/src/shared/format` (rule 5): `numberFormat` overrides the locale's decimal/grouping separators there only.

## 4. Home hero (full screen, NASA video)
- Height = `100svh − 72 px` (header); content centered horizontally **and** vertically; background `#02040a` in both themes (the hero is always dark).
- Content: headline only + two buttons (the subline and the large hero search field are removed; search stays in the header):
  - vi headline "Nắm thị trường trước khi quyết định", written with U+00A0 inside the groups `thị trường` and `trước khi quyết định` so it can break only between them; en "Know the market before you decide" with U+00A0 inside `the market` and `before you decide`. `font-size: clamp(2.5rem, 6vw, 5.25rem)` (84 px at 1440 px), weight 700, letter-spacing −0.03em, line-height 1.04, `text-wrap: balance`, max-width 1000 px, white, `text-shadow: 0 2px 24px rgba(0,0,0,.55)`.
  - Buttons 60 px high, 20 px text, 0 36 px padding, radius 6, gap 16, 48 px under the headline: primary "Mở siêu biểu đồ" (accent) → `/chart/BTCUSDT`; secondary "Xem thị trường" (`rgba(255,255,255,.08)` + 1 px `rgba(255,255,255,.28)` border, white text) → `/markets/crypto`.
- Background media (NASA SVS 30878 "Black Marble 2016 (Rotating Globe)", credit "NASA's Goddard Space Flight Center"; US government work, no NASA logo anywhere):
  - Sources on the owner's disk (never committed): `~/Downloads/BlackMarble_2016_rotate_2160p.mp4` (~108.6 MB) and `~/Downloads/BlackMarble_2016_rotate.png` (~3 MB). Check they exist and their sizes first; missing → stop and ask the owner.
  - `ffmpeg` (check `ffmpeg -version`; missing → stop and ask the owner to run `sudo apt install ffmpeg`). Crop the **upper part of the globe** so the horizon arc spans the full width with its top roughly at the headline's lower line (composition of the approved mockup), never upscaling more than 1.5× the source pixels. Outputs in `frontend/public/media/`: `hero-earth-1920.webm` (VP9, CRF ~34, no audio, 24 fps) and `hero-earth-1920.mp4` (H.264 high, CRF ~26, `-movflags +faststart`, no audio, 24 fps), each ≤ **5 MB**; `hero-earth-960.webm` / `.mp4` each ≤ **2 MB**; `hero-earth-poster.webp` (first frame of the crop, ≤ 250 KB). Loop must be seamless: compare first/last frames; if the source is not exactly one revolution, cut to one revolution. Commit the exact ffmpeg commands as `scripts/build-hero-media.sh` (documented in README later, Phase 8).
  - Markup: `<video autoplay muted loop playsinline preload="metadata" poster="/media/hero-earth-poster.webp" aria-hidden="true">` with `<source>` WebM then MP4; the 960 variants when the viewport is < 768 px (chosen in JS before the element mounts); `object-fit: cover`. Pause when the hero is out of view (`IntersectionObserver`) or the tab is hidden (`visibilitychange`), resume when back.
  - Reduce motion effective (§2/§3) → no `<video>` element; the poster image only.
  - Static serving: `/media/*` with `Cache-Control: public, max-age=31536000, immutable` (file names carry the variant; a later change uses a new name).
- Footer attribution list (AC-UI-03) gains "Hình nền: NASA's Goddard Space Flight Center" / "Background: NASA's Goddard Space Flight Center" linking to `https://svs.gsfc.nasa.gov/30878`.

## 5. `/watchlist` (protected)
Table of the user's watchlist (F6 data, same API): pair (avatar + base bold + `/USDT` muted) → `/symbols/<SYMBOL>`, last price, 24h %, 24h volume, live updates (AC-MKT-03 timing), a star button that removes the item, empty state with a link to `/markets/crypto`. Guests → `/login` with return-to. No new endpoint.

## 6. Allowed doc edits (item 0) — these and only these
**The owner authorizes the SPEC edits in this section** (CLAUDE.md forbids SPEC edits by default; apply each with the Edit tool, one row at a time, nothing else in SPEC):
- AC-UI-09: "64 px" → "72 px"; menus sentence → "top menus **Products / Markets** now (Community and News appear with their first page) — each opens a panel …"; right side → "one language toggle (`lang-toggle`), bell (logged in), avatar menu with Settings and a Theme item, or for guests a Settings icon button + Login/Register"; replace the 7a menu list with the lists of decision 7c4 §1 and add "no href appears in two menus".
- AC-OVW-07: replace "Header: Markets mega-menu = Crypto overview, Screener, Heatmap; Products adds Screener and Heatmap" with "Header menus per AC-UI-09".
- AC-SITE-01: "hero (translated headline + subline), large search field (opens AC-SITE-02 with the typed text), buttons …" → "full-screen hero per AC-SITE-07 (translated headline, buttons …)"; the rest unchanged.
- AC-I18N-02: "via header switcher" → "via the header language toggle (`lang-toggle`)".
- AC-THEME-02: "Toggle theme in header" → "Change theme in Settings (or the avatar-menu Theme item; chart header toggle unchanged)"; add "`system` follows the OS scheme live".
- AC-PROF-05: "On `/account` change timezone" → "On `/settings` change timezone".
- AC-UI-03: attribution list adds the NASA line of §4.
- New ACs (F14 site / F-settings): AC-UI-11, AC-UI-12, AC-SITE-07, AC-SET-01…05, AC-WL-08 (§7). New SPEC subsection heading "F16 Settings — `AC-SET`".
Other docs: API.md (`UserSettings`, `PATCH /users/me/settings` fields), DATABASE.md (+ migration, seed demo = defaults), ARCHITECTURE (§11 tokens: rem scale, radius, shadows, motion; §10.1 nothing new; ADR-20 "rem type scale driven by a root size setting; hero video self-hosted from NASA SVS, reduce-motion poster"), DATA-SOURCES.md (NASA media row: no runtime calls, self-hosted), PROGRESS (section + status row 7c4, Sonnet 5.5 + High, v0.7.3.3), TRACEABILITY (new ACs pending; edited ACs keep their tests, updated), both CONTEXT files (tokens rule, new test ids).

## 7. Acceptance criteria (SPEC text)
| ID | Steps → expected result |
|---|---|
| AC-UI-11 | Viewport 1440×900: the site header is 72 px high; Products panel lists exactly Supercharts, Screener, Heatmap, Price alerts, Watchlist, Notifications (2 columns) and Markets lists exactly Crypto overview, Top gainers / losers, Derivatives, Fear & Greed (hrefs per decision 7c4 §1); no href appears in both panels. Clicking Markets › Derivatives lands on `/markets/crypto#derivatives` with that section's top inside the viewport. The header has one `lang-toggle` button showing `VI`; clicking it shows `EN` and the page is English. No theme toggle in the site header; logged in, the avatar menu has Settings and a Theme item; guest, a Settings icon button links to `/settings`. |
| AC-UI-12 | At `md`: computed styles — site cards (market summary card, settings section) `border-radius` 8 px and `box-shadow: none`; header buttons and inputs radius 6 px; an open mega-menu has radius 8 px and a non-`none` box-shadow; its opening transition duration is 140 ms (≤ 150 ms) and 0 s when reduce motion is on. |
| AC-SITE-07 | `/` at 1440×900: the hero's height equals viewport height − header height (±1 px); the headline + buttons group is centered (horizontal and vertical centers within 8 px of the hero's); vi headline renders as exactly 2 lines "Nắm thị trường" / "trước khi quyết định", en headline has no line with a single word; both buttons ≥ 56 px high with ≥ 20 px text. At 390×844 no horizontal scroll and the headline is ≤ 3 lines. A `<video>` with `autoplay`, `muted`, `loop`, `playsinline`, a poster under `/media/`, and sources only from the app origin is present; after scrolling the hero out of view `video.paused` is true and back in view it plays again. |
| AC-SET-01 | `/settings` (guest and user) shows the sections and controls of decision 7c4 §3; every change applies without reload. Guest: reload keeps every value (browser storage). User: values are saved to the account (`PATCH /users/me/settings`, network check), a new browser context after login shows them, and the account values override the guest values after login. |
| AC-SET-02 | Font size: default `md` → `html` font-size 16 px, body text 16 px, table rows 15 px, meta 14 px on `/markets/crypto`; `sm`/`lg`/`xl` → 14/18/20 px root and scaled text; for each size, `/`, `/markets/crypto` and `/settings` have no horizontal scroll at 1440×900 and 390×844, and the chart canvas on `/chart/BTCUSDT` resizes without overflow. |
| AC-SET-03 | Theme `system`: with `emulateMedia({ colorScheme: 'light' })` the page is light (`data-theme="light"`, chart too), switching to `dark` updates without reload; choosing Light or Dark explicitly overrides the OS. First visit is still dark (AC-THEME-01). |
| AC-SET-04 | Reduce motion on (switch) → `html[data-reduce-motion="true"]`, menu and skeleton durations 0 s, the hero has no `<video>` and shows the poster image; switch off with `emulateMedia({ reducedMotion: 'reduce' })` → same; switch off and no OS preference → video present. |
| AC-SET-05 | Number format `1,234.56` with language vi → prices on the market list and coin page use `.` decimals and `,` grouping (and vice versa with `1.234,56` in en); until chosen it follows the language (AC-I18N-04 unchanged). Default timeframe 4h → `/chart/BTCUSDT` without `?tf` opens 4h; `/chart/BTCUSDT?tf=15m` still opens 15m. |
| AC-WL-08 | `/watchlist` (logged in) lists the user's watchlist pairs with last price, 24h %, 24h volume; a mock tick on one pair updates its row within 2 s; its star removes the pair (also gone from the chart watchlist panel); empty state links to `/markets/crypto`; a guest opening `/watchlist` lands on `/login` and returns to `/watchlist` after login. |
Tests: one Playwright test per AC (files: `site/header.spec.ts`, `site/visual.spec.ts`, `site/hero.spec.ts`, `core/settings.spec.ts`, `core/watchlist-page.spec.ts` or the existing area files — choose and list them in TRACEABILITY). CI Chromium may lack H.264: assertions check the element, attributes, sources and `paused`, not decoded frames (WebM is listed first). Unit: format with `numberFormat`, settings persistence merge rules, root-size mapping. Integration: settings PATCH validation + migration defaults.

## 8. Existing tests expected to change ("old → new", none weakened)
Language-switch helpers (`lang-switcher` group → `lang-toggle` button) wherever tests switch language; theme-toggle usage on site pages (AC-THEME-02, AC-THEME-03 helpers) → Settings/avatar menu; AC-PROF-05 timezone control moves to `/settings`; AC-SITE-01 hero subline/search assertions → AC-SITE-07; AC-OVW-07 menu assertions → AC-UI-11; AC-UI-09 64 → 72 px; `UserSettings` shape assertions gain the new fields. Any other layout test that fails only because text got larger: stop and report it (do not loosen it); the coordinator rules.

## 9. Checklist (PROGRESS)
- [ ] Doc edits §6 + this decision (`docs: open phase 7c4 interface and settings`)
- [ ] Migration + API settings fields + persistence (guest storage / account) + format `numberFormat` (unit + integration)
- [ ] Tokens: rem type scale, root size, radius, shadows, motion, reduce-motion switch (all pages restyled to the tokens; no hard-coded px text)
- [ ] Header + menus + lang toggle + avatar/guest settings entry + drawer; `/markets/crypto` section ids
- [ ] `/settings` page (vi/en) and `/account` link; chart default timeframe
- [ ] Hero: media build script + committed outputs + hero component + footer attribution + `/media` caching
- [ ] `/watchlist` page
- [ ] Playwright AC-UI-11, AC-UI-12, AC-SITE-07, AC-SET-01…05, AC-WL-08; edited ACs updated; full regression green; TRACEABILITY; CONTEXT test ids; log line

## 10. Review — "Check specifically"
No href in two menus; one language button; no theme toggle in the site header; every text size from rem tokens (grep for hard-coded `text-[..px]` / `font-size: ..px` in site code); radius/shadow rules (no shadow on cards, no hover lift, no gradients); reduce-motion really stops video/shimmer/menus; hero full-screen + centered + headline line breaks in vi and en; video ≤ size budgets, seamless loop, paused off-screen, poster-only with reduce motion, served from own origin with long cache, NASA credit present and no NASA logo; settings persistence rules (guest/user/override); `system` theme live; number format only in `shared/format`; migration adds enum value safely; no new dependency; no assertion weakened.
