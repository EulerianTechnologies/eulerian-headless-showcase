// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import { demo, fsLoad } from './helpers.js';
import { bucketOf } from '../src/data/demoSource.js';
import { QueryError } from '../src/data/query.js';

const FULL = { from: '2026-07-03', to: '2026-09-30' };
const SEPT = { from: '2026-09-01', to: '2026-09-30' };

let source;
let meta;
beforeAll(async () => {
	source = demo();
	meta = await source.meta();
});

const rowsBy = (result, dim, metric) => Object.fromEntries(result.rows.map((r) => [r[dim], r[metric]]));

describe('demo totals equal generator totals', () => {
	it('visit-mode metrics over the full period', async () => {
		const t = meta.totals;
		const r = await source.query({
			metrics: ['sessions', 'pageviews', 'users', 'daily_users', 'conversions', 'revenue', 'leads', 'lead_revenue', 'pages_per_session', 'conversion_rate', 'avg_order_value'],
			period: FULL,
		});
		expect(r.meta.scope).toBe('visit');
		expect(r.totals).toEqual({
			sessions: t.sessions,
			pageviews: t.pageviews,
			users: t.users,
			daily_users: t.daily_users,
			conversions: t.conversions,
			revenue: t.revenue_cents / 100,
			leads: t.leads,
			lead_revenue: t.lead_revenue_cents / 100,
			pages_per_session: t.pageviews / t.sessions,
			conversion_rate: t.conversions / t.sessions,
			avg_order_value: t.revenue_cents / 100 / t.conversions,
		});
		expect(meta.dataset.sessions).toBe(t.sessions);
	});

	it('page report: site-wide and by page', async () => {
		const t = meta.totals;
		const site = await source.query({ metrics: ['pageviews', 'sessions', 'bounce_rate', 'avg_time_on_page', 'entrances', 'exits'], period: FULL });
		expect(site.meta.scope).toBe('page');
		expect(site.totals).toEqual({ pageviews: t.pageviews, sessions: t.sessions, bounce_rate: t.bounces / t.sessions, avg_time_on_page: t.time_on_page / t.pageviews, entrances: t.sessions, exits: t.sessions });
		const byPage = await source.query({ metrics: ['pageviews', 'entrances', 'exits'], dimensions: ['page'], period: FULL });
		expect(byPage.totals).toEqual({ pageviews: t.pageviews, entrances: t.sessions, exits: t.sessions });
		expect(byPage.rows.length).toBeLessThanOrEqual(50);
	});

	it('hit mode: sales sit on the page where they happened', async () => {
		const r = await source.query({ metrics: ['sessions', 'conversions'], dimensions: ['page'], period: FULL });
		expect(r.meta.scope).toBe('hit');
		expect(r.totals).toEqual({ sessions: meta.totals.sessions, conversions: meta.totals.conversions });
		expect(r.rows.filter((x) => x.conversions > 0).map((x) => x.page)).toEqual(['checkout::confirmation']);
	});

	it('sessions and revenue by channel', async () => {
		const r = await source.query({ metrics: ['sessions', 'revenue'], dimensions: ['channel'], period: FULL });
		const expected = Object.fromEntries(Object.entries(meta.checks.sessions_by_channel).map(([c, v]) => [c, v.sessions]));
		expect(rowsBy(r, 'channel', 'sessions')).toEqual(expected);
		for (const [c, v] of Object.entries(meta.checks.sessions_by_channel)) {
			expect(rowsBy(r, 'channel', 'revenue')[c]).toBe(v.revenue_cents / 100);
		}
	});

	it('sessions by day', async () => {
		const r = await source.query({ metrics: ['sessions'], granularity: 'day', period: FULL });
		expect(r.rows).toHaveLength(90);
		expect(rowsBy(r, 'date', 'sessions')).toEqual(meta.checks.sessions_by_date);
	});

	it('page views by device (visit mode) and by page group (hit mode)', async () => {
		const byDevice = await source.query({ metrics: ['pageviews'], dimensions: ['device'], period: FULL });
		expect(rowsBy(byDevice, 'device', 'pageviews')).toEqual(meta.checks.pageviews_by_device);
		const byGroup = await source.query({ metrics: ['pageviews'], dimensions: ['page_group'], period: FULL });
		expect(rowsBy(byGroup, 'page_group', 'pageviews')).toEqual(meta.checks.pageviews_by_page_group);
	});

	it('scopehit: sessions with a page count each visit once', async () => {
		for (const [page, n] of Object.entries(meta.checks.sessions_with_page)) {
			const r = await source.query({ metrics: ['sessions'], filters: [{ dim: 'page', op: 'eq', value: page }], period: FULL });
			expect(r.totals.sessions, page).toBe(n);
		}
	});

	it('unique visitors are bound to the calendar month', async () => {
		const sept = await source.query({ metrics: ['users'], dimensions: ['device'], period: SEPT });
		expect(sept.totals.users).toBe(meta.checks.september.users);
		expect(rowsBy(sept, 'device', 'users')).toEqual(meta.checks.september.users_by_device);
		// Over several months the figure is the sum of each month's distinct visitors.
		const full = await source.query({ metrics: ['users'], period: FULL });
		expect(full.totals.users).toBe(Object.values(meta.checks.users_by_month).reduce((a, b) => a + b, 0));
		expect(full.totals.users).toBeGreaterThan(meta.dataset.visitors);
	});
});

