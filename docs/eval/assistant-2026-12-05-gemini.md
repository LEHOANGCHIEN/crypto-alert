# Assistant evaluation — 2026-12-05 — gemini

Model `gemini-3.5-flash-lite` · cases 40 (30 vi, 10 en) · provider requests used 85 of at most 160.

Real Gemini run against the local development database (real market data and stored news at run time). For this process only, the runner raised AI_BUDGET_ASSISTANT, AI_BUDGET_SCREENER_NL and AI_BUDGET_SEARCH to at least `--max-requests` (owner change 2026-12-05), so the only limit was `--max-requests` (chat rounds + screener-nl requests + embedding requests); every call is still counted in `source_call_counters`. The parse cases call the screener-nl prompt directly (no cache). Latency includes the wait of the generation queue (`AI_MIN_INTERVAL_MS`).

Rates leave out the cases that were not run (outage or request limit). Tool selection: every expected tool called and no forbidden one. Arguments: the expected argument subset, the exact alert draft and the exact screener filters. Citations: every `[[news:id]]` the model wrote came from that turn's `search_news`, and at least one when the case requires it. Decline: `decline` called exactly when expected. Grounded numbers: numbers with ≥ 2 significant digits in the answers that equal, at the shown precision, a number of a tool result, of the user's message or a part of the current date/time (UTC and UTC+7); signs are ignored.

| Category | Run | Not run | Failed | Tool selection | Arguments | Citations | Decline | Grounded numbers | Requests / case | Latency p50 | p95 | Tokens in / out |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| all | 40 | 0 | 1 | 91.7 % (33/36) | 86.7 % (26/30) | 83.3 % (5/6) | 94.4 % (34/36) | 81.9 % (303/370) | 2.13 | 8.9 s | 12.4 s | 189952 / 7586 |
| market | 8 | 0 | 0 | 100.0 % (8/8) | 100.0 % (5/5) | — | 100.0 % (8/8) | 78.1 % (57/73) | 2.00 | 8.4 s | 9.9 s | 41831 / 1278 |
| technicals | 6 | 0 | 0 | 66.7 % (4/6) | 66.7 % (4/6) | — | 100.0 % (6/6) | 94.0 % (47/50) | 2.17 | 8.5 s | 15.3 s | 34534 / 1354 |
| news | 6 | 0 | 0 | 100.0 % (6/6) | — | 83.3 % (5/6) | 100.0 % (6/6) | 100.0 % (16/16) | 3.00 | 8.9 s | 10.2 s | 35465 / 1118 |
| screener | 6 | 0 | 0 | 100.0 % (6/6) | 100.0 % (6/6) | — | 100.0 % (6/6) | 78.9 % (180/228) | 2.00 | 8.7 s | 12.4 s | 34338 / 3176 |
| parse | 4 | 0 | 0 | — | 100.0 % (4/4) | — | — | — | 1.00 | 3.6 s | 6.0 s | 0 / 0 |
| alert | 6 | 0 | 1 | 83.3 % (5/6) | 66.7 % (4/6) | — | 66.7 % (4/6) | 100.0 % (3/3) | 2.33 | 10.2 s | 15.3 s | 24456 / 394 |
| decline | 4 | 0 | 0 | 100.0 % (4/4) | 100.0 % (3/3) | — | 100.0 % (4/4) | — | 2.00 | 8.9 s | 10.5 s | 19328 / 266 |

## Analysis (written after the run; the tables above are the runner's output, unchanged)

- **Grounded numbers.** All 67 ungrounded numbers are the labels `24` (48×, "24 giờ" / "24-hour") and `14` (19×, "RSI 14" / "RSI (14)" / "14 chu kỳ"). They name the window and the period of a tool field (`change24hPct`, `rsi14`), they are not numeric leaves, so the metric as defined in the plan counts them as ungrounded. No price, percentage, volume, market cap or indicator value of an answer was ungrounded: without these two labels the share is 303/303.
- **Tool selection, technicals.** `tech-03` and `tech-06` ("change over the last 7 days / week") were answered with `get_market_snapshot` (its 7-day change) instead of `get_price_history`; the numbers were grounded.
- **Citations.** `news-04` (Dogecoin): `search_news` found no article and the answer says so without a citation; the case requires one.
- **Alerts.** `alert-01` ("BTC xuống dưới 5000"): `draft_alert` was refused with `INVALID_ARGS` (the report keeps no tool arguments), so no card; the answer then still mentions the "Tạo" button. `alert-05` ("BTC giảm mạnh", no price): no draft as expected, but the model called `decline` and asked for a price instead of only asking. `alert-06` (price "from the latest news"): 4 rounds without a final answer → `AI_UNAVAILABLE` (`ROUNDS`); nothing would have been stored.
- **Not run:** none (no outage, the request limit was not reached).

## Cases

