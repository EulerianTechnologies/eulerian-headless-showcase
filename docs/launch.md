# Launch checklist (M7)

M7 is done when the `v1.0.0` tag is published (HANDOFF, Milestones). Everything the code can do is in place. This list covers what still needs people or repository settings.

## Blockers before the tag

Status on Dec 30 2026. Checked locally: lint, 245 tests, build and `check-dist` pass; the demo data
is deterministic.

None. The dev login pre-fill was removed on Dec 30 2026 (`check-dist` still fails if a
`VITE_DEV_*` reference or a local token reaches the build).

## Live data gaps (do not block the deploy)

Demo mode is complete. In live mode on `demo-fr`, these show empty until Eulerian answers
(`docs/api-server-handoff.md`):

- Item 8: the `_s` dimensions (region, language, city, browser, device model, screen size) return
  no rows, three weeks after their declaration. City has data on desource 54 (`geoloccity`), which
  the app does not read because it prefers the `_s` desource 29 when both are declared.
- Payment method and lead type return no rows.
- Product: desource 9 now answers (item 9 fixed), but the app reads desource 10 (`productlist`),
  which is empty.
- Item 2 (weekly split of declared dimensions needs a Monday start) and item 10 (several reports per
  request) are still refused by the server on the Dec 30 recheck.

## Dependencies

- vue-router stays on 5.4.x: 5.7.x writes scroll positions to `sessionStorage` on every
  navigation, which `check-dist` refuses (the app stores nothing in the browser). Dependabot
  ignores 5.7.x (PR #9, Dec 30 2026); recheck later versions.

## Code review follow-ups (Dec 30 2026, not fixed yet)

None of these shows in demo mode with the shipped skins.

- Live: one failed discovery call (`dedimension/search`, `mdevicetype/getall`) at login fails every widget until logout; retry it and fall back to an empty context (`src/data/liveSource.js`).
- Live: requests are not aborted when leaving a screen or logging out; queued reports still go out after logout (`useWidgetData`, `liveSource`, `auth/logout.js`).
- Demo, third-party skins only: dimensions the demo data does not hold (language, region...) crash with a raw TypeError instead of "Not available" (`demoSource.js`).
- Low: no `MAILING` channel label in live mode; a whitespace-only token is accepted.

## Repository settings (once, on GitHub)

- **Pages:** done Dec 30 2026 (repository public, source GitHub Actions).
- **Security:** enable private vulnerability reporting (SECURITY.md points to it), Dependabot alerts and security updates.
- **Branch protection on `main`:** require pull requests and the `build` job of the Pages workflow.
- **About box:** website set to the Pages URL, description from `package.json`.

## Release

1. Every push to `main` deploys the site (live since Dec 30 2026). Check the live URL in demo and live mode, and check the browser console for CSP errors.
2. When ready: `git tag -a v1.0.0 -m "v1.0.0"`, `git push origin v1.0.0`, then a GitHub release with the disclaimer in its notes.
