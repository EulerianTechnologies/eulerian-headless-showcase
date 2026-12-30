// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { createLiveSource, MAX_PER_MINUTE } from '../src/data/liveSource.js';
import { setSource } from '../src/data/source.js';
// The per-minute window is emptied before each test by tests/setup.js.

// HTTP behaviour of the live source with a fake fetch: load limits, cache, retries, token use.
const SEPT = { from: '2026-09-01', to: '2026-09-30' };
const ACCOUNT = { residency: 'eu', customer: 'dem', token: 'secret-token', site: 'demo-fr' };

function fakeApi({ rateLimitFirst = false } = {}) {
	const calls = [];
	let inFlight = 0;
	let maxInFlight = 0;
	let limited = rateLimitFirst;
	const json = (body, status = 200, headers = {}) => ({ ok: status < 400, status, headers: new Map(Object.entries(headers)), json: async () => body });
	const fetchImpl = vi.fn(async (url, init) => {
		calls.push({ url, init });
		inFlight++;
		maxInFlight = Math.max(maxInFlight, inFlight);
		await new Promise((r) => setTimeout(r, 5));
		inFlight--;
		if (url.endsWith('/db/dedimension/search.json?limit=500&dedimension-active=Y')) {
			return json({ error: false, data: { fields: [{ name: 'dedimension_name' }, { name: 'desource_id' }], rows: [['Page', '1']] } });
		}
		if (url.endsWith('/db/mdevicetype/getall.json')) {
			return json({ error: false, data: { fields: [{ name: 'mdevicetype_id' }, { name: 'mdevicetype_name' }], rows: [['2', 'Phone']] } });
		}
		if (url.endsWith('/db/view/get_all_name.json')) {
			const fields = ['view_id', 'view_name', 'view_dflt', 'view_type'].map((name) => ({ name }));
			return json({ error: false, data: { fields, rows: [['2', 'Last Clic', 'Y', 'singletouch'], ['1', 'Dernier levier payant', 'N', 'singletouch']] } });
		}
		if (limited) {
			limited = false;
			return json({ error: true }, 429, { 'Retry-After': '0' });
		}
		const [rep] = JSON.parse(init.body).reports;
		const columnHeader = [...rep.dimensions, ...rep.metrics].map((x) => ({ field: x.field }));
		// KPIs read the GLOBAL lever of rt#deincoming; rt#website answers one row per site.
		const first = rep.kind === 'rt#deincoming' ? 'GLOBAL' : 'demo-fr';
		return json({ error: false, data: { content: { columnHeader, data: [[first, ...rep.metrics.map(() => 7)]] } } });
	});
	return { fetchImpl, calls, max: () => maxInFlight };
}

