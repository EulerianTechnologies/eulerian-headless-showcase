import { normalizeQuery } from './query.js';
import { planQuery, siteContext, undeclaredDimensions } from './translate.js';
import { checkScope } from './scope.js';
import { apiBase } from '../config/residency.js';
import { authHeaders } from '../config/api.js';
import { parseRetryAfter } from '../auth/checkCredentials.js';

// Live source: answers neutral queries from the Eulerian API for one site. translate.js builds
// the flat reports; this file sends them. Load limits (HANDOFF): at most 2 requests in parallel,
// at most 30 started per minute (later ones wait their turn), back off on 429 using Retry-After,
// no auto-refresh. One in-memory cache entry per report body,
// so identical queries from several skins share one request; a new login builds a new source.

const MAX_PARALLEL = 2;
export const MAX_PER_MINUTE = 30; // calls started in any 60-second window, retries included
const WINDOW_MS = 60_000;
const MAX_RETRIES = 2;
const TIMEOUT_MS = 60_000;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The per-minute window is shared by every live source of the tab: a site switch builds a new
// source, and must not start a fresh minute.
const starts = [];
/** Tests only: forget the calls of earlier tests. */
export function resetRateWindow() {
	starts.length = 0;
}

/**
 * @param {{ residency: string, customer: string, token: string, site: string }} account
 * @param {{ fetchImpl?: typeof fetch, onLimit?: (state: { waiting: number, resumeAt: number } | null) => void }} [options]
 *   tests pass a fake fetch; onLimit hears when calls wait for the per-minute limit (null: none)
 */
