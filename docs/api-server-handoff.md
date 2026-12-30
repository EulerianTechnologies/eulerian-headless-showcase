# API server handoff: date splits, rt#deincoming and declared dimensions

Behaviour seen on `POST /ea/v2/ea/{site}/report/batch/flat_aggregate.json` while building live
mode, on the `dem` demo account, site `demo-fr` unless stated. First pass December 5 2026; re-runs
December 6 2026 after the production update (first run, then a recheck the same day), and again on
December 20 2026 after a further production update: every figure and every open item unchanged. Each item has a sample to replay, what came back, and
what the client expects.

## Status after the December 20 recheck

On December 20 the server answers with new line numbers in its error texts (code updated), but no
behaviour changed: items 0, 1, 4, 5 still hold with the same figures; 2, 3, 8, 9 are still open; 7 is closed (see below).
Item 8 rules out the "collects from the declaration date" theory: `Page` has 329 rows (14304 visits)
on Dec 1-19, every other declared dimension still 0 rows.

| # | Item | Status |
| --- | --- | --- |
| 0 | `rt#deincoming` no longer existed | **Fixed** on the recheck, same figures as Dec 5 |
| 1 | Monthly split: extra empty bucket | **Fixed** (`rt#website` and `rt#deincoming`) |
| 2 | Weekly split: 7-day chunks | **Fixed by `weekStart`** on `rt#website` and `rt#deincoming`; **open** on `rt#dewebsite` (ranges must start on a Monday; still refused Dec 30) |
| 3 | Split rows carry no date | Open |
| 4 | `attributionrule` segment alone returns no rows | **Fixed**, same figures as the filter form |
| 5 | Regression checks on `rt#deincoming` | **All hold** |
| 6 | Estimates equal sales | **Not a bug:** the demo data has identical sales and estimates (`rt#website` too) |
| 7 | `media_key` + `publisher_name` on the default path | **Closed, won't be built** (project owner, Dec 20): the client reads one lever at a time |
| 8 | Declared dimensions return no rows | **Open:** collection starts at declaration (confirmed), yet the Dec 6 dimensions are still empty on Dec 7-29 |
| 9 | `product` dedimension: server error | **Fixed** (Dec 30 recheck) |
| 10 | Several flat reports in one request | **Open** (requested Dec 20, still refused Dec 30) |

Setup for every sample:

```bash
export TOKEN_API=...            # a token for the dem account; never commit it
API='https://dem.api.eulerian.com/ea/v2/ea/demo-fr/report/batch/flat_aggregate.json'
q() { curl -s -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $TOKEN_API" "$API" -d "$1"; }
rows() { python3 -c 'import json,sys; b=json.load(sys.stdin); print(b.get("error_msg") or [r[-1] for r in b["data"]["content"]["data"]])'; }
```

Note: `demo-fr` has no data on Nov 1-3 and Nov 10 2026, so those days come back empty or 0.

## 0. rt#deincoming: "datasource does not exists" (regression on Dec 6, fixed the same day)

On the recheck, the request below answers again: 11 levers, GLOBAL 121195 hits, as on December 5.
Kept for the record:

Every `rt#deincoming` request now fails, on both sites, with or without `path`. On December 5 the
same request answered 11 levers (GLOBAL 121195 hits, Nov 2026). The same token, in the same
minute, still gets answers from `rt#website` and `rt#dewebsite`, so this is not an auth issue.

```bash
q '{"async":false,"reports":[{"kind":"rt#deincoming","dimensions":[{"name":"channel","field":"media_key"}],"metrics":[{"name":"hit","field":"scopehithit"}],"dateRanges":[{"dateFrom":"2026-11-01","dateTo":"2026-11-30","dateFormat":"YYYY-MM-DD"}]}]}'
# {"error":true,"error_code":"QUERY_INVALID",
#  "error_msg":"batch::check@2425 : check: requested datasource=deincoming does not exists."}
```

