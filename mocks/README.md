# Mocks (dev and tests only)

MSW mocks of the Eulerian credential check (`GET /er/account/getallowedwebsite.json`, HANDOFF.md
Appendix A). They run in `npm run dev` (service worker served from `mocks/public/`) and in Vitest
(`msw/node`), and are never bundled in the production build.

To call the real API in dev instead, copy `.env.example` to `.env.development.local` and set
`VITE_MOCKS=off` (and, temporarily, the demo account to pre-fill the login panel).

Customer domains: Europe `demo-eu`, Canada `demo-ca`. Any other customer, or a customer in the
wrong residency, fails like the real API does (network error). The scenario is picked by the token:

| Token | Response |
| --- | --- |
| `mock-valid` | Two sites: `atelier-boreal-fr`, `atelier-boreal-ca` |
| `mock-onesite` | One site, picked automatically |
| `mock-nosites` | No site |
| `mock-ratelimit` | 429, `Retry-After: 30` |
| `mock-500` | 500 |
| `mock-network` | network / CORS failure |
| `mock-timeout` | never answers; the client gives up after 10 s |
| anything else | HTTP 200 with `error_code: TOKEN_INVALID` |

Data calls (`flat_aggregate.json`) are not mocked yet: they land with the live source (M6).
