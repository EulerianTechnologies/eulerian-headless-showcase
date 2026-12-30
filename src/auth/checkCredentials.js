import { apiBase } from '../config/residency.js';
import { authHeaders, SITES_PATH, CHECK_TIMEOUT_MS } from '../config/api.js';
import { normalizeCustomer } from '../config/customer.js';

/** Retry-After is either delta-seconds or an HTTP date. Falls back to 60 s if absent or garbled. */
export function parseRetryAfter(header, now = Date.now()) {
	if (!header) return 60;
	if (/^\d+$/.test(header.trim())) return Number(header.trim());
	const at = Date.parse(header);
	return Number.isNaN(at) ? 60 : Math.max(0, Math.ceil((at - now) / 1000));
}

/**
 * Lists the sites the token may read (GET /er/account/getallowedwebsite.json). Never throws:
 *   { ok: true, customer, residency, sites: [{ name, id, timezone, grid }] }
 *   { ok: false, reason: 'invalid_token' | 'no_sites' | 'rate_limited' | 'unreachable' | 'aborted', retryAfter? }
 * Eulerian answers an invalid token with HTTP 200 and error_code TOKEN_INVALID. An unknown
 * customer domain answers 404 without CORS headers, which the browser reports as a network
 * error: it shows as unreachable. The token goes only into the request header.
 */
export async function checkCredentials({ residency, customer, token }, { timeoutMs = CHECK_TIMEOUT_MS, signal } = {}) {
	const c = normalizeCustomer(customer);
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	const onAbort = () => controller.abort();
	signal?.addEventListener('abort', onAbort);

	try {
		const res = await fetch(apiBase(residency, c) + SITES_PATH, {
			method: 'GET',
			headers: authHeaders(token),
			credentials: 'omit',
			cache: 'no-store',
			referrerPolicy: 'no-referrer',
			signal: controller.signal,
		});
		if (res.status === 429) return { ok: false, reason: 'rate_limited', retryAfter: parseRetryAfter(res.headers.get('Retry-After')) };
		if (res.status === 401 || res.status === 403) return { ok: false, reason: 'invalid_token' };
		if (res.status !== 200) return { ok: false, reason: 'unreachable' };
		const body = await res.json().catch(() => null);
		if (body?.error) return { ok: false, reason: body.error_code === 'TOKEN_INVALID' ? 'invalid_token' : 'unreachable' };
		const { fields, rows } = body?.data ?? {};
		if (!Array.isArray(fields) || !Array.isArray(rows)) return { ok: false, reason: 'unreachable' };
		const col = Object.fromEntries(fields.map((f, i) => [f.name, i]));
		const sites = rows.map((r) => ({ name: r[col.website_name], id: r[col.website_id], timezone: r[col.website_tzone], grid: r[col.grid_name] }));
		if (!sites.length) return { ok: false, reason: 'no_sites' };
		return { ok: true, customer: c, residency, sites };
	} catch {
		// Network failure, CORS rejection, unknown customer, timeout or caller abort.
		return { ok: false, reason: signal?.aborted ? 'aborted' : 'unreachable' };
	} finally {
		clearTimeout(timer);
		signal?.removeEventListener('abort', onAbort);
	}
}