Seen on hosts er11, er12 and er16. Request ids: `6F5A4F964C8F69753731FBEFAC4D9A8E` (demo-en),
`5F6A51527A4472C1476D25AA8E1BC1C7` (`path: mcWEBSITE[?].mcDEINCOMING.mcMEDIASL.mcPUBLISHER`).

**Impact:** live mode takes every KPI, channel, device and table total from this report kind
(docs/eulerian-api.md, "How live mode uses it"). Until it is back, live mode only answers the page
reports and the declared dimensions. **Expected:** `rt#deincoming` restored as on December 5.

## 1. Monthly split: an extra empty bucket after a month-end (fixed Dec 6)

A range ending on the last day of a month used to return one bucket more than the months it
covered. Fixed: one bucket per calendar month.

```bash
# Oct 1-31: 1 bucket (169695). Was 2 (169695, 0.0)
q '{"async":false,"reports":[{"kind":"rt#website","dimensions":[{"name":"site","field":"website_name"}],"metrics":[{"name":"hit","field":"hit"}],"dateRanges":[{"dateFrom":"2026-10-01","dateTo":"2026-10-31","dateFormat":"YYYY-MM-DD"}],"dateScale":"M","dateRangeSplitPerScale":true}]}' | rows

# Sep 1 - Nov 30: 3 buckets (230160, 169695, 121390). Was 4
q '{"async":false,"reports":[{"kind":"rt#website","dimensions":[{"name":"site","field":"website_name"}],"metrics":[{"name":"hit","field":"hit"}],"dateRanges":[{"dateFrom":"2026-09-01","dateTo":"2026-11-30","dateFormat":"YYYY-MM-DD"}],"dateScale":"M","dateRangeSplitPerScale":true}]}' | rows

# Control, Sep 15 - Nov 14: 3 buckets (121078, 169695, 34606), unchanged
```

Also fixed on `rt#deincoming`: Sep 1 - Nov 30 by `media_key` gives 33 rows (11 levers x 3), it
gave 44.

## 2. Weekly split: `weekStart` (added Dec 6)

Without `weekStart`, `W` still cuts 7-day chunks from `dateFrom` (Nov 4-12 gives Nov 4-10 and
Nov 11-12: 34528, 31). The new report parameter `weekStart` gives calendar weeks clipped to the
range. Checked against the daily split on Nov 1-12.

| Value | Result |
| --- | --- |
| `"monday"` (case-insensitive, `"MONDAY"` works) | ISO weeks, Monday first |
| `"sunday"` | Weeks starting on Sunday |
| absent | 7-day chunks from `dateFrom`, as before |
| anything else (`1`, `"1"`, `0`, `7`, `"x"`) | `check: weekStart must be monday or sunday.` |
| with `dateScale` other than `W`, or without `dateRangeSplitPerScale: true` | `check: weekStart needs dateScale W and dateRangeSplitPerScale true (without dateScalePer).` |

```bash
# Nov 4-12, monday: Nov 4-8 and Nov 9-12 (28201, 6358) = sums of the daily rows
q '{"async":false,"reports":[{"kind":"rt#website","dimensions":[{"name":"site","field":"website_name"}],"metrics":[{"name":"hit","field":"hit"}],"dateRanges":[{"dateFrom":"2026-11-04","dateTo":"2026-11-12","dateFormat":"YYYY-MM-DD"}],"dateScale":"W","dateRangeSplitPerScale":true,"weekStart":"monday"}]}' | rows

# Nov 4-12, sunday: Nov 4-7 and Nov 8-12 (20572, 13987)
# Nov 1-30, monday: 6 buckets, Nov 1 alone first (0.0, 28201, 6431, 29448, 48480, 8830)
```

**Limit on `rt#dewebsite`:** with the `dedimension` segment, `weekStart` is refused unless every
date range starts on the first day of a week:

```bash
# Nov 4-12 (Wednesday), monday: refused
q '{"async":false,"reports":[{"kind":"rt#dewebsite","dimensions":[{"name":"page","field":"Page"}],"metrics":[{"name":"v","field":"scopehitvisit"}],"dateRanges":[{"dateFrom":"2026-11-04","dateTo":"2026-11-12","dateFormat":"YYYY-MM-DD"}],"dateScale":"W","dateRangeSplitPerScale":true,"weekStart":"monday","segments":[{"type":"dedimension","name":"dedimension"}]}]}' | head -c 300
# "batch::_week_start_split@1401 : check: weekStart with the dedimension segment needs every dateRange to start on a monday."

# Nov 2-12 (Monday): works, homepage 1636 (Nov 2-8) and 398 (Nov 9-12) = sums of the daily rows
# Nov 1-12 with "sunday" (Nov 1 is a Sunday): works, 1192 and 842
```

`rt#deincoming` without the `dedimension` segment clips like `rt#website`: Nov 4-12 by `media_key`,
`weekStart: "monday"`, gives GLOBAL 27991 (Nov 4-8) and 6568 (Nov 9-12), the sums of its daily rows.

**Recheck, Dec 30: still refused.** Dec 9-20 (a Wednesday) with `weekStart: "monday"` answers
`batch::_week_start_split@1476 : check: weekStart with the dedimension segment needs every dateRange
to start on a monday.` (`"sunday"` likewise). The line number moved (1401 → 1476), so the server was
redeployed, but the check is unchanged.

**Ask (still open):** clip the first week to `dateFrom` with the `dedimension`
segment, as `rt#website` and `rt#deincoming` do. The app's periods start on any day (last 7 days,
last 30 days). Until then the client would have to split the first partial week into its own
daily call.

## 3. Split rows carry no date (open)

Rows of a split come one per value per bucket, value-major, with no date column. Clients must
rebuild the buckets and match them by position, so any difference in bucket rules silently shifts
every figure to the wrong date. Still the case on December 6 (`columnHeader` holds the dimensions
and metrics only). **Ask:** add the bucket start date as a column on `dateRangeSplitPerScale`
answers.

## 4. rt#deincoming: the attributionrule segment alone returns no rows (fixed Dec 6)

On the recheck the segment form alone answers 11 levers with the same figures as the filter form
(GLOBAL 12513, SPONSOREDLINK 6198), plus a segment column holding the rule name
(`['SPONSOREDLINK', 'Premier levier', 6198]`). The client keeps the filter form, which has no extra
column. Original report:

```bash
# Segment form, media_key alone: [] (no error, no rows) on Dec 5
q '{"async":false,"reports":[{"kind":"rt#deincoming","dimensions":[{"name":"channel","field":"media_key"}],"metrics":[{"name":"visit","field":"scopehitvisit"}],"dateRanges":[{"dateFrom":"2026-11-01","dateTo":"2026-11-30","dateFormat":"YYYY-MM-DD"}],"segments":[{"type":"attributionrule","value":[6]}]}]}' | rows

# Filter form, same report: 11 levers, GLOBAL 12513, SPONSOREDLINK 6198 (6168 under the default rule)
q '{"async":false,"reports":[{"kind":"rt#deincoming","dimensions":[{"name":"channel","field":"media_key"}],"metrics":[{"name":"visit","field":"scopehitvisit"}],"dateRanges":[{"dateFrom":"2026-11-01","dateTo":"2026-11-30","dateFormat":"YYYY-MM-DD"}],"segmentFilterClauses":[{"field":"attributionrule","operator":"IN","value":[6]}]}]}' | rows
```

With a declared dimension and the `dedimension` segment, both forms work and agree. **Expected:**
the segment form works alone too, or is rejected with an error instead of an empty answer.
The client uses the filter form.

## 5. Confirmations to keep (regression checks)

Figures from December 5, all unchanged on the December 6 recheck (the refusal text now adds
"add a custom dimension to dimensions or remove the dedimension segment"):