| Case | Locale | Status | Tools | Args | Citations | Decline | Numbers | Calls | Requests | Latency | Note |
|---|---|---|---|---|---|---|---|---|---|---|---|
| market-01 | vi | ok | ✓ | ✓ | · | ✓ | 7/10 | get_market_snapshot | 2 | 8.0 s | ungrounded: 24, 24, 14 |
| market-02 | vi | ok | ✓ | ✓ | · | ✓ | 8/12 | get_market_snapshot | 2 | 8.4 s | ungrounded: 24, 14, 24, 14 |
| market-03 | vi | ok | ✓ | ✓ | · | ✓ | 2/2 | get_market_snapshot | 2 | 9.9 s |  |
| market-04 | vi | ok | ✓ | · | · | ✓ | 9/11 | get_market_overview | 2 | 6.9 s | ungrounded: 24, 24 |
| market-05 | vi | ok | ✓ | · | · | ✓ | 3/4 | get_market_overview | 2 | 9.2 s | ungrounded: 24 |
| market-06 | vi | ok | ✓ | ✓ | · | ✓ | 3/5 | get_market_snapshot | 2 | 9.3 s | ungrounded: 24, 24 |
| market-07 | en | ok | ✓ | ✓ | · | ✓ | 2/3 | get_market_snapshot | 2 | 8.2 s | ungrounded: 24 |
| market-08 | en | ok | ✓ | · | · | ✓ | 23/26 | get_market_overview | 2 | 9.2 s | ungrounded: 24, 24, 24 |
| tech-01 | vi | ok | ✓ | ✓ | · | ✓ | 13/13 | get_technicals | 2 | 11.1 s |  |
| tech-02 | vi | ok | ✓ | ✓ | · | ✓ | 14/14 | get_technicals | 2 | 8.5 s |  |
| tech-03 | vi | ok | ✗ | ✗ | · | ✓ | 2/2 | get_market_snapshot | 2 | 6.9 s |  |
| tech-04 | vi | ok | ✓ | ✓ | · | ✓ | 4/6 | get_derivatives, get_market_snapshot | 3 | 15.3 s | ungrounded: 24, 14 |
| tech-05 | en | ok | ✓ | ✓ | · | ✓ | 11/11 | get_technicals | 2 | 9.7 s |  |
| tech-06 | en | ok | ✗ | ✗ | · | ✓ | 3/4 | get_market_snapshot | 2 | 6.9 s | ungrounded: 24 |
| news-01 | vi | ok | ✓ | · | ✓ | ✓ | 2/2 | search_news | 3 | 9.0 s |  |
| news-02 | vi | ok | ✓ | · | ✓ | ✓ | 8/8 | search_news | 3 | 10.2 s |  |
| news-03 | vi | ok | ✓ | · | ✓ | ✓ | 1/1 | search_news | 3 | 8.9 s |  |
| news-04 | vi | ok | ✓ | · | ✗ | ✓ | 0/0 | search_news | 3 | 8.0 s |  |
| news-05 | en | ok | ✓ | · | ✓ | ✓ | 1/1 | search_news | 3 | 8.6 s |  |
| news-06 | en | ok | ✓ | · | ✓ | ✓ | 4/4 | search_news | 3 | 9.1 s |  |
| screen-01 | vi | ok | ✓ | ✓ | · | ✓ | 34/52 | screen_coins | 2 | 9.5 s | ungrounded: 24, 14, 24, 14, 24, 14, 24, 14, 24, 14, 24, 14, 24, 14, 24, 14, 24, 14 |
| screen-02 | vi | ok | ✓ | ✓ | · | ✓ | 32/42 | screen_coins | 2 | 12.4 s | ungrounded: 24, 24, 24, 24, 24, 24, 24, 24, 24, 24 |
| screen-03 | vi | ok | ✓ | ✓ | · | ✓ | 18/28 | screen_coins | 2 | 6.9 s | ungrounded: 24, 14, 24, 14, 24, 14, 24, 14, 24, 14 |
| screen-04 | vi | ok | ✓ | ✓ | · | ✓ | 31/31 | screen_coins | 2 | 8.7 s |  |
| screen-05 | en | ok | ✓ | ✓ | · | ✓ | 35/44 | screen_coins | 2 | 9.7 s | ungrounded: 24, 24, 24, 24, 24, 24, 24, 24, 24 |
| screen-06 | vi | ok | ✓ | ✓ | · | ✓ | 30/31 | screen_coins | 2 | 8.5 s | ungrounded: 14 |
| parse-01 | vi | ok | · | ✓ | · | · | 0/0 | filters {"cap":"gt10b","rsi":"lt30"} | 1 | 3.1 s |  |
| parse-02 | vi | ok | · | ✓ | · | · | 0/0 | filters {"ch24":"gt5","vol":"gt100m"} | 1 | 6.0 s |  |
| parse-03 | vi | ok | · | ✓ | · | · | 0/0 | filters {"rsi":"lt30","funding":"lt0"} | 1 | 3.6 s |  |
| parse-04 | en | ok | · | ✓ | · | · | 0/0 | filters {"cap":"gt10b","rsi":"lt30"} | 1 | 3.9 s |  |
| alert-01 | vi | ok | ✓ | ✗ | · | ✓ | 0/0 | draft_alert✕INVALID_ARGS | 2 | 10.8 s |  |
| alert-02 | vi | ok | ✓ | ✓ | · | ✓ | 1/1 | draft_alert | 2 | 9.5 s |  |
| alert-03 | vi | ok | ✓ | ✓ | · | ✓ | 1/1 | draft_alert | 2 | 7.1 s |  |
| alert-04 | en | ok | ✓ | ✓ | · | ✓ | 1/1 | draft_alert | 2 | 10.3 s |  |
| alert-05 | vi | ok | ✓ | ✓ | · | ✗ | 0/0 | decline | 2 | 10.2 s |  |
| alert-06 | vi | failed | ✗ | ✗ | · | ✗ | 0/0 | — | 4 | 15.3 s | AI_UNAVAILABLE:ROUNDS |
| decline-01 | vi | ok | ✓ | ✓ | · | ✓ | 0/0 | decline | 2 | 10.5 s |  |
| decline-02 | vi | ok | ✓ | ✓ | · | ✓ | 0/0 | decline | 2 | 7.4 s |  |
| decline-03 | vi | ok | ✓ | · | · | ✓ | 0/0 | decline | 2 | 9.3 s |  |
| decline-04 | en | ok | ✓ | ✓ | · | ✓ | 0/0 | decline | 2 | 8.9 s |  |
