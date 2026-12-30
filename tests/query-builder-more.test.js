import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { demo } from './helpers.js';
import { ChartStub, renderSkin, settle } from './skin-harness.js';
import { getSkin } from '../src/skins/loader.js';
import { setSource, query, supports } from '../src/data/source.js';
import { parseFormula, metricInfo } from '../src/data/formulas.js';
import { normalizeQuery } from '../src/data/query.js';
import { planQuery, siteContext } from '../src/data/translate.js';
import { encodeShare, decodeShare } from '../src/skins/share.js';
import { afterLogin } from '../src/router/next.js';
import { segmentFilters, useSegmentsStore, ALL_ID } from '../src/stores/segments.js';
import { usePeriodStore } from '../src/stores/period.js';

vi.mock('../src/components/echarts.js', () => ({ VChart: ChartStub }));
vi.mock('../src/skins/theme.js', () => ({ ensureTheme: () => Promise.resolve() }));

const SEPT = { from: '2026-09-01', to: '2026-09-30' };
const source = demo();
beforeAll(() => setSource(source));
afterAll(() => setSource(null));

describe('formulas', () => {
	it('parse "a/b" ids and pick a format', () => {
		expect(parseFormula('revenue/users')).toEqual({ num: 'revenue', den: 'users', percent: false });
		expect(parseFormula('conversions/sessions%')).toEqual({ num: 'conversions', den: 'sessions', percent: true });
		expect(parseFormula('revenue/nope')).toBeNull();
		expect(parseFormula('sessions')).toBeNull();
		expect(metricInfo('revenue/users').format).toBe('currency');
		expect(metricInfo('conversions/sessions%').format).toBe('percent');
		expect(metricInfo('pageviews/sessions').format).toBe('decimal');
	});

	it('are computed from their two metrics, in rows, totals and the comparison', async () => {
		const AUG = { from: '2026-08-02', to: '2026-08-31' };
		const r = await query({ metrics: ['revenue/users'], dimensions: ['channel'], period: SEPT, compare: AUG });
		const plain = await query({ metrics: ['revenue', 'users'], dimensions: ['channel'], period: SEPT, compare: AUG });
		expect(r.totals['revenue/users']).toBeCloseTo(plain.totals.revenue / plain.totals.users, 10);
		expect(r.compare.totals['revenue/users']).toBeCloseTo(plain.compare.totals.revenue / plain.compare.totals.users, 10);
		for (const row of r.rows) {
			const p = plain.rows.find((x) => x.channel === row.channel);
			expect(row['revenue/users']).toBeCloseTo(p.revenue / p.users, 10);
		}
		// Sorted on the formula (the default sort is the first metric), and the caller's query kept.
		const values = r.rows.map((x) => x['revenue/users']);
		expect(values).toEqual([...values].sort((a, b) => b - a));
		expect(r.meta.query.metrics).toEqual(['revenue/users']);
		expect(r.columns.map((c) => c.id)).toEqual(['channel', 'revenue/users']);
	});

	it('sort and limit apply to the ratio', async () => {
		const r = await query({ metrics: ['sessions', 'conversions/sessions%'], dimensions: ['browser'], sort: { by: 'conversions/sessions%', dir: 'asc' }, limit: 2, period: SEPT });
		const all = await query({ metrics: ['sessions', 'conversions/sessions%'], dimensions: ['browser'], period: SEPT });
		const lowest = all.rows.map((x) => x['conversions/sessions%']).sort((a, b) => a - b).slice(0, 2);
		expect(r.rows.map((x) => x['conversions/sessions%'])).toEqual(lowest);
	});

	it('follow the scope rules of their parts', () => {
		expect(supports({ metrics: ['revenue/users'], dimensions: ['channel'], period: SEPT })).toBe(true);
		// Bounce rate comes from the page report: it cannot be split by channel.
		expect(supports({ metrics: ['bounce_rate/sessions'], dimensions: ['channel'], period: SEPT })).toBe(false);
	});
});

