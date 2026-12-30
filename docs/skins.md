# Skin reference

A skin is a folder `skins/<id>/` with two files, `skin.yml` and `theme.css`. Drop the folder in,
rebuild, and the skin appears on the login panel. No code change.

New here? Follow the step-by-step [tutorial](skin-tutorial.md). In short:

```bash
npm run new-skin -- acme          # skins/acme/ from a working template, labelled "Style #N"
npm run check-skins               # validation, CSS scoping and same-numbers checks for every skin
```

## skin.yml

```yaml
id: acme                    # folder name
label: "Style #10"          # always "Style #N", quoted (# starts a YAML comment)
order: 10                   # position on the login panel
preselected: false          # true on one skin only: selected when the login panel opens

shell:
  nav: left                 # left | top
  dateRange: screen         # header | screen: where the date picker sits
  brand: Analytics · Boréal  # text in the skin header (no logos)

labels:                     # neutral id → this skin's wording (src/data/catalog.js lists ids)
  sessions: Visits
values:                     # relabel dimension values, one-to-one
  channel: { SEO: Organic Search }
formats:                    # written as examples
  number: "1,234"           # or "1 234", "1.234"
  decimal: "1.23"
  percent: "12.34%"         # or "12,3 %", "12%"
  currency: "€1,234.56"     # or "1 234,56 €"
  duration: hh:mm:ss        # or "m s" (2m 19s), "min s" (2 min 19s), "s"
  date: "MMM d, yyyy"       # yyyy yy MMMM MMM MM M dd d EEEE EEE
  dateShort: "MMM d"
ui:                         # chrome strings (defaults in src/skins/loader.js)
  period: "Period:"
  presets: { thisMonth: Current month }

nav:                        # leaves open screens; groups have children
  - { label: Home, screen: overview, icon: home }
  - label: Acquisition
    icon: signpost
    children:
      - { label: Channels, screen: channels }

screens:                    # every skin should have an "overview" (used by the all heads grid)
  overview:
    title: Overview
    widgets:
      - { component: KpiTile, metrics: [sessions, users], span: 6 }
```

`span` is out of 12 columns. Icons: names listed in `src/components/icons.js` (Lucide).

## Widgets

