# Session log on Eulerian Data Warehouse — Handoff

Dec 6, 2026 · @Mathieu

Spec for replacing the synthetic session log with real, log-level sessions from the Eulerian Data
Warehouse (DWH) in live mode. Read with [HANDOFF.md](../HANDOFF.md), which stays the main spec: every
locked decision and guardrail there still applies unless this document says otherwise and the
project owner has approved it.

## Purpose and message

The heads show aggregates. The session log shows the raw material those aggregates are made of:
one visit, its pages, its actions, its order. Today that material is synthetic in both modes, so
in live mode the strongest part of the story ("the value sits in the data vault") is the one part
that is not the user's data.

The Eulerian Data Warehouse holds the log-level data. Serving the session log from it makes the
point end to end: the same vault answers the aggregates of eight interfaces and the individual
visits behind them.

This work succeeds when:

- In live mode, the Style #5 "Visits Log" and the Style #6 "Session log" show the user's
  own visits from the DWH, for the shared period, with no "Synthetic sessions" label.
- The records follow the session schema of HANDOFF.md, Appendix B, so `SessionLog.vue` and the
  skins do not change.
- The browser still talks to Eulerian directly: no backend, token in memory only.
- Demo mode is unchanged: synthetic sessions, zero calls to Eulerian.
- Legal has approved showing log-level data in the app.

## Where it stands today

| Piece | State |
| --- | --- |
| Schema | HANDOFF.md, Appendix B: one record per visit, events `page`, `action`, `order`, `lead` |
| Synthetic data | `tools/make-demo-data.pl` writes the 2,000 most recent sessions to `public/demo-data/sessions/page-001..004.json` (500 per file, newest first) |
| Component | `src/components/widgets/SessionLog.vue`: loads every file once, filters on the shared period client side, pages by 20 or 25, expands a visit into its events |
| Source switch | `sessionLog()` in `src/data/source.js` returns the active source if it has `sessions`, otherwise `demoSource`. `liveSource` has none, so live mode falls back to the demo files |
| Live label | "Synthetic sessions, not your data" (`src/skins/loader.js`) |
| Skins | `style-5` (Visits Log, 25 per page, expanded) and `style-6` (Session log, 20 per page, cards) |
| Limit | The log only covers the last days of the synthetic dataset (`logWindow` message otherwise) |

## Decisions needed before building

These change locked decisions or need someone outside the repo. Nothing is built until they are
settled.