```bash
# media_key alone, no segment: works, GLOBAL = sum of the levers (121195 hits, Nov 2026)
q '{"async":false,"reports":[{"kind":"rt#deincoming","dimensions":[{"name":"channel","field":"media_key"}],"metrics":[{"name":"hit","field":"scopehithit"}],"dateRanges":[{"dateFrom":"2026-11-01","dateTo":"2026-11-30","dateFormat":"YYYY-MM-DD"}]}]}' | rows

# media_key alone WITH the dedimension segment: refused, "check: segments - no dedimension found" (as documented)
q '{"async":false,"reports":[{"kind":"rt#deincoming","dimensions":[{"name":"channel","field":"media_key"}],"metrics":[{"name":"hit","field":"scopehithit"}],"dateRanges":[{"dateFrom":"2026-11-01","dateTo":"2026-11-30","dateFormat":"YYYY-MM-DD"}],"segments":[{"name":"dedimension","type":"dedimension"}]}]}' | rows

# Rule + device filter together: GLOBAL 69554 on Phone under rule 6
q '{"async":false,"reports":[{"kind":"rt#deincoming","dimensions":[{"name":"channel","field":"media_key"}],"metrics":[{"name":"hit","field":"scopehithit"}],"dateRanges":[{"dateFrom":"2026-11-01","dateTo":"2026-11-30","dateFormat":"YYYY-MM-DD"}],"segmentFilterClauses":[{"field":"device","operator":"IN","value":[2]},{"field":"attributionrule","operator":"IN","value":[6]}]}]}' | rows

# Rule list
curl -s -H "Authorization: Bearer $TOKEN_API" 'https://dem.api.eulerian.com/ea/v2/ea/demo-fr/db/view/get_all_name.json'
```

## 6. Smaller points

- **Estimates equal sales, in `rt#deincoming` and `rt#dewebsite`.** On December 5,
  `scopehitestimatevalid` / `...amount` returned exactly the `scopehitscartvalid` / `...amount`
  figures in `rt#deincoming` (139 and 8716691 on Nov 2026, unchanged on the Dec 6 recheck). On December 6 the same holds in
  `rt#dewebsite` by `Page`: 93 sales and 93 estimates on Nov 20-30, 25 and 25 on Dec 1-5. Looks
  like the estimate field reads the sales counter.
  **Resolved, not a bug (project owner, Dec 6):** `rt#website` shows the same equality
  (`scartvalid` = `estimatevalid` = 140, amounts 87320.91 = 87320.91, Nov 2026), so the demo data
  itself carries identical sales and estimates. Nothing to change on the server.
  ```bash
  q '{"async":false,"reports":[{"kind":"rt#dewebsite","dimensions":[{"name":"page","field":"Page"}],"metrics":[{"name":"s","field":"scopehitscartvalid"},{"name":"e","field":"scopehitestimatevalid"}],"dateRanges":[{"dateFrom":"2026-11-20","dateTo":"2026-11-30","dateFormat":"YYYY-MM-DD"}],"segments":[{"type":"dedimension","name":"dedimension"}]}]}'
  ```
- **`metrics.json?kind=rt#deincoming` listed 5 metrics** on December 5, but every `scopehit*`
  field the client uses answered. On December 6, `report/metrics.json` answers
  `class=metrics.json is not supported` for every kind.

## 7. rt#deincoming: media_key + publisher_name on the default path (closed, Dec 20)

**Closed by the project owner on December 20:** `publisher_name` will never be available at the
`mcMEDIA` level. The pointer given was `rt#publisher` on `mcWEBSITE[?].mcGLOBALPUBLISHER.mcPUBLISHER`;
it answers, but with its own counters (no `scopehit*`), no lever and no declared-dimension cross,
1 to 3% off the channel figures (google 6137 vs 6168). The owner chose one `rt#deincoming` report
per lever on `...mcMEDIAxx.mcPUBLISHER` instead: same counting as channel, publishers add up to
their lever (`src/data/translate.js`, `PUBLISHER_LEVERS`). Also, on `demo-fr` no publisher sits under
two levers: the google paid/free example below was an assumption. Original request kept below.

