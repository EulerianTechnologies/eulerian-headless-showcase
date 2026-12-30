# Launch checklist (M7)

M7 is done when the `v1.0.0` tag is published (HANDOFF, Milestones). Everything the code can do is in place. This list covers what still needs people or repository settings.

## Blockers before the tag

Status on Dec 30 2026. Checked locally: lint, 245 tests, build and `check-dist` pass; the demo data
is deterministic.

| Item | Owner | Where |
| --- | --- | --- |
| Remove the dev login pre-fill | Claude Code, on request | see below |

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

## Code review follow-ups (Dec 30 2026, not fixed yet)

None of these shows in demo mode with the shipped skins.

- Live: one failed discovery call (`dedimension/search`, `mdevicetype/getall`) at login fails every widget until logout; retry it and fall back to an empty context (`src/data/liveSource.js`).
- Live: requests are not aborted when leaving a screen or logging out; queued reports still go out after logout (`useWidgetData`, `liveSource`, `auth/logout.js`).
- Demo, third-party skins only: dimensions the demo data does not hold (language, region...) crash with a raw TypeError instead of "Not available" (`demoSource.js`).
- Low: no `MAILING` channel label in live mode; a whitespace-only token is accepted.

### Removing the dev login pre-fill

It is kept on purpose while the reports are being built (owner request, Oct 10 2026). It only runs under `npm run dev`, and `npm run check-dist` fails if any trace of it, or the local token, reaches the build. To remove it:

1. Delete the `TEMPORARY` block (the two `VITE_DEV_*` lines) in `src/views/LoginView.vue`.
2. Delete the `VITE_DEV_CUSTOMER` and `VITE_DEV_TOKEN` lines from `.env.example`.
3. Delete them from your own `.env.development.local`.

## Repository settings (once, on GitHub)

- **Pages:** Settings → Pages → Source: GitHub Actions.
- **Security:** enable private vulnerability reporting (SECURITY.md points to it), Dependabot alerts and security updates.
- **Branch protection on `main`:** require pull requests and the `build` job of the Pages workflow.
- **About box:** website set to the Pages URL, description from `package.json`.

## Release

1. The first commit and push to `main` deploy the site. Check the live URL in demo and live mode, and check the browser console for CSP errors.
2. When ready: `git tag -a v1.0.0 -m "v1.0.0"`, `git push origin v1.0.0`, then a GitHub release with the disclaimer in its notes.