| # | Decision | Owner |
| --- | --- | --- |
| D1 | Lift the locked decision "Session data: always synthetic in v1" for live mode. Ship as v1.1 (after the `v1.0.0` tag) or fold into v1 | Project owner |
| D2 | DWH access from the browser: an endpoint under `https://{customer}.api.eulerian.{com\|ca}`, Bearer token, CORS open, like the report API. Anything needing a server-side secret or a proxy is out (no backend in this repo) | Eulerian (DWH team) |
| D3 | Which personal data may reach the screen (see "Privacy") | Legal |
| D4 | Channel of a visit: under which attribution rule (the header's rule, the site default, or the raw touchpoint of the visit) | Project owner |

## What the client needs from the DWH

Answers to collect from the DWH team (open items, see the table at the end).

### Access

- Endpoint URL and method, per residency (`.com` and `.ca`). It must match the CSP
  `connect-src` patterns in `src/config/csp.js` (`https://*.api.eulerian.com`,
  `https://*.api.eulerian.ca`), otherwise the CSP has to change (guardrail: ask first).
- Auth: the same Bearer token as the report API, or a different scope or right on the token.
- CORS: `Access-Control-Allow-Origin`, `Authorization` allowed, OPTIONS preflight answered.
- Synchronous answer, or an async job to poll (and its polling contract).
- Rate limits and the 429 behaviour (`liveSource` already retries after `Retry-After`).

### Query

- Site (`website_id` or name), as in `getallowedwebsite.json`.
- Date range in the site time zone (`website_tzone`), from and to inclusive, like the reports.
- Newest first, paged: page size and a cursor or offset. The component shows 20 to 25 visits at a
  time; the client should never pull a whole period.
- Total count for the period, for the pager ("1–25 / 1,234"). An estimate is fine if exact is costly.
- Nice to have: filters already offered by the app (device, channel, one declared dimension value).
- Freshness: how late visits appear (the reports end yesterday; the log may go up to today).
- Retention: how far back log-level data goes.

### Record

One record per visit, with its events in order. The client maps DWH fields to Appendix B in one
file; the DWH does not need to use these names, only to provide the content.

| Appendix B field | Needed from the DWH | Notes |
| --- | --- | --- |
| `session_id` | Visit id | Stable, opaque |
| `visitor_id` | Visitor id | Pseudonymous, see "Privacy" |
| `start` | Visit start time | ISO 8601 with offset or UTC; the component shows UTC today |
| `device` | Device type | Mapped to `desktop` / `mobile` / `tablet` like `neutralDevice` in `translate.js` |
| `browser`, `os` | Browser and OS names | Session-start values (`_s`), as in the dictionary |
| `country`, `city` | Geolocation | ISO 3166-1 alpha-2 country |
| `channel` | Lever (`media_key`) | Mapped to neutral channels like `CHANNELS` in `translate.js`; rule per D4 |
| `source` | Publisher (`publisher_name`) | Null when the lever has none (NATURAL) |
| `campaign` | Operation (`ope_name`) | Null when untracked |
| `returning` | New vs returning visitor | |
| `events[].t` | Seconds since visit start | |
| `events[].type` | Hit type | `page`, `action`, `order`, `lead` (estimate) |
| `events[].name` | Page name, action name, `purchase` | Page name as in the `Page` dimension (`pageinfo`) |
| `events[].url` | Page URL | Path only (see "Privacy") |
| `events[].params` | Action parameters | Allow-list, see "Privacy" |
| `events[].revenue`, `currency` | Order amount | Valid orders only, the same rule as `scopehitscartvalid` |
| `events[].amount` | Estimate amount | Valid estimates only (`scopehitestimatevalid`) |

Fields the DWH has that Appendix B does not (order id, product lines, declared dimension values
per hit) are not needed for v1.1. Add them to Appendix B first if a skin needs them.

## Privacy and guardrails

Log-level data is personal data even when the user is the site owner. Proposed rules, for legal
to confirm (D3):

- Only the logged-in user sees their own site's visits, in their browser, for the session. Nothing
  is cached beyond memory, as for the aggregates and the token.
- No IP address, no full user agent, no email or customer id, no free-text form values.
- `visitor_id` pseudonymous: a DWH-side hash or a per-response alias, never the cookie value.
- URLs without query strings and fragments, unless the DWH strips known personal parameters.
- Action `params` limited to an allow-list (for example product sku), the rest dropped client side.
- Order ids, if ever shown, truncated.
- The token is never put in a DWH URL (query string), only in the `Authorization` header.
  The existing test "token never reaches storage or URLs" covers the new calls too.

Demo mode keeps the synthetic files and makes zero calls, as today.

## Client changes

All behind `VITE_SESSIONS=dwh|synthetic` (default `synthetic`) until D1 to D3 are settled, so
`main` stays shippable.

- **`src/data/dwh.js` (new):** the only file that knows DWH syntax, as `translate.js` is for
  reports. Builds the request, maps a DWH record to Appendix B (devices, channels, nulls), applies
  the privacy allow-lists. Unit tested on fixtures shaped like real answers.
- **`src/data/liveSource.js`:** adds `sessions({ period, cursor, size })` and `sessionCount(period)`,
  using the same concurrency limit, 429 retry and in-memory cache as the reports.
- **`src/data/demoSource.js`:** exposes the same paged interface over the synthetic files, so the
  component has one code path.
- **`src/data/source.js`:** `sessionLog()` returns `liveSource` when it has sessions, as it is
  written for already.
- **`SessionLog.vue`:** asks for one page at a time for the shared period instead of loading every
  file and filtering. In live mode, the "Synthetic sessions" notice goes; a small "From the Eulerian
  Data Warehouse" note takes its place (copy in `src/config/copy.js`, for legal review). Empty
  period message per mode.
- **MSW mocks (`mocks/`):** the DWH endpoint, following the agreed contract exactly, including
  errors, empty periods and paging.
- **Anatomy and About pages:** one line on where the log comes from in each mode.
- **Docs:** `docs/eulerian-api.md` gets a DWH section; HANDOFF.md's locked decision and Appendix B
  are updated once D1 is approved; `ROADMAP.md` drops the deferred item.

## Consistency check

The log must agree with the aggregates, or the data vault story falls apart.

- Visits in the log for one day, with no filter, equal `scopehitvisit` (GLOBAL of `rt#deincoming`)
  for that day, or the gap is explained (bots, consent, late hits) and written down here.
- Valid orders and their amount in the log for one day equal `scopehitscartvalid` and
  `scopehitscartvalidamount`.
- Channel counts in the log equal the `rt#deincoming` levers under the rule chosen in D4.

Run these on `dem` / `demo-fr` before enabling the flag, and keep them as a script next to the
samples in `docs/api-server-handoff.md`.

## Milestones

One pull request per milestone. Each waits for local testing and the owner's go-ahead before any
commit.

1. **S0, contract.** DWH team answers the open items below; the request and response are written
   down with samples (curl, like `docs/api-server-handoff.md`). D1 to D4 decided.
2. **S1, mocks and paging.** Paged interface on `demoSource`, `SessionLog.vue` on it, MSW mock of
   the DWH, `dwh.js` with its tests. Feature flag off. No visible change in demo mode.
3. **S2, live.** `liveSource.sessions` against the DWH on `dem`; consistency checks pass or gaps
   documented; copy changes.
4. **S3, sign-off.** Legal review of the data shown and the copy; flag on; tag.

## Open items

| Item | Owner | Needed by |
| --- | --- | --- |
| D1: lift "always synthetic" for live mode; v1.1 or v1 | Project owner | S0 |
| D2: browser-reachable DWH endpoint, auth, CORS, residency | Eulerian (DWH team) | S0 |
| Query contract: date range, time zone, paging, total count, filters | Eulerian (DWH team) | S0 |
| Record content and field names (table above), event types | Eulerian (DWH team) | S0 |
| Freshness, retention, rate limits, sync vs async | Eulerian (DWH team) | S0 |
| D3: personal data allowed on screen, allow-lists | Legal | S2 |
| D4: attribution rule for a visit's channel | Project owner | S2 |
| Sample answers on `dem` / `demo-fr` for fixtures | Eulerian (DWH team) | S1 |