Still refused on the December 6 recheck, with a more precise message:
`run-rt: error while working on multi-dimensions: rt::fetch@1169 : dimension: field=publisher_name
is not available for leaf=mcMEDIA check the dimensions endpoint to find which ones are allowed.`
One lever at a time still works (SPONSOREDLINK: google 6168).

The "source" dimension of the heads needs every publisher with its lever, in the same counting as
the rest of the app, to tell paid from free traffic (google under SPONSOREDLINK vs SEARCHENGINE).
On December 5, `publisher_name` only answered below one lever, and the pair was refused:

```bash
# No path: "dimension: field=publisher_name is not available"
q '{"async":false,"reports":[{"kind":"rt#deincoming","dimensions":[{"name":"channel","field":"media_key"},{"name":"source","field":"publisher_name"}],"metrics":[{"name":"visit","field":"scopehitvisit"}],"dateRanges":[{"dateFrom":"2026-11-01","dateTo":"2026-11-30","dateFormat":"YYYY-MM-DD"}]}]}' | head -c 300; echo

# Publisher path: "dimension: field=media_key is not available" (same for mcMEDIASL, mcMEDIA*, *)
q '{"async":false,"reports":[{"kind":"rt#deincoming","dimensions":[{"name":"channel","field":"media_key"},{"name":"source","field":"publisher_name"}],"metrics":[{"name":"visit","field":"scopehitvisit"}],"path":"mcWEBSITE[?].mcDEINCOMING.*.mcPUBLISHER","dateRanges":[{"dateFrom":"2026-11-01","dateTo":"2026-11-30","dateFormat":"YYYY-MM-DD"}]}]}' | head -c 300; echo

# What exists: one lever at a time (SPONSOREDLINK: google 6168)
q '{"async":false,"reports":[{"kind":"rt#deincoming","dimensions":[{"name":"source","field":"publisher_name"}],"metrics":[{"name":"visit","field":"scopehitvisit"}],"path":"mcWEBSITE[?].mcDEINCOMING.mcMEDIASL.mcPUBLISHER","dateRanges":[{"dateFrom":"2026-11-01","dateTo":"2026-11-30","dateFormat":"YYYY-MM-DD"}]}]}' | rows
```

**Expected** (the client is already built on this shape, `src/data/translate.js`): the first
request answers one row per lever and publisher, plus a GLOBAL row per publisher (the publisher
across every lever), with the same options as the lever report: crossed with declared dimensions
(with the `dedimension` segment), the `device` segment, the `attributionrule` segment filter and
the date split. Levers without publishers (NATURAL) may answer an empty or N/A publisher.

```
media_key      publisher_name  scopehitvisit
GLOBAL         google          7548
SPONSOREDLINK  google          6168
SEARCHENGINE   google          1380
GLOBAL         newsletter      1350
MAILING        newsletter      1350
...
```

`rt#publisher` lists the same publishers (`publisher_name`, every lever) but with its own counters
and no lever column, so it cannot tell paid from free.

## 8. Declared dimensions return no rows (new, Dec 6)

`GET /ea/demo-fr/db/dedimension/search.json` now lists 25 dimensions, all active. Eight are new
and match the app dictionary (`dictionary/canonical.yml`):

| dedimension_name | id | desource_id | Neutral dimension |
| --- | --- | --- | --- |
| region | 18 | 41 | region |
| device model | 19 | 33 | device_model |
| screen size | 20 | 34 | screen_size |
| language | 21 | 45 | language |
| payment method | 22 | 21 | payment |
| lead type | 23 | 22 | lead_type |
| dayminute_s | 24 | 43 | (time of day, not in the dictionary) |
| product | 25 | 9 | product |

