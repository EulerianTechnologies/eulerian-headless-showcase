// MSW mocks of the Eulerian credential check (GET /er/account/getallowedwebsite.json). Dev and
// tests only: never bundled in the production build. Pick the scenario with the token value.
// The real API is used instead when VITE_MOCKS=off (see .env.example).
import { http, HttpResponse, delay } from 'msw';
import { RESIDENCIES } from '../src/config/residency.js';
import { SITES_PATH } from '../src/config/api.js';

/** Customer domains the mock knows, per residency; any other customer is unreachable (as in real life). */
export const MOCK_CUSTOMERS = { eu: ['demo-eu'], ca: ['demo-ca'] };

export const MOCK_TOKENS = {
	'mock-valid': 'Valid token, two sites',
	'mock-onesite': 'Valid token, one site (picked automatically)',
	'mock-nosites': 'Valid token without any site',
	'mock-ratelimit': 'Too many checks → 429, Retry-After: 30',
	'mock-500': 'Server error → 500',
	'mock-network': 'Network or CORS failure',
	'mock-timeout': 'Never answers → client timeout after 10 s',
	'anything-else': 'Unknown token → TOKEN_INVALID',
};

const FIELDS = ['grid_id', 'grid_name', 'website_id', 'website_name', 'website_tzone'].map((name) => ({ name }));
const SITES = [
	['1', 'boreal', '28', 'atelier-boreal-fr', 'Europe/Paris'],
	['1', 'boreal', '37', 'atelier-boreal-ca', 'America/Toronto'],
];
const ok = (rows) => HttpResponse.json({ error: false, data: { fields: FIELDS, rows }, meta: { total: rows.length } });

const checkHandlers = Object.values(RESIDENCIES).map((r) =>
	http.get(`https://*.api.eulerian.${r.tld}/ea/v2${SITES_PATH}`, async ({ request }) => {
		const customer = new URL(request.url).hostname.split('.')[0];
		// Unknown customer: the real API answers 404 without CORS headers, a network error for the browser.
		if (!MOCK_CUSTOMERS[r.id].includes(customer)) return HttpResponse.error();

		const auth = request.headers.get('Authorization') ?? '';
		const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
		if (token === 'mock-network') return HttpResponse.error();
		if (token === 'mock-timeout') await delay('infinite');
		if (token === 'mock-500') return HttpResponse.json({ error: true }, { status: 500 });
		if (token === 'mock-ratelimit') return HttpResponse.json({ error: true }, { status: 429, headers: { 'Retry-After': '30' } });
		if (token === 'mock-valid') return ok(SITES);
		if (token === 'mock-onesite') return ok(SITES.slice(0, 1));
		if (token === 'mock-nosites') return ok([]);
		// Eulerian answers an invalid token with HTTP 200 and an error body.
		return HttpResponse.json({ error: true, error_code: 'TOKEN_INVALID', error_msg: 'token is invalid' });
	}),
);

// Data endpoints of a mock site: discovery answers like the demo account, and every flat report
// answers with its columns and no rows, so live mode renders (empty) without a real account.
const table = (fields, rows) => HttpResponse.json({ error: false, data: { fields: fields.map((name) => ({ name })), rows } });
const dataHandlers = Object.values(RESIDENCIES).flatMap((r) => {
	const site = `https://*.api.eulerian.${r.tld}/ea/v2/ea/:site`;
	return [
		http.get(`${site}/db/dedimension/search.json`, () =>
			table(['dedimension_id', 'dedimension_name', 'desource_id', 'dedimension_active'], [['3', 'Page', '1', 'Y'], ['5', 'Navigateur', '32', 'Y']]),
		),
		http.get(`${site}/db/mdevicetype/getall.json`, () =>
			table(['mdevicetype_id', 'mdevicetype_name'], [['1', 'Desktop'], ['2', 'Phone'], ['3', 'Tablet']]),
		),
		http.get(`${site}/db/view/get_all_name.json`, () =>
			table(['view_id', 'view_name', 'view_dflt', 'view_type'], [['1', 'Last click', 'N', 'singletouch'], ['2', 'Last paid channel', 'Y', 'singletouch'], ['3', 'First channel', 'N', 'singletouch'], ['7', 'Data-driven', 'N', 'datadriven']]),
		),
		http.post(`${site}/report/batch/flat_aggregate.json`, async ({ request }) => {
			const [rep] = (await request.json()).reports;
			const columnHeader = [
				...rep.dimensions.map((d) => ({ type: 'dimension', field: d.field, name: d.name })),
				...rep.metrics.map((m) => ({ type: 'metric', field: m.field, name: m.name })),
			];
			return HttpResponse.json({ error: false, data: { content: { kind: rep.kind, columnHeader, data: [], rowCount: 0, totalRowCount: 0 } } });
		}),
	];
});

export const handlers = [...checkHandlers, ...dataHandlers];
