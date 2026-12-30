# Tutorial: create a skin

This walks you from nothing to a finished skin in about an hour. A skin is two files,
`skins/<id>/skin.yml` (wording, menu, screens) and `skins/<id>/theme.css` (look). You never touch
JavaScript, and every skin automatically shows the same numbers as all the others.

Every key is described in the reference, [docs/skins.md](skins.md). This page is the path through it.

## Before you start

You need Node 22+ and a clone of the repository:

```bash
npm install
```

Read the rules once. A pull request that breaks one is closed:

- The skin is labelled "Style #N". Never name the product it evokes, anywhere: label, comments,
  commit messages or pull request.
- Recreate the feel from public screenshots, from scratch. Never copy the product's CSS, HTML or
  JavaScript, and never open its stylesheets to lift values.
- No logos, wordmarks, vendor icons, proprietary fonts or screenshots anywhere in the repo.
  Icons come from the shared Lucide set; fonts are system stacks.
- No remote resources: no `url()`, `@import` or `@font-face` in `theme.css`.

## 1. Generate the skin

Run the generator. It picks the next free number:

```bash
npm run new-skin
```

This creates `skins/style-9/skin.yml` and `skins/style-9/theme.css`, labelled "Style #9", from a template that already works:
five screens (overview, channels, pages, an editable explore table and a visits log) and a
neutral look. Pass an id to choose the folder name: `npm run new-skin -- my-style`.

## 2. See it running

```bash
npm run dev
```

Open the URL Vite prints, click **Explore with demo data**, pick **Style #9**, tick the box and
enter. Keep this tab open: every save of `skin.yml` or `theme.css` reloads it.

Switch to another head with the **Head** menu at any time to compare. The numbers never change;
only the interface does.

## 3. Gather references

Collect five to ten public screenshots of the product (public docs, help centre, review sites).
Keep them on your machine, not in the repo. For each one, note:

- **Layout:** side menu or top tabs, where the date picker sits, how dense the screens are.
- **Wording:** "Sessions" or "Visits"? "Revenue" or "Turnover"? How channels are named.
- **Formats:** thousands separator, decimals, currency position, duration style, date style.
- **Look:** background, menu colour, accent colour, card style (shadows, borders, radius),
  font feel (geometric, humanist, condensed), chart colours in series order.

## 4. Wording and formats (skin.yml)

Start at the top of `skin.yml`.

**`shell`**: `nav: left` for a side menu, `nav: top` for tabs. `dateRange: header` or `screen`.
`brand` is the text in the skin header, for example `Analytics · Atelier Boréal`.

**`labels`**: rename neutral metrics and dimensions the way the product does. The neutral ids are
listed in `src/data/catalog.js`:

```yaml
labels:
  sessions: Visits
  users: Unique visitors
  revenue: Turnover
  channel: Traffic source
```

**`values`**: rename dimension values, for example the channel names. Keep it one-to-one, or two
rows would share a name with different numbers (the check refuses it):

```yaml
values:
  channel: { SEO: Organic, SEA: Paid search, Emailing: Newsletter }
```

**`formats`**: written as examples of the output.

```yaml
formats:
  number: "1 234"       # French grouping
  percent: "12,3 %"
  currency: "1 234,56 €"
  duration: "min s"     # 2 min 19s
  date: "d MMM yyyy"
```

**`ui`**: chrome wording such as `period`, `compare`, `total` or preset names. Defaults are in
`DEFAULT_UI` in `src/skins/loader.js`.

## 5. Menu and screens (skin.yml)

**`nav`** builds the menu. A leaf opens a screen; a group has `children`. Icon names come from
`src/components/icons.js`:

```yaml
nav:
  - { label: Dashboard, screen: overview, icon: dashboard }
  - label: Acquisition
    icon: signpost
    children:
      - { label: Sources, screen: channels }
```

**`screens`** are 12-column grids of widgets. Keep an `overview` screen: the all heads grid shows
it for every skin, and it must show `users`. Each widget has a `component` and options; `span` is
its width out of 12.

```yaml
screens:
  overview:
    title: Dashboard
    widgets:
      - { component: KpiTile, metrics: [sessions, users, revenue], layout: strip }
      - { component: TimeSeriesChart, metrics: [sessions, pageviews], legend: true, span: 8 }
      - { component: BreakdownChart, metric: sessions, dimension: device, type: donut, span: 4 }
```

The six widgets are `KpiTile`, `TimeSeriesChart`, `BreakdownChart`, `DataTable`, `FreeformTable`
and `SessionLog`. Their options are in the [widgets table](skins.md#widgets). Try to match each
reference screenshot with the closest widget and options; do not aim for pixel perfection.

Not every metric combines with every dimension. The rules follow Eulerian's data model
(`src/data/scope.js`): for example bounce rate exists only site-wide or by landing page, and
entrances and exits only by page. If you ask for a combination that cannot be answered,
`npm run check-skins` names the widget and the combination.

## 6. Look (theme.css)

Work in two passes.

**Custom properties first.** The generated file lists the main ones with neutral values. Change
them from your notes: page and menu colours, accent, radius, shadow, font stack, chart palette.
This alone usually gets most of the way.

```css
[data-skin='acme'] {
	--skin-font: 'Segoe UI', Roboto, Arial, sans-serif;
	--skin-nav-bg: #13294b;
	--skin-nav-fg: #c9d3e6;
	--skin-accent: #0f7bd9;
	--chart-1: #0f7bd9;
}
```

**Component rules second**, for what properties cannot express: an active menu marker, uppercase
table headers, a KPI border. Class names are in `src/styles/skin-base.css`. Every selector must start
with your skin's attribute:

```css
[data-skin='acme'] .ehs-nav__item.is-active {
	border-left: 3px solid #0f7bd9;
}
[data-skin='acme'] .ehs-table th {
	text-transform: uppercase;
	font-size: 11px;
}
```

Fonts: pick a system stack with the right feel. Bundled open fonts are a later addition; until
then, no `@font-face`.

## 7. Check it

```bash
npm run check-skins
```

This runs the skin checks only (a few seconds):

- the skin validates: known ids, valid icons, menu targets that exist, data combinations the demo
  tables can answer, one-to-one value labels, an `overview` screen;
- `theme.css` scopes every rule and loads nothing remote;
- every total on every screen equals the data layer, for two periods, in your skin's own format.

Then run everything once before opening a pull request:

```bash
npm run lint && npm test && npm run build
```

## 8. Open a pull request

Include in the description:

- what kind of interface you recreated, in generic terms (no product name);
- a short note of what you matched (menu, wording, palette) and what you left out.

Checklist:

- [ ] Label is "Style #N", and no product name appears anywhere in the change.
- [ ] No logos, vendor icons, fonts, screenshots or copied CSS.
- [ ] `npm run check-skins`, `npm run lint`, `npm test` and `npm run build` pass.
- [ ] Checked at phone width (about 400px) as well as desktop.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| The skin is not on the login panel | The folder name must equal `id`, and the folder must hold exactly `skin.yml` and `theme.css`. Restart `npm run dev` after creating a folder. |
| A menu entry shows no icon | Unknown icon name: use one from `src/components/icons.js`. `check-skins` lists them. |
| A widget says it cannot load | The metric/dimension combination does not exist in the data. `check-skins` names it; pick another dimension or metric. |
| Charts keep default colours | `--chart-*` properties must sit on `[data-skin='<id>']` itself, not on a child selector. |
| Two rows with the same name | A `values` map gives two values the same label. Make the labels unique. |