Every one of them returns 0 rows (no error) on Nov 1-30, Nov 20-30 and Dec 1-5, with
`scopehitvisit`, `scopehitscartvalid` and `scopehitestimatevalid`. In the same calls `Page`
answers 301, 260 and 220 rows (4523 visits on Dec 1-5).

```bash
q '{"async":false,"reports":[{"kind":"rt#dewebsite","dimensions":[{"name":"d","field":"region"}],"metrics":[{"name":"visit","field":"scopehitvisit"}],"dateRanges":[{"dateFrom":"2026-12-01","dateTo":"2026-12-05","dateFormat":"YYYY-MM-DD"}],"segments":[{"type":"dedimension","name":"dedimension"}]}]}' | rows
# []   (same for every new name above)
```

The older declared dimensions behave the same: `Ville` and `Navigateur` now return 0 rows (on
December 5 they returned one `N/A` row), and so do `Type de vente`, `Magasins`, `Audiences`,
`Références produits`, `Paramètres produits`, `Moteur_1`, `ereplay-platform` and
`Changement de profil` on Nov 1 - Dec 5. Only `Page` and `context` (one row, `cat_1`, 12915) have
data. `Page` crossed with `Ville` returns 0 rows, and so does `media_key` crossed with `region` in
`rt#deincoming`. Unchanged on the December 6 recheck.

**To check:** do declared dimensions collect only from their declaration date (then data should
appear from Dec 6 on), or are they not fed at all? The `_s` dimensions (region, language, city,
browser...) should be filled on every visit of the demo.

**Answer (project owner, Dec 30):** declared dimensions collect only from their declaration date.

**Recheck, Dec 30**, on Dec 7-29 (after the Dec 6 declarations) and Dec 25-29, `scopehitvisit`:

| dedimension_name | desource_id | Rows |
| --- | --- | --- |
| region | 41 (geolocregion_s) | 0 |
| language | 45 (lang_s) | 0 |
| device model | 33 (devicehardware_s) | 0 |
| screen size | 34 (devicescreeninches_s) | 0 |
| dayminute_s | 43 | 0 |
| Ville | 29 (geoloccity_s) | 0 |
| Navigateur | 32 (devicebrowser_s) | 0 |
| payment method | 21 | 0 |
| lead type | 22 | 0 |
| Références produits | 10 (productlist) | 0 |
| **Testpsa** | **54 (geoloccity, not `_s`)** | **2626 cities** (922 on Dec 25-29) |
| Type de vente | 20 | 1 (`web_simple`) |
| product | 9 | 100 |

So collection from the declaration date does not explain it: the dimensions declared on Dec 6 have
three weeks of traffic behind them and still answer nothing. The city is the clearest case: the
same visits answer 2626 cities on desource 54 (`geoloccity`) and none on desource 29
(`geoloccity_s`). **To check:** are the `_s` sources fed on `demo-fr`? Do payment method (21) and
lead type (22) need sales and leads that the demo tag does not send?

## 9. `product` dedimension: server error (Dec 6, fixed by Dec 30)

**Fixed.** On Dec 30 the request below answers 14 products on Dec 1-5 and 100 rows on Dec 7-29
(names like `Produit # 66045`). Original report kept below.

```bash
q '{"async":false,"reports":[{"kind":"rt#dewebsite","dimensions":[{"name":"d","field":"product"}],"metrics":[{"name":"visit","field":"scopehitvisit"}],"dateRanges":[{"dateFrom":"2026-12-01","dateTo":"2026-12-05","dateFormat":"YYYY-MM-DD"}],"segments":[{"type":"dedimension","name":"dedimension"}]}]}' | rows
# rt::_multi_metaprocess_req_case_mgroup@1094 : run-rt: unable to find the desource class=productpage
```

On Nov 20-30 the same request returns 0 rows with no error. Unchanged on the recheck (request id
`BC2CD34DF7FB4F74AD1D0B99C8FE7BE9`). `desource_id` 9 seems to point to a
`productpage` class the report engine does not know.

