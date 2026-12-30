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
| `SessionLog` | `pageSize`, `expanded`, `layout` (rows, cards). Reads the synthetic session files, in both modes |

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