export function createLiveSource({ residency, customer, token: givenToken, site }, { fetchImpl = (...a) => fetch(...a), onLimit = () => {} } = {}) {
	const base = `${apiBase(residency, customer)}/ea/${encodeURIComponent(site)}`;
	// Dropped by dispose() (logout, site switch): nothing queued may send it after that.
	let token = givenToken;
	let closed = false;
	const inflight = new Set(); // AbortControllers of calls on the wire
	const closedError = () => Object.assign(new Error('Live source closed'), { name: 'AbortError' });

	// --- HTTP: a small queue, so a screen of widgets never sends more than 2 requests at once.
	let running = 0;
	const queue = [];
	const pump = () => {
		while (running < MAX_PARALLEL && queue.length) {
			const job = queue.shift();
			running++;
			job().finally(() => {
				running--;
				pump();
			});
		}
	};
	const schedule = (fn) =>
		new Promise((resolve, reject) => {
			if (closed) return reject(closedError());
			const job = () => fn().then(resolve, reject);
			job.reject = reject;
			queue.push(job);
			pump();
			report();
		});

	// --- Rate limit: a sliding window of the last minute's call starts. A call over the limit
	// waits until the oldest start leaves the window. Shared by the tab's sources (see `starts`).
	let blocked = 0; // calls waiting for the window (at most MAX_PARALLEL)
	const report = () => !closed && onLimit(blocked ? { waiting: blocked + queue.length, resumeAt: starts[0] + WINDOW_MS } : null);
	async function slot() {
		for (;;) {
			if (closed) throw closedError();
			const now = Date.now();
			while (starts.length && starts[0] <= now - WINDOW_MS) starts.shift();
			if (starts.length < MAX_PER_MINUTE) {
				starts.push(now);
				return;
			}
			blocked++;
			report();
			try {
				await wait(starts[0] + WINDOW_MS - now);
			} finally {
				blocked--;
				report();
			}
		}
	}

	async function call(path, init = {}) {
		for (let attempt = 0; ; attempt++) {
			await slot(); // before the timeout starts: waiting for the limit is not a slow answer
			const controller = new AbortController();
			const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
			inflight.add(controller);
			let res;
			try {
				res = await fetchImpl(base + path, {
					...init,
					headers: { ...authHeaders(token), ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
					credentials: 'omit',
					cache: 'no-store',
					referrerPolicy: 'no-referrer',
					signal: controller.signal,
				});
			} catch {
				throw closed ? closedError() : new Error('Could not reach the Eulerian API');
			} finally {
				clearTimeout(timer);
				inflight.delete(controller);
			}
			if (res.status === 429 && attempt < MAX_RETRIES) {
				await wait(parseRetryAfter(res.headers.get('Retry-After')) * 1000);
				if (closed) throw closedError();
				continue;
			}
			if (!res.ok) throw new Error(`Eulerian API error (HTTP ${res.status})`);
			const body = await res.json();
			// Error messages come from the API; they never contain the token.
			if (body.error) throw new Error(body.error_msg ? `Eulerian API: ${body.error_msg}` : 'Eulerian API error');
			return body;
		}
	}

	// --- Discovery: the site's declared dimensions and device types, once per source.
	// db answers are { fields: [{ name }], rows: [[...]] }: rows as objects keyed by field name.
	const rows = (b) => {
		const col = Object.fromEntries(b.data.fields.map((f, i) => [f.name, i]));
		return b.data.rows.map((r) => Object.fromEntries(Object.keys(col).map((k) => [k, r[col[k]]])));
	};
	let ctx = null;
	const ready = Promise.all([
		schedule(() => call('/db/dedimension/search.json?limit=500&dedimension-active=Y')),
		schedule(() => call('/db/mdevicetype/getall.json')),
	]).then(([dd, dt]) => {
		const dedimensions = rows(dd).map((r) => ({ name: r.dedimension_name, desource: Number(r.desource_id) }));
		const devices = rows(dt).map((r) => ({ id: Number(r.mdevicetype_id), name: r.mdevicetype_name }));
		ctx = siteContext(dedimensions, devices);
		return ctx;
	});

	// Attribution rules (Eulerian "views", real-time attribution models) for the header picker.
	// Optional: a token without access to them, or any failure, just means no picker.
	const attributionRules = schedule(() => call('/db/view/get_all_name.json'))
		.then((b) =>
			rows(b)
				.map((r) => ({ id: Number(r.view_id), name: r.view_name, isDefault: r.view_dflt === 'Y', type: r.view_type }))
				.sort((a, b) => a.id - b.id),
		)
		.catch(() => []);

	// Dimensions the site does not declare, for the header warning. A failed discovery is reported
	// by the widgets themselves, so it gives no warning here.
	const undeclared = ready.then(undeclaredDimensions).catch(() => []);

	// --- Reports, cached by body.
	const cache = new Map();
	const runReport = (body) => {
		const key = JSON.stringify(body);
		if (!cache.has(key)) {
			const p = schedule(() => call('/report/batch/flat_aggregate.json', { method: 'POST', body: key })).then((b) => b.data.content);
			p.catch(() => cache.delete(key)); // a failed report can be retried
			cache.set(key, p);
		}
		return cache.get(key);
	};

	/**
	 * Stops the source for good (logout, another site): calls on the wire are aborted, queued and
	 * waiting ones fail without being sent, and the token is dropped.
	 */
	function dispose() {
		if (closed) return;
		closed = true;
		token = null;
		for (const c of inflight) c.abort();
		inflight.clear();
		for (const job of queue.splice(0)) job.reject(closedError());
		onLimit(null); // waiting calls wake up, see `closed` and fail; nothing more is reported
	}

	return {
		dispose,
		id: 'live',
		site,
		ready,
		/** Promise of [{ id, name, isDefault, type }], [] when the site has none or they cannot be read. */
		attributionRules,
		/** Promise of the neutral dimension ids the site does not declare ([] if discovery failed). */
		undeclared,

		async query(neutralQuery) {
			const q = normalizeQuery(neutralQuery);
			const plan = planQuery(q, await ready);
			const answers = await Promise.all(plan.bodies.map(runReport));
			const { main, compare } = plan.assemble(answers);
			const result = {
				columns: [
					...(q.granularity !== 'none' ? [{ id: 'date', kind: 'dimension' }] : []),
					...q.dimensions.map((id) => ({ id, kind: 'dimension' })),
					...q.metrics.map((id) => ({ id, kind: 'metric' })),
				],
				rows: main.rows,
				totals: main.totals,
				meta: { source: 'live', query: q, request: plan.bodies, roles: plan.roles, scope: plan.mode, kind: plan.kind },
			};
			if (compare) result.compare = compare;
			return result;
		},

		/** Synchronous check for the free-form rail; optimistic until discovery has answered. */
		supports(neutralQuery) {
			try {
				const q = normalizeQuery(neutralQuery);
				if (ctx) planQuery(q, ctx);
				else checkScope(q);
				return true;
			} catch {
				return false;
			}
		},
	};
}