## 10. Several flat reports in one request (request, new on Dec 20)

`flat_aggregate.json` takes a `reports` array, but refuses more than one report:

```bash
q '{"async":false,"reports":[
  {"kind":"rt#deincoming","path":"mcWEBSITE[?].mcDEINCOMING.mcMEDIASL.mcPUBLISHER","dimensions":[{"name":"source","field":"publisher_name"}],"metrics":[{"name":"v","field":"scopehitvisit"}],"dateRanges":[{"dateFrom":"2026-11-01","dateTo":"2026-11-30","dateFormat":"YYYY-MM-DD"}]},
  {"kind":"rt#deincoming","path":"mcWEBSITE[?].mcDEINCOMING.mcMEDIAPT.mcPUBLISHER","dimensions":[{"name":"source","field":"publisher_name"}],"metrics":[{"name":"v","field":"scopehitvisit"}],"dateRanges":[{"dateFrom":"2026-11-01","dateTo":"2026-11-30","dateFormat":"YYYY-MM-DD"}]}]}' | head -c 300
# "batch::check@2512 : check: if you request a flat report in output.type then you cannot query
#  multiple reports at once."   (same with any output.type in the body)
```

**Recheck, Dec 30: still refused**, with two valid reports: `batch::check@2589 : check: if you request
a flat report in output.type then you cannot query multiple reports at once.` (request id
`ADE9A0D3276BA1CAAC5D9BDD11D89C24`). The line number moved (2512 → 2589), the check is unchanged.

**Why it matters:** the "source" dimension needs one report per lever, because `publisher_name`
only exists below one lever (item 7). That is 8 requests per source query on `demo-fr` (levers SL,
ML, AF, PT, OF, SC, AD, TF), plus the totals report. The same holds for every screen that needs a
table and its totals (2 reports), or a comparison period (twice the reports). The client sends at
most 2 requests at a time, so 9 reports are 5 sequential round trips. Path wildcards do not help:
`*`, `mcMEDIA*`, `mcMEDIA?`, `{SL,AF}`, `SL|AF` and `**` all answer one empty-named row with the
GLOBAL figures, and `mcMEDIA[?]` is refused ("multiple [?]").

**Expected:** several reports in one `flat_aggregate.json` request, answered as an array with one
entry per report, in request order, each in today's shape (`columnHeader`, `data`, `rowCount`,
`path`), and each carrying its own error when it fails (one bad report should not fail the others).

```json
{ "error": false, "data": [
  { "content": { "kind": "rt#deincoming", "path": "...mcMEDIASL.mcPUBLISHER", "columnHeader": [...], "data": [["google", 6168]] } },
  { "content": { "kind": "rt#deincoming", "path": "...mcMEDIAPT.mcPUBLISHER", "columnHeader": [...], "data": [["groupon", 419], ["adventureconseil", 297]] } }
] }
```

Any limit on the number of reports per request is fine as long as it is documented (the client
needs up to 18: 8 levers and totals, times 2 for a comparison).

## Client side, once decided

`src/data/translate.js` (the only file that knows the report syntax) and `src/data/rows.js`
(`bucketsIn`):

- Month: nothing to change. The client never worked around the trailing bucket (it raised
  "Unexpected row count in a date split"), so the fix makes monthly charts work as is.
- Week: done (Dec 6). Every `W` split sends `weekStart: "monday"`, matching `bucketsIn`. A weekly
  split with the `dedimension` segment on a period not starting on a Monday is refused client side
  with a QueryError ("unavailable" in the widget) until the server clips the first week (item 2).
- A date column (item 3) would remove the position matching.
- Several reports per request (item 10): `src/data/liveSource.js` would send all the reports of a
  query in one request and split the answer, keeping the per-report cache. `translate.js` already
  plans every query as a list of reports and needs no change.