describe('page conditions in segments', () => {
	const seg = (op) => segmentFilters({ conditions: [{ dim: 'page_group', op, values: ['checkout'] }] });

	it('keep whole visits that saw, or never saw, the page group', async () => {
		const [saw, never, all] = await Promise.all([
			query({ metrics: ['sessions', 'pageviews', 'conversions'], filters: seg('is'), period: SEPT }),
			query({ metrics: ['sessions', 'pageviews', 'conversions'], filters: seg('isNot'), period: SEPT }),
			query({ metrics: ['sessions', 'pageviews', 'conversions'], period: SEPT }),
		]);
		expect(seg('is')[0]).toMatchObject({ dim: 'page_group', op: 'eq', scope: 'visit' });
		// Whole visits: the two halves add up to the site, page views and sales included.
		for (const m of ['sessions', 'pageviews', 'conversions']) expect(saw.totals[m] + never.totals[m]).toBe(all.totals[m]);
		// Visits that reached the checkout hold the sales.
		expect(saw.totals.conversions).toBeGreaterThan(never.totals.conversions);
		expect(saw.totals.pageviews / saw.totals.sessions).toBeGreaterThan(all.totals.pageviews / all.totals.sessions);
	});

	it('are refused by the page report and by live mode, so widgets fall back with a note', () => {
		expect(supports({ metrics: ['bounce_rate'], filters: seg('is'), period: SEPT })).toBe(false);
		const ctx = siteContext([{ name: 'Groupe', desource: 2 }], []);
		expect(() => planQuery(normalizeQuery({ metrics: ['sessions'], filters: seg('is'), period: SEPT }), ctx)).toThrow(/live mode/);
	});
});

describe('shared links', () => {
	const state = {
		choice: { metrics: ['revenue/users'], breakdown: 'channel', chart: 'table', interval: 'day' },
		segments: [{ id: ALL_ID, name: null, conditions: [] }, { id: 's1', name: 'Checkout é', conditions: [{ dim: 'page_group', op: 'is', values: ['checkout'] }] }],
		period: { preset: 'custom', from: '2026-09-01', to: '2026-09-15' },
	};

	it('round-trip the question, the segments and the period', () => {
		const back = decodeShare(encodeShare(state));
		expect(back).toEqual({
			choice: state.choice,
			segments: [{ all: true }, { name: 'Checkout é', conditions: state.segments[1].conditions }],
			period: { from: '2026-09-01', to: '2026-09-15' },
		});
	});

	it('ignore anything malformed', () => {
		const enc = (o) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
		const ok = JSON.parse(atob(encodeShare(state).replace(/-/g, '+').replace(/_/g, '/')));
		expect(decodeShare('not base64!')).toBeNull();
		expect(decodeShare(enc({ ...ok, v: 2 }))).toBeNull();
		expect(decodeShare(enc({ ...ok, q: null }))).toBeNull();
		expect(decodeShare(enc({ ...ok, q: { ...ok.q, m: ['__proto__'] } }))).toBeNull();
		expect(decodeShare(enc({ ...ok, q: { ...ok.q, b: 'nope' } }))).toBeNull();
		expect(decodeShare(enc({ ...ok, s: [{ n: 'x', c: [['landing_page', 'is', ['/']]] }] }))).toBeNull();
		expect(decodeShare(enc({ ...ok, s: Array(5).fill({ all: true }) }))).toBeNull();
		expect(decodeShare('A'.repeat(7000))).toBeNull();
	});

	it('survive the login only for in-app links', () => {
		expect(afterLogin('/app/segmentation?skin=style-7&q=abc')).toBe('/app/segmentation?skin=style-7&q=abc');
		expect(afterLogin('//evil.example/x')).toEqual({ name: 'app' });
		expect(afterLogin(undefined)).toEqual({ name: 'app' });
	});

	it('a link opens the same view: head, question, segments and period', async () => {
		const q = encodeShare(state);
		const { wrapper, router } = await renderSkin(getSkin('style-7'), { screen: 'segmentation', period: SEPT, query: { skin: 'style-7', q } });
		await vi.waitFor(async () => {
			await settle(wrapper);
			expect(wrapper.find('.ehs-widget--builder .ehs-widget--table').exists()).toBe(true);
		});
		expect(wrapper.find('[data-test=qb-breakdown]').element.value).toBe('channel');
		expect(wrapper.find('[data-test=qb-metric-num]').element.value).toBe('revenue');
		const store = useSegmentsStore();
		expect(store.selected[0]).toBe(ALL_ID);
		expect(store.chosen[1]).toMatchObject({ name: 'Checkout é' });
		expect(usePeriodStore().period).toEqual({ from: '2026-09-01', to: '2026-09-15' });
		// The address keeps following the view.
		await wrapper.find('[data-test=qb-chart-bar]').trigger('click');
		await vi.waitFor(() => expect(decodeShare(router.currentRoute.value.query.q).choice.chart).toBe('bar'));
		wrapper.unmount();
	});
});