describe('scopes', () => {
	it('entry mode: landing pages carry visit-scope sessions', async () => {
		const r = await source.query({ metrics: ['sessions', 'users'], dimensions: ['landing_page'], period: SEPT });
		expect(r.meta.scope).toBe('entry');
		const total = await source.query({ metrics: ['sessions', 'users'], period: SEPT });
		expect(r.totals).toEqual(total.totals);
		// Sessions by landing page equal entrances by page.
		const pages = await source.query({ metrics: ['entrances'], dimensions: ['page'], period: SEPT });
		const entrances = Object.fromEntries(pages.rows.filter((x) => x.entrances).map((x) => [x.page, x.entrances]));
		expect(rowsBy(r, 'landing_page', 'sessions')).toEqual(entrances);
	});

	it('hit mode: sessions by page overlap, page views add up', async () => {
		const r = await source.query({ metrics: ['sessions', 'pageviews'], dimensions: ['page'], period: SEPT });
		expect(r.rows.reduce((a, x) => a + x.sessions, 0)).toBeGreaterThan(r.totals.sessions);
		expect(r.rows.reduce((a, x) => a + x.pageviews, 0)).toBe(r.totals.pageviews);
	});

	it('visit dimensions cross page dimensions', async () => {
		const r = await source.query({ metrics: ['pageviews'], dimensions: ['channel', 'page_group'], period: SEPT });
		const byGroup = await source.query({ metrics: ['pageviews'], dimensions: ['page_group'], period: SEPT });
		const sum = {};
		for (const x of r.rows) sum[x.page_group] = (sum[x.page_group] ?? 0) + x.pageviews;
		expect(sum).toEqual(rowsBy(byGroup, 'page_group', 'pageviews'));
	});

	it('page report: bounce rate is bounces over entrances, by page', async () => {
		const r = await source.query({ metrics: ['entrances', 'bounce_rate'], dimensions: ['page'], filters: [{ dim: 'device', op: 'eq', value: 'mobile' }], period: SEPT });
		const entry = await source.query({ metrics: ['sessions'], dimensions: ['landing_page'], filters: [{ dim: 'device', op: 'eq', value: 'mobile' }], period: SEPT });
		const entries = Object.fromEntries(r.rows.filter((x) => x.entrances).map((x) => [x.page, x.entrances]));
		expect(entries).toEqual(rowsBy(entry, 'landing_page', 'sessions'));
		for (const x of r.rows) if (!x.entrances) expect(x.bounce_rate).toBeNull();
	});

	it('refuses what Eulerian cannot answer', () => {
		const no = (q) => expect(source.supports({ period: SEPT, ...q }), JSON.stringify(q)).toBe(false);
		no({ metrics: ['bounce_rate'], dimensions: ['channel'] }); // page report: by page only
		no({ metrics: ['avg_time_on_page'], filters: [{ dim: 'channel', op: 'eq', value: 'SEO' }] }); // device filter only
		no({ metrics: ['bounce_rate'], dimensions: ['landing_page'] });
		no({ metrics: ['entrances', 'users'] }); // mixed: the shared query() splits these, a source does not
		no({ metrics: ['entrances'], dimensions: ['channel'] });
		no({ metrics: ['pageviews'], dimensions: ['landing_page'] });
		no({ metrics: ['sessions'], dimensions: ['page', 'landing_page'] });
		no({ metrics: ['conversion_rate'], dimensions: ['page'] });
		expect(source.supports({ metrics: ['bounce_rate'], granularity: 'day', period: SEPT })).toBe(true);
	});
});

