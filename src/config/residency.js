// Data residency → Eulerian datacenter. The API host is per customer:
//   https://{customer}.api.eulerian.{com|ca}/ea/v2   (Europe: .com, Canada: .ca)
// Also used to build the CSP connect-src at build time (see csp.js), so the CSP always matches
// what the app may call.
export const RESIDENCIES = Object.freeze({
	ca: Object.freeze({ id: 'ca', label: 'Canada', tld: 'ca' }),
	eu: Object.freeze({ id: 'eu', label: 'Europe', tld: 'com' }),
});

/** Host of a customer's API in a residency, e.g. dem.api.eulerian.com. */
export function apiHost(residencyId, customer) {
	const r = RESIDENCIES[residencyId];
	if (!r) throw new Error(`Unknown residency: ${residencyId}`);
	return `${customer}.api.eulerian.${r.tld}`;
}

export function apiBase(residencyId, customer) {
	return `https://${apiHost(residencyId, customer)}/ea/v2`;
}

/** CSP sources: every customer host of every residency. */
export const API_ORIGIN_PATTERNS = Object.values(RESIDENCIES).map((r) => `https://*.api.eulerian.${r.tld}`);