describe('live source', () => {
	it('reports the dimensions the site does not declare', async () => {
		const src = createLiveSource(ACCOUNT, { fetchImpl: fakeApi().fetchImpl });
		const missing = await src.undeclared;
		expect(missing).toContain('city');
		expect(missing).not.toContain('page');
	});

	it('never sends more than 2 requests at once, and caches identical reports', async () => {
		const api = fakeApi();
		const src = createLiveSource(ACCOUNT, { fetchImpl: api.fetchImpl });
		const qs = ['sessions', 'pageviews', 'users', 'leads', 'sessions'].map((m) => src.query({ metrics: [m], period: SEPT }));
		const results = await Promise.all(qs);
		expect(results.map((r) => Object.values(r.totals)[0])).toEqual([7, 7, 7, 7, 7]);
		expect(api.max()).toBeLessThanOrEqual(2);
		const reports = api.calls.filter((c) => c.url.endsWith('flat_aggregate.json'));
		expect(reports).toHaveLength(4); // the second "sessions" query came from the cache
		expect(results[0].meta).toMatchObject({ source: 'live', kind: 'deincoming' });
	});

	it('starts at most 30 calls a minute; later ones wait, and the wait is reported', async () => {
		vi.useFakeTimers();
		try {
			const api = fakeApi();
			const states = [];
			const src = createLiveSource(ACCOUNT, { fetchImpl: api.fetchImpl, onLimit: (s) => states.push(s) });
			// 40 distinct one-report questions (one day each), all asked at once.
			const days = Array.from({ length: 40 }, (_, i) => `2026-08-${String(i % 31 + 1).padStart(2, '0')}`);
			const asked = days.map((d, i) => src.query({ metrics: i < 31 ? ['sessions'] : ['users'], period: { from: d, to: d } }));
			await vi.advanceTimersByTimeAsync(59_000);
			expect(api.calls.length).toBe(MAX_PER_MINUTE); // discovery calls count too
			expect(states.at(-1).waiting).toBeGreaterThan(0);
			expect(states.at(-1).resumeAt).toBeGreaterThan(Date.now());
			await vi.advanceTimersByTimeAsync(61_000);
			await Promise.all(asked);
			expect(api.calls.length).toBeGreaterThan(MAX_PER_MINUTE);
			expect(api.max()).toBeLessThanOrEqual(2);
			expect(states.at(-1)).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});

	it('stops for good once replaced (logout, site switch): nothing queued is sent', async () => {
		vi.useFakeTimers();
		try {
			const api = fakeApi();
			const src = createLiveSource(ACCOUNT, { fetchImpl: api.fetchImpl });
			setSource(src);
			const days = Array.from({ length: 40 }, (_, i) => `2026-08-${String((i % 31) + 1).padStart(2, '0')}`);
			const asked = days.map((d, i) => src.query({ metrics: i < 31 ? ['sessions'] : ['users'], period: { from: d, to: d } }).catch((e) => e));
			await vi.advanceTimersByTimeAsync(2_000);
			const before = api.calls.length;
			expect(before).toBeGreaterThan(0);
			setSource(null); // logout
			await vi.advanceTimersByTimeAsync(180_000);
			const outcomes = await Promise.all(asked);
			expect(api.calls.length).toBeLessThanOrEqual(before + 2); // at most the calls already on the wire
			expect(outcomes.filter((o) => o instanceof Error).length).toBeGreaterThan(0);
			await expect(src.query({ metrics: ['sessions'], period: SEPT })).rejects.toThrow(/closed/);
		} finally {
			setSource(null);
			vi.useRealTimers();
		}
	});

	it('shares the per-minute window across sources (a site switch does not reset it)', async () => {
		vi.useFakeTimers();
		try {
			const api = fakeApi();
			const a = createLiveSource(ACCOUNT, { fetchImpl: api.fetchImpl });
			const firstBatch = Array.from({ length: 27 }, (_, i) => a.query({ metrics: ['sessions'], period: { from: `2026-07-${String(i + 1).padStart(2, '0')}`, to: `2026-07-${String(i + 1).padStart(2, '0')}` } }));
			await vi.advanceTimersByTimeAsync(5_000);
			await Promise.all(firstBatch);
			const b = createLiveSource({ ...ACCOUNT, site: 'other' }, { fetchImpl: api.fetchImpl });
			b.query({ metrics: ['sessions'], period: SEPT }).catch(() => {});
			await vi.advanceTimersByTimeAsync(5_000);
			expect(api.calls.length).toBe(MAX_PER_MINUTE);
			a.dispose();
			b.dispose();
		} finally {
			vi.useRealTimers();
		}
	});

	it('retries after a 429, honouring Retry-After', async () => {
		const api = fakeApi({ rateLimitFirst: true });
		const src = createLiveSource(ACCOUNT, { fetchImpl: api.fetchImpl });
		const r = await src.query({ metrics: ['sessions'], period: SEPT });
		expect(r.totals.sessions).toBe(7);
		expect(api.calls.filter((c) => c.url.endsWith('flat_aggregate.json'))).toHaveLength(2);
	});

	it('calls only the customer host for the site, with the token only in the header', async () => {
		const api = fakeApi();
		const src = createLiveSource(ACCOUNT, { fetchImpl: api.fetchImpl });
		await src.query({ metrics: ['sessions'], period: SEPT });
		for (const c of api.calls) {
			expect(c.url.startsWith('https://dem.api.eulerian.com/ea/v2/ea/demo-fr/')).toBe(true);
			expect(c.url).not.toContain('secret-token');
			expect(c.init.body ?? '').not.toContain('secret-token');
			expect(c.init.headers.Authorization).toBe('Bearer secret-token');
			expect(c.init.credentials).toBe('omit');
		}
	});

	it('refuses undeclared dimensions once discovery has answered', async () => {
		const src = createLiveSource(ACCOUNT, { fetchImpl: fakeApi().fetchImpl });
		await src.ready;
		expect(src.supports({ metrics: ['sessions'], dimensions: ['page'], period: SEPT })).toBe(true);
		expect(src.supports({ metrics: ['sessions'], dimensions: ['country'], period: SEPT })).toBe(false);
		await expect(src.query({ metrics: ['sessions'], dimensions: ['country'], period: SEPT })).rejects.toThrow(/not a declared/);
	});

	it('lists the attribution rules (db/view), by id, and none when they cannot be read', async () => {
		const src = createLiveSource(ACCOUNT, { fetchImpl: fakeApi().fetchImpl });
		expect(await src.attributionRules).toEqual([
			{ id: 1, name: 'Dernier levier payant', isDefault: false, type: 'singletouch' },
			{ id: 2, name: 'Last Clic', isDefault: true, type: 'singletouch' },
		]);
		const denied = vi.fn(async () => ({ ok: true, status: 200, headers: new Map(), json: async () => ({ error: true, error_code: 'ACTION_NOTAUTH' }) }));
		const refused = createLiveSource(ACCOUNT, { fetchImpl: denied });
		await expect(refused.ready).rejects.toThrow(); // discovery fails too: expected, not part of this check
		expect(await refused.attributionRules).toEqual([]);
	});

	it('an attribution rule reaches the channel report only', async () => {
		const api = fakeApi();
		const src = createLiveSource(ACCOUNT, { fetchImpl: api.fetchImpl });
		const res = await src.query({ metrics: ['sessions'], dimensions: ['channel'], period: SEPT, attribution: 6 });
		expect(res.meta.request[0].reports[0].segmentFilterClauses).toEqual([{ field: 'attributionrule', operator: 'IN', value: [6] }]);
	});
});
