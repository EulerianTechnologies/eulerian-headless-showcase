# Eulerian API: what live mode calls

Findings from the OpenAPI spec (https://doc.api.eulerian.com, `/ea/v2/swagger`) and test calls on
the `dem` demo account (sites `demo-fr`, `demo-en`), October 10 2026. Input for `translate.js`
and `liveSource.js` (M6). Never put a token in this repository.

## Hosts and auth

- Base URL: `https://{customer}.api.eulerian.{com|ca}/ea/v2`. Europe is `.com`, Canada `.ca`;
  everything else is identical. `{customer}` is the customer's reporting domain (`dem` for the demo).
- Auth: `Authorization: Bearer <token>`.
- CORS: `Access-Control-Allow-Origin: *`, `Authorization` and `Content-Type` allowed, so the
  browser can call the API directly from GitHub Pages. The CSP needs
  `connect-src https://*.api.eulerian.com https://*.api.eulerian.ca`.

## Sites (credential check)

`GET /er/account/getallowedwebsite.json` lists the sites the token may read:
`grid_id, grid_name, website_id, website_name, website_tzone`. `website_name` is the `{site}` of
every data call; `website_tzone` is the site's timezone (dates are site-local). A 200 with at
least one row is a valid token.

## Data: `POST /ea/{site}/report/batch/flat_aggregate.json`

Body: `{ "async": false, "reports": [ one report ] }`. Without `async: false` the call returns a
`jobrun_id` to poll (`status.json`, `download.json`). Synchronous response:
`data.content = { columnHeader: [{ type, field, name, dataType }], data: [[...]], rowCount, totalRowCount, path, kind }`.
Rows are arrays in `columnHeader` order. Money comes as `float100` in dimension queries.

Per report: `kind`, `dateRanges` (1 to 9; `{ dateFrom, dateTo, dateFormat: "YYYY-MM-DD" }`,
`dateTo` inclusive), `dimensions` (at least one), `metrics` (1 to 35), optional `path`,
`orderBy`, `limit: { start, maxEntries }`, `dateScale` (H, D, W, M), `dateRangeSplitPerScale`,
`dimensionFilterClauses`, `segmentFilterClauses`, `segments`.

### Page report: `kind: "rt#pagetree"`

| Need | Request |
| --- | --- |
| Site-wide | `kind: "rt#website"`, dimension `website_name`: `hit`, `visit`, `visitone` (bounces), `visitone_visit` (bounce rate), `duration` (time on page = `duration` / `hit`). Matches the sum of the page list exactly. (`rt#pagetree` with `path: "mcWEBSITE[?]"` returns page views and visits but 0 for bounce and duration.) |
| By page | `path: "mcWEBSITE[?].mcGLOBALPAGETREE.mcPAGETREE"`, dimension `pageinfo_name` (also `pageinfo_url`, `pagetree_id`) |
| By day | add dimension `date_day` (also `date_week`, `date_month`, `date_hour`) |

Metrics (from `metrics.json?kind=rt#pagetree`):

| Neutral | Field |
| --- | --- |
| pageviews | `hit` |
| sessions | `visit` |
| avg_time_on_page | `duration_hit` (seconds) |
| entrances | `visitin` |
| exits | `visitout` |
| bounce_rate | `visitone_visitin` (bounces over entrances; `visitone_visit` is bounces over visits) |

Also available: `dvisitor`, `visitor`, `hit_visit`, `duration_visit`, landing-page sales and
estimates (`pfirst...`). `orderBy` and `limit` work. `totalRowCount` gives the full page count.

### Dimension queries: `kind: "rt#dewebsite"`

- Dimension `field` = a `dedimension_name` from `GET /ea/{site}/db/dedimension/search.json`
  (site-declared, for example `Page`, `Ville`, `Navigateur`). Any other name fails with
  "dedimension=X does not exists". `desource_id` maps each one to the Eulerian dimension list
  (1 = pageinfo, 29 = geoloccity_s, 32 = devicebrowser_s, 20 = ordertype...).
- The report must carry `segments: [{ "type": "dedimension", "name": "dedimension" }]`, otherwise
  it returns 0 rows.
- Several dimensions in one report are crossed (for example `Page` × `Navigateur`).
- Metrics: the scope KPIs, for example `scopehithit`, `scopehitvisit`, `scopehitvisitor`,
  `scopehitdvisitor`, `scopehitscartvalid`, `scopehitscartvalidamount`, `scopevisitvisit`.
- Response: dimension values come prefixed with the dimension's request `name`
  (`"page : homepage"`), and a `segment` column (`dedimension`) sits before the metrics.
- Current-day data is never available.
- `orderBy` and `limit` are not handled: sort and cut in the browser.
- Time series: `date_day` is not a dimension here. Use one date range with `dateScale: "D"` and
  `dateRangeSplitPerScale: true`: each value gets one row per day, in day order, with no date
  column (or one call per day). Checked: daily rows sum to the period total.
- Comparison: a separate call per period. Two date ranges with a daily split return garbage.

### Marketing dimensions: `kind: "rt#deincoming"`

From the Orange samples (`boutique-orange-fr`) and test calls on `demo-fr`, December 5 2026.
Same scope KPIs as `rt#dewebsite` (every field live mode uses answers), plus the traffic-source
dimensions (`media_key`, `publisher_name`, `ope_name`...).

- No `path`: one row per lever (`media_key`), NATURAL included. Send no `limit` (per the API guide,
  `start` drops GLOBAL and changes NATURAL).
- The `dedimension` segment is needed only when a declared dimension is in the report. With
  `media_key` alone it is refused: `check: segments - no dedimension found`.
- Lever values have no `name : ` prefix; declared dimension values keep theirs (`page : homepage`).
- A `GLOBAL` lever is the sum of all levers (checked: 121,195 hits = sum of the 10 levers, Nov 2026).
  Live mode drops it from the rows and, when channel is the only dimension, uses it as the total.
- Lever keys seen: NATURAL, SEARCHENGINE, SPONSOREDLINK, REFERER, SOCIAL, SOCIALFREE, ADVERTISING,
  AFFILIATION, TRUSTEDFREE (Orange); MAILING, PARTNER, OFFLINE (demo). `translate.js` maps the known
  ones one to one to the neutral channel values; the others keep their key.
- Publishers and campaigns exist only below one lever: `mcWEBSITE[?].mcDEINCOMING.mcMEDIAxx.mcPUBLISHER`
  (`SC` social, `ML` mailing, `SL` sponsored link, `AD` display, `AF` affiliation, `SE`, `RF`...).
  `mcMEDIA*` or `*` in place of `xx`, or an unknown code, returns one empty-named row with the
  GLOBAL figures. `media_key` is never available next to `publisher_name` (project owner, Dec 20
  2026), so neutral `source` is one report per lever (below). Campaign is not offered.
- Publisher paths checked on Dec 20 2026: SL, ML, AF, PT, OF, SC, AD, TF hold publishers; SE and
  RF answer no rows (engines and referrers are their own levels). On a publisher path, the
  `dedimension` segment with a declared dimension, the `device` segment, the device and
  attributionrule filters, the weekly split with `weekStart` and `orderBy`/`limit` all work. On
  `demo-fr` each publisher sits under one lever only.
- `rt#publisher` (`mcWEBSITE[?].mcGLOBALPUBLISHER.mcPUBLISHER`) lists every publisher in one call,
  but with plain counters only (`visit`, `hit`...; every `scopehit*` is refused), no lever column
  and no declared-dimension cross. Its figures differ by 1 to 3% from `rt#deincoming` (google 6137
  vs 6168, Nov 2026), so live mode does not use it.
- Date split: as in the other kinds (see "Date splits" below).

Attribution:

- Rule list: `GET /ea/{site}/db/view/get_all_name.json` → `view_id, view_name, view_dflt` (Y on
  the site default), `view_type` (singletouch, weighted, datadriven, statistical). `demo-fr`: 9
  rules, default 2 "Last Clic". (`db/attributionrule` does not exist; `db/view/search` is not
  authorized.)
- One rule per report: `segmentFilterClauses: [{ "field": "attributionrule", "operator": "IN", "value": [6] }]`.
  Works alone, with a declared dimension and next to a device filter. The segment form
  `segments: [{ "type": "attributionrule", "value": [6] }]` gives the same figures since Dec 6
  (it returned 0 rows alone before) but adds a segment column with the rule name. Live mode uses
  the filter form.
- Without a rule, the default rule (same figures as `view_dflt = Y`). GLOBAL is the same under
  every rule; only the split between levers changes.

### Date splits (every kind)

Checked on `demo-fr` with `rt#website`, `rt#deincoming` and `rt#dewebsite`, December 6 2026 (details in
docs/api-server-handoff.md, items 1 and 2):

- `W` with `weekStart: "monday"` (or `"sunday"`) cuts calendar weeks clipped to the range: Nov 4–12
  gives Nov 4–8 and Nov 9–12. Any other value is refused. `weekStart` needs `dateScale: "W"` and
  `dateRangeSplitPerScale: true`. With the `dedimension` segment (`rt#dewebsite`), every date range
  must start on the first day of a week, otherwise the request is refused.
- `W` without `weekStart` still cuts 7-day chunks from `dateFrom` (Nov 4–10, Nov 11–12).
  `src/data/rows.js` labels buckets by ISO week (Monday), so `translate.js` sends
  `weekStart: "monday"` on every weekly split, and refuses (QueryError) a weekly split of a declared
  dimension whose period does not start on a Monday.
- `M` cuts calendar months, one bucket per month the range touches (fixed Dec 6: a range ending on
  a month-end no longer adds an empty bucket).
- A report on a range with no data at all returns no rows (not zeros).

## Device filter

`GET /ea/{site}/db/mdevicetype/getall.json` lists the device types (`mdevicetype_id`,
`mdevicetype_name`): on the demo 1 Desktop, 2 Phone, 3 Tablet, 4 Tv, 5 AppNativeIOS,
6 AppNativeAndroid. Filter with the ids:
`segmentFilterClauses: [{ "field": "device", "operator": "IN", "value": [2] }]`. Checked on the
page list: Phone + Desktop/Tablet add up to the unfiltered total.

## How live mode uses it

`src/data/translate.js` plans each neutral query, `src/data/liveSource.js` sends it.

Every KPI comes from the Dimension Explorer reports (scope KPIs), so rows and totals count the same
way; only the page-report metrics use the page reports.

| Neutral query | Report |
| --- | --- |
| No dimension (KPIs, plain time series) | the GLOBAL lever of `rt#deincoming` (Nov 2026 on demo-fr: 12,513 visits; `rt#website` says 12,504) |
| Page-report metrics (bounce rate, time on page, entrances, exits) | `rt#website` site-wide, `rt#pagetree` by page (50 pages max, sorted server side) |
| Channel, alone or with device or declared dimensions | `rt#deincoming`, attribution rule as a segment filter; channel alone takes its total from GLOBAL |
| Device, alone or with channel | `rt#deincoming` with the `device` segment, GLOBAL rows per device (no declared dimension needed) |
| Device with a declared dimension | only when device is declared too (the API refuses the device segment next to the dedimension segment) |
| Other dimensions (page, landing page, page group, country, city, browser, OS) | `rt#dewebsite` with the site's declared dimension; "Not available for this site" otherwise |
| Source, alone or with channel | one `rt#deincoming` report per lever that holds publishers (`...mcMEDIAxx.mcPUBLISHER`, `publisher_name`), each row tagged with its lever; a channel filter picks the levers. Without channel, a publisher under several levers sums, except unique visitors (shown as "–") |
| Campaign | not offered |
| Totals of a table | the same report kind without dimensions: GLOBAL of `rt#deincoming` (or `rt#website` for the page report), same filters; when no report can carry a filter, additive columns are summed and the rest shows "–" |
| Time series | `dateScale` + `dateRangeSplitPerScale`, buckets matched by position |
| Comparison | the same reports for the previous period |
| Device filter | `segmentFilterClauses` `device` with device type ids |
| Filter on a declared dimension | `segmentFilterClauses` `dedimension_name` `IS` (one value), accepted by `rt#deincoming` without the dimension; on a grouped dimension, applied to the returned rows |
| Filter on one channel | `rt#deincoming` keeps that lever's rows instead of GLOBAL |

At most 2 requests run at once, a 429 is retried after `Retry-After`, and identical reports are
fetched once per login (in-memory cache). Live dates end yesterday.

## Open points

1. Marketing dimensions: channel and source work (source: one call per publisher lever); campaign
   is not offered.
   A filter on channel without grouping by it is not handled.
2. On the demo sites `Navigateur` and `Ville` return only `N/A`: no data for those dedimensions.
3. Page views differ slightly between contexts for the same days (homepage, Sep 1-3: 19,070 in
   `rt#pagetree`, 18,986 in `rt#dewebsite`). Expected processing difference, to confirm.
