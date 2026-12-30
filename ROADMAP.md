# Roadmap

v1 scope is defined in [HANDOFF.md](HANDOFF.md). The items below are deferred to a later version.

## Deferred

- **Funnels.**
- **Retention and cohorts.**
- **Query builder, next steps:** formulas between measures, saved questions, and conditions on hit-level dimensions (pages). The segment builder, segment comparison and the query builder itself are in v1.
- **Live session data from Eulerian**, replacing the synthetic session log. The Eulerian Data Warehouse holds the log-level data; spec in [docs/session-log-handoff.md](docs/session-log-handoff.md).

## Live data (from M6)

- Marketing dimensions in live mode: channel goes through `rt#deincoming`, with an attribution rule picker in the header (docs/eulerian-api.md). Source reads `publisher_name` with one `rt#deincoming` call per lever that holds publishers, so it counts like channel (docs/eulerian-api.md). Campaign is not offered.
- Weekly charts of a declared dimension: the API refuses `weekStart` unless the period starts on a Monday, so live mode shows "needs a period starting on a Monday" until the server clips the first week (docs/api-server-handoff.md, item 2). Other weekly and monthly splits are fixed.
- Dimensions the site does not declare (page group, country, city, OS) show "Not available for this site". On demo-fr: page group and country.
- Skin filters written for the demo store (page group `cart`, product pages) have no meaning on a real site.
