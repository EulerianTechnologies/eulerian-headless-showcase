// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { demo } from './helpers.js';
import { query, supports, setSource } from '../src/data/source.js';
import { splitQuery } from '../src/data/split.js';

// A widget mixing the page report (bounce rate, time on page, entrances, exits) with dimension
// KPIs is answered by two queries, merged. Live mode will send two requests the same way.
const SEPT = { from: '2026-09-01', to: '2026-09-30' };
const source = demo();
beforeAll(() => setSource(source));
afterAll(() => setSource(null));

describe('split queries', () => {
	it('splits only when contexts mix', () => {
		expect(splitQuery({ metrics: ['users', 'sessions'], period: SEPT })).toHaveLength(1);
		expect(splitQuery({ metrics: ['bounce_rate', 'sessions'], period: SEPT })).toHaveLength(1);
		const parts = splitQuery({ metrics: ['users', 'bounce_rate', 'revenue', 'avg_time_on_page'], period: SEPT });
		expect(parts.map((p) => p.metrics)).toEqual([['bounce_rate', 'avg_time_on_page'], ['users', 'revenue']]);
	});

	it('KPI totals: each metric equals its own context', async () => {
		const r = await query({ metrics: ['users', 'bounce_rate', 'revenue'], period: SEPT, compare: { from: '2026-08-01', to: '2026-08-31' } });
		const dim = await source.query({ metrics: ['users', 'revenue'], period: SEPT });
		const page = await source.query({ metrics: ['bounce_rate'], period: SEPT });
		expect(r.totals).toEqual({ users: dim.totals.users, bounce_rate: page.totals.bounce_rate, revenue: dim.totals.revenue });
		expect(Object.keys(r.compare.totals)).toEqual(['users', 'bounce_rate', 'revenue']);
		expect(r.meta.scope).toBe('split');
	});

	it('page table: rows follow the sorted half and join on the page', async () => {
		const r = await query({ metrics: ['entrances', 'users', 'bounce_rate'], dimensions: ['page'], period: SEPT, sort: { by: 'entrances', dir: 'desc' } });
		const users = await source.query({ metrics: ['users'], dimensions: ['page'], period: SEPT });
		const byPage = Object.fromEntries(users.rows.map((x) => [x.page, x.users]));
		const entrances = r.rows.map((x) => x.entrances);
		expect(entrances).toEqual([...entrances].sort((a, b) => b - a));
		for (const x of r.rows) expect(x.users, x.page).toBe(byPage[x.page]);
		expect(Object.keys(r.rows[0])).toEqual(['page', 'entrances', 'users', 'bounce_rate']);
	});

	it('supports() checks every half', () => {
		expect(supports({ metrics: ['users', 'bounce_rate'], period: SEPT })).toBe(true);
		expect(supports({ metrics: ['users', 'bounce_rate'], dimensions: ['channel'], period: SEPT })).toBe(false);
	});
});
