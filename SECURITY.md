# Security

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub: **Security → Report a vulnerability** on
https://github.com/EulerianTechnologies/eulerian-headless-showcase. Do not open a public issue.

Never include a real Eulerian API token in a report, an issue or a pull request.

## How the app handles credentials

- The API token is kept in the Pinia session store, in memory only. It is never written to localStorage,
  sessionStorage, IndexedDB, cookies, a URL or the console. A reload or "Log out" clears it.
- It is sent only as `Authorization: Bearer <token>` to `https://{customer}.api.eulerian.com` or
  `https://{customer}.api.eulerian.ca`, with `credentials: 'omit'` and no referrer.
- The Content-Security-Policy in `index.html` limits `connect-src` to those two domains and `script-src`
  to the site itself. No third-party scripts, analytics or fonts are loaded.
- API data is rendered as text, never as HTML.
- `npm run check-dist` checks the production build for the CSP, browser storage APIs, dev-only shortcuts
  and third-party hosts. CI runs it, `npm audit` and the test suite on every push and pull request.