| Component | Options |
| --- | --- |
| `KpiTile` | `metrics`, `layout` (tiles, strip, list), `sparkline`, `sparklineArea`, `compare: false` |
| `TimeSeriesChart` | `metrics` (1–2), `breakdown` (dimension), `top`, `type` (line, area, bar), `stack`, `smooth`, `granularity`, `legend`, `headline` (period total above the chart), `height` (200–360 in steps of 40) |
| `BreakdownChart` | `metric`, `dimension`, `type` (pie, donut, bar), `top`, `others`, `height` |
| `DataTable` | `dimensions` (1–2), `metrics`, `sort`, `limit`, `pageSize`, `rank`, `totals` (top, bottom, none), `percentOfTotal`, `search`, `secondary` (dimensions the user can add as a second column, on a one-dimension table; `ui.secondary` names the picker), `drill` (dimensions to drill into: a row click filters the whole screen by that value and the table moves to the next dimension; widgets the filter cannot reach keep their numbers with a note). With the period comparison on, every number shows the previous value and the change; `compare: false` turns it off |
| `FreeformTable` | `rows` (1–2 dimensions), `columns` (pivot dimension, with one row dimension), `top` (pivot columns), `metrics`, `bars`, `percent`, `pageSize`, `rail: { dimensions, metrics }` (editable component list; combinations no table can answer are greyed out) |
| `QueryBuilder` | `metrics` (measures offered), `dimensions` ("group by" offered), `charts` (line, bar, table; default all), `start` (`{ metrics, breakdown, chart, interval }`, the first question), `top`, `height`. The user picks one or two measures, a group by and a chart; the answer is a regular `TimeSeriesChart`, `BreakdownChart` or `DataTable`, so segments and drill-down apply. A measure can be a formula "a ÷ b" between two offered metrics (metric id `a/b`, or `a/b%` shown as a percentage; skins may list formula ids in `metrics` and `start` too). In demo mode the page address always holds the question, the picked segments and the period (`?skin=…&q=…`, no credentials); in live mode the address stays clean (segments may hold the site's own values, which should not stay in browser history) and "Copy link" builds the link on demand. A link opened without a session returns to it after login. Choices the data cannot answer are disabled. Wording: `ui.qb*` |
| `FunnelChart` | `dimension` (usually `page_group`), `steps` (2–6 values of it), `metric` (counted per step, default `sessions`: the visits that viewed the step), `final` (optional last step, a metric such as `conversions`), `finals` (final metrics the user may pick), `editable` (step editor: pick, reorder, add, remove). An open funnel: each step is counted on its own, visits are not followed from step to step, and the widget says so; ratios are "this step ÷ previous step". Segments compare as one bar per segment, the period comparison as a change per step. Live mode needs the dimension declared on the site. Wording: `ui.funnel*` |
| `SessionLog` | `pageSize`, `expanded`, `layout` (rows, cards). Reads the synthetic session files, in both modes |

Every widget frame has an export menu (☰, top right): "Download CSV", "Download Excel" (.xlsx)
and "API request (curl)". All three are built in the browser from what the widget shows now
(period, comparison, drill-down, compared segments), without a new request. CSV and Excel hold
one row per result row plus a total row, with a segment and a period column when those are
compared; text that a spreadsheet would run as a formula is neutralised. The API request is a
shell script of `curl` calls with the Eulerian report bodies: in live mode the ones sent, in demo
mode the ones the same question would send (host, site and dimension names are placeholders).
The token is read from `$EULERIAN_TOKEN`, never written. The
session log exports its sessions and has no API request. Wording: `ui.export*`.

## Segments

Every screen shows a segment bar above its widgets. A segment is a name plus visit conditions
(channel, source, campaign, device, browser, OS, country, city; "is" or "is not", one or more
values), all of which must hold. Page group and page conditions read "visited" or "did not
visit" and keep whole visits (filter `scope: visit`): exact in demo mode; the live API cannot
filter that way yet, so live widgets show their unfiltered numbers with the note. Segments belong to the session: they stay picked across screens
and heads and are cleared at logout. Picking one filters every widget, like a drill-down step.
Picking two to four compares them, each in a chart colour (`--chart-1` … `--chart-4`):

- `KpiTile`: one line per segment in each tile (no sparkline, no period delta).
- `TimeSeriesChart` without `breakdown`: one series per segment.
- `BreakdownChart` with `type: bar`: one bar per segment and value.
- `DataTable`: one value per segment in every cell and total, rows sorted on the first segment.

In a `KpiTile`, a metric the selection cannot reach (bounce rate under a channel segment) shows
all visits with a small note, while the other tiles are filtered. Other widgets (pies, charts with
a breakdown, `FreeformTable`) show all visits with the note
`ui.notCompared`. While segments are compared, the period comparison is not shown. A widget a
condition cannot reach (the page report only filters by device; a live site that does not
declare a dimension) keeps its numbers with the note `ui.notFiltered`. The bar's wording comes
from the `ui.segment*` keys (defaults in `src/skins/loader.js`).

Every widget also takes `title`, `span`, `bare` (no card frame) and `filters`
(`[{ dim, op: eq | neq | in | nin, value }]`). All widgets read the one shared period, which is
what keeps every skin on the same numbers.

## theme.css

Scope every rule to the skin: `[data-skin='acme'] …`. Most looks only need custom properties:

```css
[data-skin='acme'] {
	--skin-font: Arial, sans-serif;  /* system fonts or bundled open fonts only */
	--skin-accent: #0a7;
	--skin-nav-bg: #123;
	--chart-1: #0a7;                 /* chart palette, --chart-1 … --chart-8 */
	--chart-area-opacity: 0.1;
}
```

The full list of properties is at the top of `src/styles/skin-base.css`, with the class names
(`ehs-widget`, `ehs-kpi`, `ehs-table`, …) you can restyle. No `url()`, `@import` or `@font-face`
to remote hosts, and never copy third-party CSS.
