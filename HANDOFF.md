# eulerian-headless-showcase — Handoff for Claude Code

Oct 10, 2026 · @Mathieu

## Purpose and message

eulerian-headless-showcase is an open-source, educational web app that shows the same Eulerian data in eight well-known analytics interface styles. It is a marketing stunt around headless analytics: the value sits in the Eulerian data vault and in data collection, while the interface on top is interchangeable.

The skins are the backdrop, not the product. Every design choice should make the data vault the hero.

v1 succeeds when:

- All eight skins show identical numbers for the same period and query.
- "Go headless" strips any skin away and shows the same numbers as raw rows.
- Adding a skin needs only a `skin.yml` and a `theme.css`, with no code change.
- The public demo works without credentials and makes zero calls to Eulerian.
- A user with Eulerian credentials sees their own aggregates in every skin.

## Locked decisions

These are settled. Changing any of them needs the project owner's approval.

| Area | Decision |
| --- | --- |
| Distribution | Open source, MIT license, public repo `eulerian-headless-showcase` |
| Hosting | GitHub Pages only. No server, no backend in the repo, nothing hosted on Eulerian infrastructure |
| App | Static single-page app: Vue 3, Vite, Pinia, vue-router with hash history, ECharts via vue-echarts |
| API access | The browser calls the Eulerian API directly. CORS is confirmed open |
| Perl | Tooling only: the synthetic data generator in `tools/` |
| Modes | Demo (synthetic data, no credentials) and Live (user's credentials, aggregates from the dedimension API) |
| Session data | Always synthetic in v1, in both modes. Labelled "Synthetic sessions" in live mode |
| Credentials | Entered on the login panel, held in memory only, sent only to the Eulerian API |
| Trademarks | Skins are "Style #1" to "Style #8": no product or vendor name anywhere in the repo (project owner, Dec 30 2026). No vendor logos, wordmarks, icon sets or proprietary fonts |

## v1 scope and backlog

v1 ships eight skins, the login panel, demo and live data, a synthetic session log, segments, a query builder and the showcase features. Funnels and retention wait for a later version.

In v1:

- Eight skins: Style #1 to Style #8.
- Login panel with residency, grid, token, credential check, skin selection and disclaimer.
- Demo data source and live data source behind one query function.
- Session log on synthetic data, used by Style #5 and Style #6.
- Segments on every skin: a builder (visit conditions on channel, source, campaign, device, browser, OS, country, city), one segment to filter every widget, two to four to compare them side by side (added Dec 30 2026, project owner).
- Open funnels (widget `FunnelChart`): page group steps counted on their own, with an editable step list. Every style has a funnel screen, placed in its own menu (for example Conversions › Funnel visualization in Style #1, Explore › Funnel exploration in Style #2, Ecommerce › Funnels in Style #5).
- Query builder (widget `QueryBuilder`): measures (formulas "a ÷ b" included), group by, chart and interval picked by the user, shareable as a link. Style #7 (Segmentation) and Style #8 (Insights) have a screen for it. Segments also take page conditions ("visited the checkout"), demo mode only for now.
- Showcase features: go headless, all heads grid, anatomy page, about page.
- Deployment to GitHub Pages.

Deferred, to record in `ROADMAP.md` at repo creation:

- Funnels.
- Retention and cohorts.
- Live session data from Eulerian, replacing the synthetic session log.

Dimension breakdowns in normal reports stay in v1. Segments, segment comparison and the query builder moved into v1 on Dec 30 2026.

## Login panel

The login panel is the first screen, in two steps: the data (demo or an Eulerian account), then skin and disclaimer. The Enter button stays disabled until every rule below is met.

```mermaid
flowchart LR
  A[Step 1: credentials] -->|Verify| B{Credential check}
  B -->|200| C[Step 2: skin + disclaimer]
  B -->|error| A
  D[Explore with demo data] --> C
  C -->|Enter| E[App]
```

A failed check loops back to the credentials; the demo link skips straight to skin selection.

### Step 1: credentials

Redesigned on Oct 10 2026 (project owner) from the real Eulerian API: the API host is per customer, and a token can read several sites. Details in `docs/eulerian-api.md`.

| Field | Control | Rules |
| --- | --- | --- |
| Data residency | Choice of two: Canada, Europe | Required, Europe pre-selected. Picks the datacenter: `.com` (Europe) or `.ca` (Canada) |
| Customer domain | Text input, followed by `.api.eulerian.{com\|ca}` | Required, trimmed, lowercased, one DNS label. The API host is `https://{customer}.api.eulerian.{com\|ca}/ea/v2` |
| API token | Text input, shown in clear (project owner decision, Oct 10 2026) | Required. Memory only. Never logged, persisted, or sent anywhere except the customer's API host |
| Verify credentials | Button | Enabled when the three fields are filled. Lists the token's sites (Appendix A) |
| Site | Select, shown after a successful check | Required in live mode. One of the token's sites (`website_name`), picked automatically when there is only one. It is the `{site}` of every data call |

Editing residency, customer or token after a successful check resets the state to unverified and clears the site. The check times out after 10 seconds.

| Check result | What the user sees |
| --- | --- |
| Sites listed | Confirmation with the API host and the site select. Step 2 unlocks once a site is picked |
| `TOKEN_INVALID` (HTTP 200), 401 or 403 | "Token is invalid or expired." |
| No site | "This token has no access to any site." |
| 429 | "Too many attempts. Retry in N seconds." N comes from `Retry-After` |
| Unknown customer, network error, CORS error, 5xx or timeout | "Could not reach {host}. Check the customer domain and the residency, or try again later." |

Credentials are always typed on the login panel. The development pre-fill from `.env.development.local` was removed on Dec 30 2026.

### Step 2: skin and disclaimer

- Eight skin cards with text labels only ("Style #2"), no vendor logos.
- Style #1 is pre-selected (`preselected: true` in its skin.yml; project owner decision, Oct 10 2026). One disclaimer checkbox, always shown, covers every skin: "I understand this is an educational showcase. The styles are recreated from scratch and are not endorsed by, sponsored by or affiliated with any analytics vendor." Changing the skin keeps the tick (project owner decision, Oct 10 2026).
- Enter is enabled only when the credentials are verified (or demo mode is chosen), a skin is selected, and the checkbox is ticked.

Step 1 shows two blocks, "Explore demo data" first (one button, no account) and "Connect your Eulerian account" below an "or" divider; the block in use is highlighted. Demo skips the credential check. Skin selection and the disclaimer still apply.

### After entering

- The app title, in the header and the browser tab, names the selected style. Example: "Eulerian Headless Showcase · Style #2".
- Switching to another skin inside the app asks for nothing. An info icon next to the app title opens a notice (hover, focus or click) that says the layout is recreated for showcase purposes and that it is not endorsed by, sponsored by or affiliated with any analytics vendor (project owner decision, Oct 10 2026). The login acknowledgement stays.
- The all heads grid shows the same notice, covering every style it shows. No extra acknowledgement.
- Logout clears the token and returns to the login panel. A page reload also returns there, because the token lives in memory only.

## Architecture and repo layout

The app is fully static: GitHub Pages serves it, and the browser either reads bundled demo data or calls the Eulerian API with the user's credentials. Skins and components never know which source is active, because both sources implement one function, `query(neutralQuery)`.

```mermaid
flowchart LR
  S[Skins / components] --> Q["query(neutralQuery)"]
  Q --> D[demoSource → public/demo-data]
  Q --> L[liveSource → translate.js → Eulerian dedimension API]
```

Both sources answer the same query function, so a skin renders the same way on demo files or live data. The token only ever reaches the Eulerian API.

```
eulerian-headless-showcase/
├─ src/
│  ├─ config/residency.js      # Canada / Europe → API base URLs
│  ├─ auth/checkCredentials.js # calls the credential check endpoint
│  ├─ data/source.js           # query(neutralQuery) → demo or live
│  ├─ data/demoSource.js       # group-bys over public/demo-data
│  ├─ data/liveSource.js       # the only file that calls dedimension
│  ├─ data/translate.js        # neutral query → dedimension request
│  ├─ components/              # shared, vendor-neutral components
│  ├─ views/                   # Login, SkinShell, Headless, AllHeads, Anatomy, About
│  ├─ stores/                  # Pinia: session (token in memory), skin, period
│  └─ skins/loader.js          # loads skin.yml + theme.css
├─ dictionary/canonical.yml    # neutral metrics/dimensions → Eulerian identifiers
├─ skins/<id>/skin.yml, theme.css
├─ public/demo-data/           # generated by tools/, committed
├─ tools/make-demo-data.pl     # Perl generator
├─ mocks/                      # MSW mocks: credential check + dedimension (dev only)
├─ ROADMAP.md
└─ .github/workflows/pages.yml
```

Skin ids: `eulerian`, `style-1`, `style-2`, `style-3`, `style-4`, `style-5`, `style-6`, `style-7`, `style-8`.

## Data layer

Every screen asks for data through one neutral query and gets one result shape back, whatever the skin or the source.

### Neutral query

```js
{
  metrics:     ['sessions', 'pageviews'],
  dimensions:  ['channel'],                        // 0 to 2 in v1
  filters:     [{ dim: 'device', op: 'eq', value: 'mobile' }],
  period:      { from: '2026-09-01', to: '2026-09-30' },
  compare:     { from: '2026-08-01', to: '2026-08-31' }, // optional
  granularity: 'day',                              // day | week | month | none
  sort:        { by: 'sessions', dir: 'desc' },
  limit:       50
}
```

### Result

```js
{
  columns: [{ id: 'channel', kind: 'dimension' }, { id: 'sessions', kind: 'metric' }],
  rows:    [{ channel: 'SEO', sessions: 1234 }],
  totals:  { sessions: 5678 },
  compare: { rows: [], totals: {} },               // when compare is set
  meta:    { source: 'demo' | 'live', query, request } // request = dedimension call, live only
}
```

`meta` feeds the go headless view: it shows the raw rows, the neutral query and, in live mode, the dedimension request that was sent.

### Sources

- `demoSource.js` computes any query in JavaScript from the generated hit-level visit file, with the same scope rules as Eulerian (`scope.js`).
- `liveSource.js` calls `translate.js`, sends the requests, then normalises the responses to the result shape. Built on Oct 10 2026 against the demo account; how each query maps to `rt#website`, `rt#pagetree` and `rt#dewebsite` reports is in `docs/eulerian-api.md`.
- After login the live source reads the site's declared Dimension Explorer dimensions and device types. A widget asking for a dimension the site does not declare shows "Not available for this site" instead of numbers.
- Live caching: one in-memory entry per query, keyed by a hash of query + grid + residency, cleared on logout. Identical queries from several skins share one entry.
- Live load limits: at most 2 requests in parallel and 30 started per minute (sliding window, retries and discovery included; later calls wait their turn and the header says so with a countdown), back off on 429 using `Retry-After`, no auto-refresh, abort requests when the user navigates away. The limit is per tab, shared by the tab's sources (a site switch does not start a fresh minute): there is no backend to count across users. Logout and a site switch stop the previous source: calls on the wire are aborted, queued ones are never sent, and its token reference is dropped.
- `translate.js` is the only file that knows dedimension syntax. Its spec waits on a sample request and response from Eulerian.
- `scope.js` holds the Eulerian scope rules shared by both sources: which metric exists for which dimensions, how it is counted, and whether rows add up.

### Scopes (project owner, Oct 10 2026)

Every report, basic or free-form, goes through dimension queries. Every KPI can be crossed with every dimension. A KPI is counted at a scope: `scopehit…` on every matching hit, `scopevisit…` once per visit (attributed to the first page when crossed with pages), `scopedvisitor…` once per daily unique visitor, `scopevisitor…` once per unique visitor and calendar month.

| Query mode | When | Counting |
| --- | --- | --- |
| visit | Visit-level dimensions only (marketing, `_s` session-start dimensions), or none | Totals per visit attribute |
| hit | A page-level dimension (page, page group) | Hit scope: sessions = visits that saw the page; sales on the page where they happened |
| entry | Landing page | Visit scope, attributed to the first page |

- Unique visitors are bound to the calendar month: over several months the figure is the sum of each month's distinct visitors. Daily unique visitors are summed per day.
- Bounces exist at page level only: by landing page, or site-wide.
- Entrances are visit-scope visits by page. Exits come from a separate report endpoint (TBD for M6).
- Not available, so removed from v1: session duration, engagement rate, new visitors, events.

### Dictionary

`dictionary/canonical.yml` maps each neutral id to its Eulerian identifier, with a one-line definition and notes where the counting needs explaining.

The mapping, with the KPI for each query mode, is in `dictionary/canonical.yml`. Summary:

| Neutral metric | Meaning | Eulerian KPI |
| --- | --- | --- |
| sessions | Visits | `scopehitvisit`; `scopevisitvisit` by landing page |
| pageviews | Page views | `scopehithit` |
| users | Unique visitors, monthly bound | `scopehitvisitor` |
| daily_users | Daily unique visitors | `scopehitdvisitor` |
| bounce_rate | Share of single-page visits, page level only | TBD |
| pages_per_session | Page views per visit | `scopehithit` / `scopehitvisit` |
| conversions | Sales | `scopehitscartvalid` |
| revenue | Turnover | `scopehitscartvalidamount` |
| conversion_rate | Sales per visit | `scopehitscartvalid` / `scopehitvisit` |
| avg_order_value | Turnover per sale | `scopehitscartvalidamount` / `scopehitscartvalid` |
| leads | Leads | `scopehitestimatevalid` |
| lead_revenue | Lead turnover | `scopehitestimatevalidamount` |
| entrances | Visits starting on a page | `scopevisitvisit` by page |
| exits | Visits ending on a page | Separate endpoint (visitout), TBD |

| Neutral dimension | Level | Eulerian dimension |
| --- | --- | --- |
| date | Time | TBD |
| channel, source, campaign | Visit | Marketing dimensions (channel, publisher, campaign), names TBD |
| device, browser, os | Visit | `devicetype_s`, `devicebrowser_s`, `deviceplatform_s` |
| country, city | Visit | `geoloc_s`, `geoloccity_s` |
| page | Hit | `pageinfo` |
| page_group | Hit | `pagegroup` |
| landing_page | Entry | `pageinfo` with visit-scope KPIs |

`_s` dimensions keep the value captured at the start of the visit; their plain counterparts follow changes during the visit. The demo uses the `_s` form.

Cross-store breakdowns go through the Dimension Explorer dimensions (`groupe_par_dimension_(dedimension)`).

## Synthetic data

One Perl script generates every session first, then computes all demo aggregates from those sessions. The session log, all eight skins and the headless view therefore agree to the unit, which is the data vault story in miniature.

### Generator: `tools/make-demo-data.pl`

- Core Perl plus `JSON::PP` only, no CPAN dependencies, so it runs on GitHub runners as is.
- Deterministic: fixed seed, fixed end date (2026-09-30), 90 days, about 50,000 sessions. Rerunning produces identical files.
- A fictional e-commerce store (placeholder name: Atelier Boréal), visitors mostly in France and Canada.
- Realistic shapes: weekly rhythm, a channel mix, a device mix, new vs returning visitors, a small share of sessions with orders, and custom-order quote requests as leads.
- Prices in EUR for the whole dataset.

### Output in `public/demo-data/`

| File | Grain | Holds |
| --- | --- | --- |
| `visits.json` | One row per visit | Visit dimensions, visitor id, the visit's pages in order, sales and leads with the hit they happened on |
| `meta.json` | Dataset | Generator-side totals and checks, used by the tests |
| `sessions/page-NNN.json` | 500 sessions per file | The 2,000 most recent sessions, for the session log |

Keep the folder under 5 MB (about 3.3 MB today). `demoSource` loads `visits.json` once, on the first query, and computes every cross from it.

The generator ends with a self-check: totals recomputed from the encoded rows must equal the totals computed from the raw sessions. The record format is in Appendix B.

In live mode the session log reads the same synthetic files and carries a visible label: "Synthetic sessions, not your data".

## Skins

A skin is a `skin.yml` plus a `theme.css`, nothing else. Code never branches on a skin id: if a skin needs something new, add a generic option to a shared component.

| Skin id | Label | v1 screens |
| --- | --- | --- |
| `eulerian` | Eulerian | Report Center dashboard of widgets (built in M3, later removed) |
| `style-1` | Style #1 | Audience overview, location, browser & OS, mobile, channels, source/medium, campaigns, all pages, landing pages, ecommerce overview |
| `style-2` | Style #2 | Reports snapshot, traffic acquisition, campaigns, pages, landing page, monetization, demographic and tech details, free-form exploration |
| `style-3` | Style #3 | Freeform panels (overview, channels, pages, technology, geography, campaigns) |
| `style-4` | Style #4 | Explorer dashboard, query table, content, sources, geography, technology, sales |
| `style-5` | Style #5 | Widget dashboard, visitors overview, visits log, locations, devices, software, pages, entry pages, channels, websites, campaigns, ecommerce overview |
| `style-6` | Style #6 | Dashboard, session log, custom report, audience, ecommerce |
| `style-7` | Style #7 | Dashboards of trend charts: home, page views, revenue, users |
| `style-8` | Style #8 | Boards of trend charts: overview, page views, revenue, users |

Shared components: `SkinShell` (header, nav, title, footer disclaimer), `KpiTile`, `Sparkline`, `TimeSeriesChart`, `DataTable`, `FreeformTable`, `DateRangeCompare`, `SessionLog`, `DashboardGrid`.

### skin.yml format

```yaml
id: style-2
label: "Style #2"            # always "Style #N" (quoted: # starts a YAML comment)
labels:                      # neutral id → label in this skin
  sessions: Sessions
  users: Total users
  channel: Session default channel group
formats: { number: "1,234", percent: "12.34%", date: "MMM d, yyyy" }
nav:
  - { label: Reports snapshot, screen: overview }
  - { label: Traffic acquisition, screen: acquisition }
screens:
  overview:
    - { component: KpiTile, metrics: [users, sessions, bounce_rate] }
    - { component: TimeSeriesChart, metrics: [users], granularity: day }
```

### Visual fidelity

- Recreate layout, density, palette and typographic feel from public screenshots, written from scratch.
- Icons from one neutral open set (for example Lucide). Fonts openly licensed and bundled locally, picked to approximate each feel.
- There is no Eulerian skin: the project owner removed it (Oct 10 2026). Eulerian appears only as the data vault and API behind the heads.

## Showcase features

These features carry the message; the skins only set the stage for them.

| Feature | Behaviour |
| --- | --- |
| Go headless | A button in every skin's header. The skin animates away and the current screen's data remains as raw rows, with the neutral query and, in live mode, the dedimension request. A second click brings the skin back |
| All heads | All eight skins render the same overview screen side by side for the same period. Changing the date updates all eight. The showcase notice covers every style shown. In live mode the shared cache means one API call per distinct query, not eight |
| Anatomy | Each skin's size (lines and bytes of `skin.yml` and `theme.css`, computed at build time) next to what the data source holds: sessions, days, dimensions, metrics. The head is a few hundred lines; the value is in the vault |
| Export | A menu on every widget: CSV, Excel (.xlsx, written in the browser) and the Eulerian API request (`curl` commands) of what the widget shows now. No backend and no new call; the token is never written, the commands read `$EULERIAN_TOKEN`. See docs/skins.md |
| About | The headless analytics message, how the app works, the full disclaimer, a link to the repo. Copy approved by the project owner (Dec 30 2026), in `src/config/copy.js` (`ABOUT`) |

## Guardrails

These rules apply to every commit. When one blocks a task, stop and ask rather than work around it.

### Trademarks and licensing

- No vendor logos, wordmarks, icon sets, proprietary fonts or screenshots anywhere in the repo.
- Recreate each look from scratch. Never copy third-party CSS, HTML or JavaScript. Some analytics front ends are GPL-licensed: copying their code would pull GPL terms into this MIT repo.
- Skins are labelled "Style #N" (ids `style-N`). No product or vendor name appears anywhere in the repo, in labels, the app title, disclaimers, comments or docs (project owner, Dec 30 2026).
- The disclaimer appears on the login panel, in the app title, in the footer of every screen and in the README.
- Do not depend on the CPAN module API::Eulerian. Its license is listed inconsistently (GPL v2 in the README, perl_5 in the CPAN metadata), and the app does not need it.
- No legal review: dropped once no product is named (project owner, Dec 30 2026).

### Token and page security

- The token lives in the Pinia session store only. No localStorage, sessionStorage or IndexedDB for credentials or live data.
- The token travels only in a request header to the selected residency base URL. Never in a URL or query string, never in console output.
- Content-Security-Policy in a `<meta>` tag: `default-src 'self'`, `connect-src` limited to `'self'` and the two residency base URLs, `script-src 'self'`. Tighten `style-src` to the minimum the built app needs and document it.
- No third-party scripts, analytics tags or runtime font loading. Bundle fonts locally.
- No `v-html` on data coming from the API.
- Lockfile committed, Dependabot on, `npm audit` in CI.

## GitHub Pages and CI

The site deploys from `main` to `https://euleriantechnologies.github.io/eulerian-headless-showcase/` on every push (repo: https://github.com/EulerianTechnologies/eulerian-headless-showcase).

- Vite `base: '/eulerian-headless-showcase/'`.
- Router on `createWebHashHistory()`: Pages has no single-page-app fallback, so normal URLs would 404 on reload.
- CSP in a `<meta>` tag in `index.html`, since Pages cannot set HTTP headers.
- Generated demo data is committed. CI regenerates it and fails if the output differs, which also proves the generator is deterministic.

`.github/workflows/pages.yml`, on push to `main`:

1. Checkout, set up Node (current LTS), `npm ci`.
2. `perl tools/make-demo-data.pl` (Perl is preinstalled on Ubuntu runners), then `git diff --exit-code public/demo-data`.
3. Lint, `npm test` (Vitest), `npm audit --audit-level=high`.
4. `npm run build`.
5. `actions/configure-pages`, `actions/upload-pages-artifact`, `actions/deploy-pages`.

Pull requests run steps 1 to 4. Dependabot covers npm and GitHub Actions.

## Milestones

Build in this order, one pull request per milestone. M0 to M5 need nothing from Eulerian; M6 waits on the open items.

1. **M0, scaffold and deploy.** Vite, Vue 3, Pinia, router, vue-echarts, Pages workflow, empty `ROADMAP.md` with the deferred items.
   - Done when the GitHub Pages URL serves the app shell from `main`.
2. **M1, synthetic data.** Perl generator, fact tables, session pages, `demoSource`, the neutral query.
   - Done when tests show demo totals equal generator totals and two generator runs give identical files.
3. **M2, login panel.** Full flow against MSW mocks of the credential check, every check result, demo link, skin cards, disclaimer, title rule.
   - Done when each check result is reachable through the mock and Enter enables only under the stated rules.
4. **M3, skin engine and first skins.** `SkinShell`, skin loader, shared components, then Style #1, #2 and #5 (an Eulerian skin was built in M3 and later removed).
   - Done when the four skins show identical numbers for the same period, and a test skin works with no code change.
5. **M4, remaining skins.** Style #3, #4, #6, #7 and #8, plus `SessionLog` and `FreeformTable`.
   - Done when all eight skins pass the same-numbers test.
6. **M5, showcase features.** Go headless, all heads, anatomy, about.
   - Done when each feature works in demo mode on every skin.
7. **M6, live mode.** Real credential check, `translate.js`, `liveSource`, cache and load limits.
   - Done when a real grid shows its aggregates in all eight skins, with one API call per distinct query.
8. **M7, launch.** README with the disclaimer, tag `v1.0.0`. Code side done: README, SECURITY.md, CONTRIBUTING.md, disclaimer footer on every page, `npm run check-dist` in CI. What remains is in `docs/launch.md`.
   - Done when the tag is published.

## Open items

Ten inputs are still missing. Until each arrives, Claude Code builds behind config or mocks and lists the gap in the pull request.

| Item | Owner | Needed by |
| --- | --- | --- |
| ~~GitHub organisation that hosts the repo~~ Resolved: `EulerianTechnologies` | Project owner | M0 |
| Grid name format rules | Eulerian | M2 |
| ~~Final wording of the app title and disclaimers~~ Resolved: as written (project owner, Dec 30 2026: no legal review, wording kept as written) | Project owner | M2 |
| ~~About page copy~~ Resolved: approved as written (project owner, Dec 30 2026) | Project owner | M7 |
| API base URLs for Canada and Europe | Resolved: `https://{customer}.api.eulerian.{com\|ca}/ea/v2` | M6 |
| Credential check endpoint | Resolved: `getallowedwebsite.json` (Appendix A) | M6 |
| Sample requests and responses, auth header | Resolved: Bearer; flat report calls in `docs/eulerian-api.md` | M6 |
| Eulerian identifiers for every TBD row in the dictionary | Eulerian | M6 |
| ~~Legal review of skins, title and disclaimers~~ Dropped (project owner, Dec 30 2026) | Project owner | M7 |

## Working instructions for Claude Code

Save this document as `HANDOFF.md` at the repo root and add the `CLAUDE.md` below. Claude Code reads `CLAUDE.md` automatically and follows it to this spec.

- Read `HANDOFF.md` in full before starting. Work milestone by milestone, in order.
- Never change a locked decision or a guardrail without asking the project owner.
- Use MSW mocks for the credential check and dedimension until the real specs arrive. Mock responses follow Appendix A exactly.
- Write Vitest tests for: demo group-bys, the same-numbers check across skins, the login enable rules, and the token never reaching storage or URLs.
- When something is TBD, put it behind config and list it in the pull request description.
- Ask rather than guess on legal wording, vendor naming or brand use.

## Appendix A: credential check

The login panel uses an existing Eulerian endpoint, no new backend work:

**Request:** `GET https://{customer}.api.eulerian.{com|ca}/ea/v2/er/account/getallowedwebsite.json` with header `Authorization: Bearer <token>`. No body.

**Response:** `{ "error": false, "data": { "fields": [grid_id, grid_name, website_id, website_name, website_tzone], "rows": [[...]] } }`. An invalid token answers HTTP 200 with `{ "error": true, "error_code": "TOKEN_INVALID" }`. An unknown customer domain answers 404 without CORS headers, which the browser reports as a network error.

CORS (checked on the demo account): `Access-Control-Allow-Origin: *`, `Authorization` allowed, OPTIONS preflight answered. The CSP allows `https://*.api.eulerian.com` and `https://*.api.eulerian.ca`.

## Appendix B: session record schema

One record per visit. The generator writes these records, and any future Eulerian session feed should match the same shape.

```json
{
  "session_id": "s_000123", "visitor_id": "v_004561", "start": "2026-09-14T10:32:05Z",
  "device": "mobile", "browser": "Safari", "os": "iOS", "country": "FR", "city": "Lyon",
  "channel": "SEO", "source": "google", "campaign": null, "returning": true,
  "events": [
    { "t": 0,  "type": "page",   "name": "home", "url": "/" },
    { "t": 42, "type": "action", "name": "add_to_cart", "params": { "sku": "A12" } },
    { "t": 95, "type": "order",  "name": "purchase", "revenue": 89.90, "currency": "EUR" }
  ]
}
```

| Field | Type | Notes |
| --- | --- | --- |
| `session_id`, `visitor_id` | string | Stable, synthetic ids |
| `start` | string | ISO 8601, UTC |
| `device` | string | `desktop`, `mobile` or `tablet` |
| `browser`, `os` | string | Display names |
| `country` | string | ISO 3166-1 alpha-2 code |
| `city` | string | Display name |
| `channel`, `source` | string | Values match the dictionary |
| `campaign` | string or null | Null when untracked |
| `returning` | boolean | False on a visitor's first session |
| `events[].t` | integer | Seconds since session start |
| `events[].type` | string | `page`, `action`, `order` or `lead` |
| `events[].name` | string | Page name, event name or `purchase` |
| `events[].url` | string | Page events only |
| `events[].params` | object | Action events only (session log display) |
| `events[].revenue`, `events[].currency` | number, string | Order events only; EUR across the demo |
| `events[].amount` | number | Lead events only: estimated value of the quote, EUR |

Session log files are JSON arrays of 500 records, newest first.