describe('group-bys', () => {
	it('additive metrics in visit mode: rows sum to totals', async () => {
		const r = await source.query({ metrics: ['sessions', 'conversions'], dimensions: ['country', 'device'], period: SEPT });
		expect(r.rows.reduce((s, x) => s + x.sessions, 0)).toBe(r.totals.sessions);
		expect(r.rows.reduce((s, x) => s + x.conversions, 0)).toBe(r.totals.conversions);
	});

	it('users are distinct per month, not additive across rows', async () => {
		const r = await source.query({ metrics: ['users'], dimensions: ['channel'], period: SEPT });
		// A visitor can come through several channels: the sum over channels exceeds distinct users.
		expect(r.rows.reduce((s, x) => s + x.users, 0)).toBeGreaterThan(r.totals.users);
	});

	it('week and month buckets sum to the same total', async () => {
		const day = await source.query({ metrics: ['sessions'], granularity: 'day', period: FULL });
		const week = await source.query({ metrics: ['sessions'], granularity: 'week', period: FULL });
		const month = await source.query({ metrics: ['sessions'], granularity: 'month', period: FULL });
		const sum = (r) => r.rows.reduce((s, x) => s + x.sessions, 0);
		expect(sum(week)).toBe(sum(day));
		expect(sum(month)).toBe(sum(day));
		expect(month.rows.map((r) => r.date)).toEqual(['2026-07-01', '2026-08-01', '2026-09-01']);
		expect(week.rows[0].date).toBe('2026-06-29'); // Monday of the week holding 2026-07-03
	});

	it('a date dimension folds into day granularity', async () => {
		const r = await source.query({ metrics: ['sessions'], dimensions: ['date'], period: SEPT });
		expect(r.meta.query.granularity).toBe('day');
		expect(r.columns[0]).toEqual({ id: 'date', kind: 'dimension' });
	});

	it('zero-fills days with no data in a plain time series', async () => {
		const r = await source.query({ metrics: ['sessions', 'pages_per_session'], granularity: 'day', filters: [{ dim: 'city', op: 'eq', value: 'Berlin' }], period: SEPT });
		expect(r.rows).toHaveLength(30);
		const empty = r.rows.find((x) => x.sessions === 0);
		if (empty) expect(empty.pages_per_session).toBeNull();
	});

	it('filters: eq, neq, in, nin partition the data', async () => {
		const q = (filters) => source.query({ metrics: ['sessions'], filters, period: SEPT }).then((r) => r.totals.sessions);
		const all = await q([]);
		const mobile = await q([{ dim: 'device', op: 'eq', value: 'mobile' }]);
		const notMobile = await q([{ dim: 'device', op: 'neq', value: 'mobile' }]);
		const fr = await q([{ dim: 'country', op: 'in', value: ['FR', 'BE'] }]);
		const notFr = await q([{ dim: 'country', op: 'nin', value: ['FR', 'BE'] }]);
		expect(mobile + notMobile).toBe(all);
		expect(fr + notFr).toBe(all);
		expect(await q([{ dim: 'device', op: 'eq', value: 'smart-fridge' }])).toBe(0);
	});

	it('null campaign is filterable', async () => {
		const q = (filters) => source.query({ metrics: ['sessions'], filters, period: SEPT }).then((r) => r.totals.sessions);
		expect((await q([{ dim: 'campaign', op: 'eq', value: null }])) + (await q([{ dim: 'campaign', op: 'neq', value: null }]))).toBe(await q([]));
	});

	it('sort and limit; totals ignore the limit', async () => {
		const full = await source.query({ metrics: ['pageviews'], dimensions: ['page'], period: SEPT });
		const top = await source.query({ metrics: ['pageviews'], dimensions: ['page'], period: SEPT, limit: 5 });
		expect(top.rows).toHaveLength(5);
		expect(top.rows).toEqual(full.rows.slice(0, 5));
		expect(top.totals).toEqual(full.totals);
		const values = top.rows.map((r) => r.pageviews);
		expect(values).toEqual([...values].sort((a, b) => b - a));
		const asc = await source.query({ metrics: ['pageviews'], dimensions: ['page'], period: SEPT, sort: { by: 'page', dir: 'asc' }, limit: 3 });
		expect(asc.rows.map((r) => r.page)).toEqual(full.rows.map((r) => r.page).sort().slice(0, 3));
	});

	it('compare runs the same query over the compare period', async () => {
		const r = await source.query({ metrics: ['sessions'], dimensions: ['channel'], period: SEPT, compare: { from: '2026-08-01', to: '2026-08-31' } });
		const aug = await source.query({ metrics: ['sessions'], dimensions: ['channel'], period: { from: '2026-08-01', to: '2026-08-31' } });
		expect(r.compare.totals).toEqual(aug.totals);
		expect(r.compare.rows).toEqual(aug.rows);
	});

	it('result shape and meta', async () => {
		const r = await source.query({ metrics: ['sessions'], dimensions: ['channel'], period: SEPT });
		expect(r.columns).toEqual([
			{ id: 'channel', kind: 'dimension' },
			{ id: 'sessions', kind: 'metric' },
		]);
		expect(r.meta.source).toBe('demo');
		expect(r.meta.request).toBeNull();
		expect(r.compare).toBeUndefined();
	});
});

describe('errors', () => {
	it('rejects unknown ids and impossible combinations', async () => {
		await expect(source.query({ metrics: ['nope'], period: SEPT })).rejects.toThrow(QueryError);
		await expect(source.query({ metrics: ['sessions'], dimensions: ['nope'], period: SEPT })).rejects.toThrow(QueryError);
		await expect(source.query({ metrics: ['entrances'], dimensions: ['channel'], period: SEPT })).rejects.toThrow(/page report/);
		await expect(source.query({ metrics: ['sessions'], dimensions: ['channel', 'device', 'os'], period: SEPT })).rejects.toThrow(/At most/);
		await expect(source.query({ metrics: ['sessions'], period: { from: '2026-09-30', to: '2026-09-01' } })).rejects.toThrow(/period/);
		await expect(source.query({ metrics: ['sessions'], period: SEPT, sort: { by: 'revenue' } })).rejects.toThrow(/sort/);
	});
});

describe('lazy loading', () => {
	it('loads the visit file once, on the first query', async () => {
		const loaded = [];
		const { createDemoSource } = await import('../src/data/demoSource.js');
		const s = createDemoSource({ load: (f) => (loaded.push(f), fsLoad(f)) });
		expect(loaded).toEqual([]);
		await Promise.all([
			s.query({ metrics: ['pageviews'], dimensions: ['page'], period: SEPT }),
			s.query({ metrics: ['sessions'], dimensions: ['channel'], period: SEPT }),
		]);
		expect(loaded).toEqual(['visits.json']);
	});
});

describe('bucketOf', () => {
	it('weeks start on Monday, months on the 1st', () => {
		expect(bucketOf('2026-09-30', 'week')).toBe('2026-09-28');
		expect(bucketOf('2026-09-28', 'week')).toBe('2026-09-28');
		expect(bucketOf('2026-09-27', 'week')).toBe('2026-09-21');
		expect(bucketOf('2026-09-30', 'month')).toBe('2026-09-01');
		expect(bucketOf('2026-09-30', 'day')).toBe('2026-09-30');
	});
});
