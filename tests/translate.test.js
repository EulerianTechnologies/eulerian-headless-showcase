// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { normalizeQuery } from '../src/data/query.js';
import { planQuery, siteContext, undeclaredDimensions } from '../src/data/translate.js';

// Request bodies and response parsing against fixtures shaped like the real API answers
// (docs/eulerian-api.md). The demo account has Page (desource 1), Ville (29), Navigateur (32).
const ctx = siteContext(
	[{ name: 'Page', desource: 1 }, { name: 'Ville', desource: 29 }, { name: 'Navigateur', desource: 32 }],
	[{ id: 1, name: 'Desktop' }, { id: 2, name: 'Phone' }, { id: 3, name: 'Tablet' }],
);
const SEPT = { from: '2026-09-01', to: '2026-09-30' };
const plan = (q) => planQuery(normalizeQuery({ period: SEPT, ...q }), ctx);
const content = (fields, data) => ({ columnHeader: fields.map((f) => ({ field: f })), data });

describe('site context', () => {
	it('maps declared dimensions by desource, landing pages on the page dimension', () => {
		expect(ctx.dims).toEqual({ page: 'Page', landing_page: 'Page', city: 'Ville', browser: 'Navigateur' });
		expect(ctx.deviceId('mobile')).toBe(2);
		expect(ctx.deviceId('Desktop')).toBe(1);
	});

	it('lists the dimensions the site does not declare (not device, not landing page)', () => {
		const missing = undeclaredDimensions(ctx);
		expect(missing).toContain('country');
		expect(missing).toContain('page_group');
		expect(missing).not.toContain('page');
		expect(missing).not.toContain('city');
		expect(missing).not.toContain('device');
		expect(missing).not.toContain('landing_page');
		// The non-"_s" desource counts too: country on desource 53.
		expect(undeclaredDimensions(siteContext([{ name: 'Pays', desource: 53 }], []))).not.toContain('country');
	});
});

// KPIs and plain time series read the GLOBAL lever of rt#deincoming: the same counting as every
// dimension table (demo-fr, Nov 2026: 12,513 visits there, 12,504 in rt#website).
describe('site-wide figures: GLOBAL of rt#deincoming', () => {
	it('one report per period, the lever only; page-report metrics stay on rt#website', () => {
		const p = plan({ metrics: ['sessions', 'revenue'] });
		expect(p.kind).toBe('deincoming');
		expect(p.bodies).toHaveLength(1);
		expect(p.bodies[0].async).toBe(false);
		expect(p.bodies[0].reports[0]).toEqual({
			kind: 'rt#deincoming',
			dateRanges: [{ dateFrom: '2026-09-01', dateTo: '2026-09-30', dateFormat: 'YYYY-MM-DD' }],
			dimensions: [{ name: 'channel', field: 'media_key' }],
			metrics: [{ name: 'visit', field: 'scopehitvisit' }, { name: 'scartvalidamount', field: 'scopehitscartvalidamount' }],
		});
		const page = plan({ metrics: ['bounce_rate', 'avg_time_on_page'] });
		expect(page.bodies[0].reports[0]).toMatchObject({ kind: 'rt#website', dimensions: [{ field: 'website_name' }] });
		expect(() => plan({ metrics: ['revenue', 'bounce_rate'] })).toThrow(/page report/);
	});

	it('KPI totals from the GLOBAL row only, cents become euros', () => {
		const p = plan({ metrics: ['sessions', 'revenue', 'conversion_rate'] });
		const fields = p.bodies[0].reports[0].metrics.map((m) => m.field);
		expect(fields).toEqual(['scopehitvisit', 'scopehitscartvalidamount', 'scopehitscartvalid']);
		const { main } = p.assemble([content(['media_key', ...fields], [['GLOBAL', 1000, 250050, 20], ['NATURAL', 400, 100000, 8]])]);
		expect(main.rows).toEqual([{ sessions: 1000, revenue: 2500.5, conversion_rate: 0.02 }]);
		expect(main.totals).toEqual({ sessions: 1000, revenue: 2500.5, conversion_rate: 0.02 });
	});

	it('time series: GLOBAL per bucket by position, totals from an unsplit report', () => {
		const p = plan({ metrics: ['sessions'], granularity: 'week', period: SEPT });
		expect(p.bodies).toHaveLength(2);
		expect(p.bodies[0].reports[0]).toMatchObject({ kind: 'rt#deincoming', dateScale: 'W', dateRangeSplitPerScale: true, weekStart: 'monday' });
		const weeks = [5308, 6263, 4389, 6893, 2100];
		const { main } = p.assemble([
			content(['media_key', 'scopehitvisit'], [...weeks.map((v) => ['GLOBAL', v]), ...weeks.map((v) => ['NATURAL', v / 2])]),
			content(['media_key', 'scopehitvisit'], [['GLOBAL', 24953], ['NATURAL', 12000]]),
		]);
		expect(main.rows.map((r) => r.date)).toEqual(['2026-08-31', '2026-09-07', '2026-09-14', '2026-09-21', '2026-09-28']);
		expect(main.rows.map((r) => r.sessions)).toEqual(weeks);
		expect(main.totals.sessions).toBe(24953);
	});

	// The API refuses weekStart with the dedimension segment unless the period starts on a Monday
	// (docs/api-server-handoff.md, item 2); day and month splits never send it.
	it('weekly split of a declared dimension needs a Monday start; weekStart only on weeks', () => {
		expect(() => plan({ metrics: ['sessions'], dimensions: ['page'], granularity: 'week' })).toThrow(/starting on a Monday/);
		const monday = plan({ metrics: ['sessions'], dimensions: ['page'], granularity: 'week', period: { from: '2026-09-07', to: '2026-09-30' } });
		expect(monday.bodies[0].reports[0]).toMatchObject({ kind: 'rt#dewebsite', dateScale: 'W', weekStart: 'monday' });
		expect(plan({ metrics: ['sessions'], granularity: 'month' }).bodies[0].reports[0].weekStart).toBeUndefined();
		expect(plan({ metrics: ['sessions'], granularity: 'day', period: { from: '2026-09-01', to: '2026-09-03' } }).bodies[0].reports[0].weekStart).toBeUndefined();
	});

	it('device filter by device type id; compare is its own report', () => {
		const p = plan({ metrics: ['sessions'], filters: [{ dim: 'device', op: 'neq', value: 'mobile' }], compare: { from: '2026-08-01', to: '2026-08-30' } });
		expect(p.bodies).toHaveLength(2);
		expect(p.bodies[0].reports[0].segmentFilterClauses).toEqual([{ field: 'device', operator: 'IN', value: [1, 3] }]);
		expect(p.bodies[1].reports[0].dateRanges[0].dateFrom).toBe('2026-08-01');
	});

	it('a channel filter keeps that lever instead of GLOBAL, under the attribution rule', () => {
		const p = plan({ metrics: ['sessions'], filters: [{ dim: 'channel', op: 'eq', value: 'SEO' }], attribution: 6 });
		expect(p.bodies[0].reports[0].segmentFilterClauses).toEqual([{ field: 'attributionrule', operator: 'IN', value: [6] }]);
		const { main } = p.assemble([content(['media_key', 'scopehitvisit'], [['GLOBAL', 1000], ['SEARCHENGINE', 120], ['NATURAL', 300]])]);
		expect(main.totals).toEqual({ sessions: 120 });
		// Without the rule, GLOBAL alone does not depend on it: no clause, a shared cache entry.
		expect(plan({ metrics: ['sessions'], attribution: 6 }).bodies[0].reports[0].segmentFilterClauses).toBeUndefined();
		expect(() => plan({ metrics: ['sessions'], filters: [{ dim: 'channel', op: 'neq', value: 'SEO' }] })).toThrow(/not available/);
	});
});

// Device needs no declared dimension: the device segment of rt#deincoming (checked on demo-fr:
// Phone 8,425 / Desktop 3,960 / Tablet 119 visits). The API refuses it next to the dedimension
// segment, so crossing device with a declared dimension needs device declared too.
describe('device: segment of rt#deincoming', () => {
	it('device alone: GLOBAL rows per device, neutral values', () => {
		const p = plan({ metrics: ['sessions'], dimensions: ['device'] });
		const [r] = p.bodies[0].reports;
		expect(r).toMatchObject({ kind: 'rt#deincoming', dimensions: [{ field: 'media_key' }], segments: [{ type: 'device' }] });
		const { main } = p.assemble([
			content(['media_key', 'device', 'scopehitvisit'], [['GLOBAL', 'Phone', 8425], ['GLOBAL', 'Desktop', 3960], ['GLOBAL', 'Tablet', 119], ['NATURAL', 'Phone', 1132]]),
			content(['media_key', 'scopehitvisit'], [['GLOBAL', 12504]]),
		]);
		expect(main.rows).toEqual([{ device: 'mobile', sessions: 8425 }, { device: 'desktop', sessions: 3960 }, { device: 'tablet', sessions: 119 }]);
		expect(main.totals).toEqual({ sessions: 12504 });
	});

	it('channel x device, and device over time', () => {
		const p = plan({ metrics: ['sessions'], dimensions: ['channel', 'device'] });
		const { main } = p.assemble([
			content(['media_key', 'device', 'scopehitvisit'], [['GLOBAL', 'Phone', 10], ['NATURAL', 'Phone', 6], ['NATURAL', 'Desktop', 4]]),
			content(['media_key', 'scopehitvisit'], [['GLOBAL', 10]]),
		]);
		expect(main.rows).toEqual([{ channel: 'Direct', device: 'mobile', sessions: 6 }, { channel: 'Direct', device: 'desktop', sessions: 4 }]);
		const t = plan({ metrics: ['sessions'], dimensions: ['device'], granularity: 'day', period: { from: '2026-09-01', to: '2026-09-02' } });
		const { main: series } = t.assemble([
			content(['media_key', 'device', 'scopehitvisit'], [['GLOBAL', 'Phone', 35], ['GLOBAL', 'Phone', 417], ['GLOBAL', 'Desktop', 8], ['GLOBAL', 'Desktop', 196]]),
			content(['media_key', 'scopehitvisit'], [['GLOBAL', 656]]),
		]);
		// Value-major answer (device, then day), rows sorted by date.
		expect(series.rows).toEqual([
			{ date: '2026-09-01', device: 'mobile', sessions: 35 },
			{ date: '2026-09-01', device: 'desktop', sessions: 8 },
			{ date: '2026-09-02', device: 'mobile', sessions: 417 },
			{ date: '2026-09-02', device: 'desktop', sessions: 196 },
		]);
	});

	it('crossed with a declared dimension: device must be declared', () => {
		expect(() => plan({ metrics: ['sessions'], dimensions: ['page', 'device'] })).toThrow(/device cannot be crossed with page/);
		const declared = siteContext([{ name: 'Page', desource: 1 }, { name: 'Appareil', desource: 30 }], []);
		const [r] = planQuery(normalizeQuery({ period: SEPT, metrics: ['sessions'], dimensions: ['page', 'device'] }), declared).bodies[0].reports;
		expect(r).toMatchObject({ kind: 'rt#deincoming', dimensions: [{ field: 'media_key' }, { field: 'Page' }, { field: 'Appareil' }], segments: [{ type: 'dedimension' }] });
	});
});

describe('page report: rt#pagetree', () => {
	it('by page: path, orderBy and limit server side, bounce over entrances', () => {
		const p = plan({ metrics: ['entrances', 'bounce_rate', 'avg_time_on_page'], dimensions: ['page'], sort: { by: 'entrances', dir: 'desc' }, limit: 10 });
		const [r] = p.bodies[0].reports;
		expect(r).toMatchObject({ kind: 'rt#pagetree', path: 'mcWEBSITE[?].mcGLOBALPAGETREE.mcPAGETREE', dimensions: [{ field: 'pageinfo_name' }], orderBy: [{ field: 'visitin', direction: 'DESC' }], limit: { start: 0, maxEntries: 10 } });
		const fields = r.metrics.map((m) => m.field);
		const row = (page, v) => [page, ...fields.map((f) => v[f])];
		const totalsFields = p.bodies[1].reports[0].metrics.map((m) => m.field);
		const { main } = p.assemble([
			content(['pageinfo_name', ...fields], [row('homepage', { visitin: 100, visitone: 30, duration: 500, hit: 50 }), row('cart', { visitin: 10, visitone: 5, duration: 90, hit: 30 })]),
			content(['website_name', ...totalsFields], [['demo-fr', ...totalsFields.map((f) => ({ visit: 200, visitone: 60, duration: 2000, hit: 100 })[f])]]),
		]);
		expect(main.rows[0]).toEqual({ page: 'homepage', entrances: 100, bounce_rate: 0.3, avg_time_on_page: 10 });
		expect(main.totals).toEqual({ entrances: 200, bounce_rate: 0.3, avg_time_on_page: 20 });
	});

	it('caps pages at 50', () => {
		expect(plan({ metrics: ['exits'], dimensions: ['page'] }).bodies[0].reports[0].limit.maxEntries).toBe(50);
	});
});

describe('dimension queries: rt#dewebsite', () => {
	it('declared dimension, dedimension segment, scope KPIs; landing pages use visit scope', () => {
		const p = plan({ metrics: ['users', 'revenue'], dimensions: ['browser'] });
		const [r] = p.bodies[0].reports;
		expect(r).toMatchObject({ kind: 'rt#dewebsite', dimensions: [{ name: 'browser', field: 'Navigateur' }], segments: [{ type: 'dedimension' }] });
		expect(r.metrics.map((m) => m.field).sort()).toEqual(['scopehitscartvalidamount', 'scopehitvisitor']);
		expect(r.orderBy).toBeUndefined(); // not handled by rt#dewebsite
		const landing = plan({ metrics: ['sessions'], dimensions: ['landing_page'] }).bodies[0].reports[0];
		expect(landing.dimensions).toEqual([{ name: 'landing_page', field: 'Page' }]);
		expect(landing.metrics.map((m) => m.field)).toEqual(['scopevisitvisit']);
	});

	it('strips the "name : " prefix, N/A is null, cents become euros, sorts and cuts in the browser', () => {
		const p = plan({ metrics: ['sessions', 'revenue'], dimensions: ['page'], limit: 2 });
		const [r] = p.bodies[0].reports;
		const fields = r.metrics.map((m) => m.field);
		const v = (page, visit, cents) => [page, 'N/A', ...fields.map((f) => (f === 'scopehitvisit' ? visit : cents))];
		const { main } = p.assemble([
			content(['Page', 'dedimension', ...fields], [v('page : produit', 50, 0), v('page : homepage', 900, 0), v('page : conversion/confirmation', 10, 1234567), v('page : N/A', 5, 0)]),
			content(['media_key', ...fields], [['GLOBAL', 965, 1234567], ['NATURAL', 500, 0]]),
		]);
		expect(main.rows).toEqual([{ page: 'homepage', sessions: 900, revenue: 0 }, { page: 'produit', sessions: 50, revenue: 0 }]);
		expect(main.totals).toEqual({ sessions: 965, revenue: 12345.67 });
	});

	it('filters: on a grouped dimension in the browser, on another as a dedimension segment', () => {
		const p = plan({ metrics: ['sessions'], dimensions: ['browser'], filters: [{ dim: 'page', op: 'eq', value: 'homepage' }] });
		expect(p.bodies[0].reports[0].segmentFilterClauses).toEqual([{ field: 'dedimension_name', name: 'Page', operator: 'IS', value: 'homepage' }]);
		// Totals: GLOBAL under the same filter (rt#deincoming carries it without the Page dimension).
		expect(p.bodies[1].reports[0]).toMatchObject({ kind: 'rt#deincoming', segmentFilterClauses: [{ field: 'dedimension_name', value: 'homepage' }] });
		expect(p.bodies[1].reports[0].segments).toBeUndefined();
		const q = plan({ metrics: ['sessions'], dimensions: ['page'], filters: [{ dim: 'page', op: 'nin', value: ['homepage'] }] });
		const fields = q.bodies[0].reports[0].metrics.map((m) => m.field);
		// nin on a grouped dimension: rows filtered here; no report can total it, so additive sums.
		expect(q.bodies).toHaveLength(1);
		const { main } = q.assemble([content(['Page', 'dedimension', ...fields], [['page : homepage', 'N/A', 9], ['page : produit', 'N/A', 4]])]);
		expect(main.rows).toEqual([{ page: 'produit', sessions: 4 }]);
		expect(main.totals).toEqual({ sessions: null }); // sessions by page do not add up (one visit, many pages)
	});

	it('daily split: one row per value per day, matched by position', () => {
		const p = plan({ metrics: ['pageviews'], dimensions: ['page'], granularity: 'day', period: { from: '2026-09-01', to: '2026-09-03' } });
		expect(p.bodies[0].reports[0]).toMatchObject({ dateScale: 'D', dateRangeSplitPerScale: true });
		const { main } = p.assemble([
			content(['Page', 'dedimension', 'scopehithit'], [['page : homepage', 'N/A', 6335], ['page : homepage', 'N/A', 6388], ['page : homepage', 'N/A', 6263]]),
			content(['media_key', 'scopehithit'], [['GLOBAL', 18986]]),
		]);
		expect(main.rows.map((r) => [r.date, r.pageviews])).toEqual([['2026-09-01', 6335], ['2026-09-02', 6388], ['2026-09-03', 6263]]);
	});

	it('refuses what the site cannot answer', () => {
		expect(() => plan({ metrics: ['sessions'], dimensions: ['country'] })).toThrow(/not a declared Dimension Explorer dimension/);
		expect(() => plan({ metrics: ['sessions'], dimensions: ['browser'], filters: [{ dim: 'city', op: 'neq', value: 'Paris' }] })).toThrow(/not available/);
		expect(() => plan({ metrics: ['sessions'], granularity: 'day', period: { from: '2026-01-01', to: '2026-09-30' } })).toThrow(/too long/);
	});
});

// Checked on demo-fr (Dec 5 2026) and the Orange samples: media_key alone needs no dedimension
// segment (it is refused without a declared dimension), the rule goes in segmentFilterClauses
// (the segment form returns no rows without a declared dimension), GLOBAL is the sum of the levers.
describe('marketing dimensions: rt#deincoming', () => {
	const LEVERS = [['GLOBAL', 45289969], ['NATURAL', 20520942], ['SPONSOREDLINK', 17019213], ['SEARCHENGINE', 3484580], ['REFERER', 1442325], ['SOCIAL', 1056453], ['ADVERTISING', 734276], ['AFFILIATION', 973220], ['SOCIALFREE', 58947], ['TRUSTEDFREE', 13]];

	it('channel alone: default path, no limit, no orderBy, no segment, no totals report', () => {
		const p = plan({ metrics: ['pageviews'], dimensions: ['channel'], limit: 5 });
		expect(p.kind).toBe('deincoming');
		expect(p.bodies).toHaveLength(1); // the GLOBAL lever is the total
		const [r] = p.bodies[0].reports;
		expect(r).toEqual({
			kind: 'rt#deincoming',
			dateRanges: [{ dateFrom: '2026-09-01', dateTo: '2026-09-30', dateFormat: 'YYYY-MM-DD' }],
			dimensions: [{ name: 'channel', field: 'media_key' }],
			metrics: [{ name: 'hit', field: 'scopehithit' }],
		});
	});

	it('GLOBAL is the total, never a row; levers map to neutral channels, unknown ones keep their key', () => {
		const p = plan({ metrics: ['pageviews'], dimensions: ['channel'] });
		const { main } = p.assemble([content(['media_key', 'scopehithit'], LEVERS.map(([k, v]) => [k, v]))]);
		expect(main.totals).toEqual({ pageviews: 45289969 });
		expect(main.rows.map((r) => r.channel)).toEqual(['Direct', 'SEA', 'SEO', 'Referral', 'Paid Social', 'Affiliation', 'Display', 'Social', 'TRUSTEDFREE']);
		expect(main.rows.reduce((a, r) => a + r.pageviews, 0)).toBe(45289969);
		// A "channel : " prefix, as rt#dewebsite sends, is stripped too.
		const prefixed = p.assemble([content(['media_key', 'scopehithit'], [['channel : GLOBAL', 10], ['channel : NATURAL', 10]])]);
		expect(prefixed.main).toEqual({ rows: [{ channel: 'Direct', pageviews: 10 }], totals: { pageviews: 10 } });
	});

	it('attribution rule: an attributionrule segment filter, next to a device filter', () => {
		const [r] = plan({ metrics: ['pageviews'], dimensions: ['channel'], attribution: 6, filters: [{ dim: 'device', op: 'eq', value: 'mobile' }] }).bodies[0].reports;
		expect(r.segments).toBeUndefined();
		expect(r.segmentFilterClauses).toEqual([{ field: 'device', operator: 'IN', value: [2] }, { field: 'attributionrule', operator: 'IN', value: [6] }]);
		// Other reports have no attribution: totals are the same under every rule.
		const other = plan({ metrics: ['pageviews'], dimensions: ['browser'], attribution: 6 }).bodies[0].reports[0];
		expect(other.segments).toEqual([{ name: 'dedimension', type: 'dedimension' }]);
		expect(other.segmentFilterClauses).toBeUndefined();
		expect(() => plan({ metrics: ['pageviews'], attribution: 'last' })).toThrow(/rule id/);
	});

	it('crossed with a declared dimension; totals from GLOBAL without it', () => {
		const p = plan({ metrics: ['pageviews', 'users'], dimensions: ['channel', 'browser'] });
		expect(p.bodies).toHaveLength(2);
		const [r] = p.bodies[0].reports;
		expect(r.dimensions).toEqual([{ name: 'channel', field: 'media_key' }, { name: 'browser', field: 'Navigateur' }]);
		expect(r.segments).toEqual([{ name: 'dedimension', type: 'dedimension' }]);
		expect(r.path).toBeUndefined();
		const fields = r.metrics.map((m) => m.field);
		expect(fields).toEqual(['scopehithit', 'scopehitvisitor']);
		const { main } = p.assemble([
			content(['media_key', 'Navigateur', ...fields], [['GLOBAL', 'browser : Chrome', 30, 9], ['NATURAL', 'browser : Chrome', 20, 6], ['SEARCHENGINE', 'browser : Chrome', 10, 4]]),
			content(['media_key', ...fields], [['GLOBAL', 31, 10]]),
		]);
		expect(main.rows).toEqual([{ channel: 'Direct', browser: 'Chrome', pageviews: 20, users: 6 }, { channel: 'SEO', browser: 'Chrome', pageviews: 10, users: 4 }]);
		expect(main.totals).toEqual({ pageviews: 31, users: 10 });
	});

	it('daily split by channel: GLOBAL dropped per day, buckets by position', () => {
		const p = plan({ metrics: ['pageviews'], dimensions: ['channel'], granularity: 'day', period: { from: '2026-09-01', to: '2026-09-02' } });
		expect(p.bodies).toHaveLength(2);
		const { main } = p.assemble([
			content(['media_key', 'scopehithit'], [['GLOBAL', 5], ['GLOBAL', 7], ['NATURAL', 5], ['NATURAL', 7]]),
			content(['media_key', 'scopehithit'], [['GLOBAL', 12]]),
		]);
		expect(main.rows).toEqual([{ date: '2026-09-01', channel: 'Direct', pageviews: 5 }, { date: '2026-09-02', channel: 'Direct', pageviews: 7 }]);
	});

	// Source: one report per lever on its publisher path (figures: demo-fr, Nov 2026).
	const PUB_CODES = ['SL', 'ML', 'AF', 'PT', 'OF', 'SC', 'AD', 'TF'];
	const pubAnswers = (fields, byCode) => PUB_CODES.map((code) => content(['publisher_name', ...fields], byCode[code] ?? []));

	it('source: one report per publisher lever, filters and rule on each, totals from GLOBAL', () => {
		const p = plan({ metrics: ['conversions', 'revenue'], dimensions: ['source'], attribution: 6, filters: [{ dim: 'device', op: 'eq', value: 'mobile' }] });
		expect(p.bodies).toHaveLength(PUB_CODES.length + 1);
		expect(p.bodies.slice(0, -1).map((b) => b.reports[0].path)).toEqual(PUB_CODES.map((c) => `mcWEBSITE[?].mcDEINCOMING.mcMEDIA${c}.mcPUBLISHER`));
		const [r] = p.bodies[0].reports;
		expect(r).toMatchObject({ kind: 'rt#deincoming', dimensions: [{ name: 'source', field: 'publisher_name' }] });
		expect(r.segments).toBeUndefined();
		expect(r.limit).toBeUndefined();
		expect(r.segmentFilterClauses).toEqual([{ field: 'device', operator: 'IN', value: [2] }, { field: 'attributionrule', operator: 'IN', value: [6] }]);
		const fields = r.metrics.map((m) => m.field);
		const { main } = p.assemble([
			// An unknown lever code answers one empty-named row with the GLOBAL figures: dropped.
			...pubAnswers(fields, { SL: [['google', 30, 445657]], ML: [['newsletter', 10, 114875]], TF: [['', 139, 8716691]] }),
			content(['media_key', ...fields], [['GLOBAL', 139, 8716691]]),
		]);
		expect(main.rows).toEqual([{ source: 'google', conversions: 30, revenue: 4456.57 }, { source: 'newsletter', conversions: 10, revenue: 1148.75 }]);
		expect(main.totals).toEqual({ conversions: 139, revenue: 87166.91 });
	});

	it('channel x source: each row carries the lever it was read under; campaign not live', () => {
		const p = plan({ metrics: ['sessions'], dimensions: ['channel', 'source'] });
		const { main } = p.assemble([
			...pubAnswers(['scopehitvisit'], { SL: [['google', 6168]], ML: [['newsletter', 1362]], AF: [['tradedoubler', 86], ['zanox', 66]], PT: [['groupon', 419]] }),
			content(['media_key', 'scopehitvisit'], [['GLOBAL', 12513]]),
		]);
		expect(main.rows).toEqual([
			{ channel: 'SEA', source: 'google', sessions: 6168 },
			{ channel: 'MAILING', source: 'newsletter', sessions: 1362 },
			{ channel: 'PARTNER', source: 'groupon', sessions: 419 },
			{ channel: 'Affiliation', source: 'tradedoubler', sessions: 86 },
			{ channel: 'Affiliation', source: 'zanox', sessions: 66 },
		]);
		expect(main.totals).toEqual({ sessions: 12513 });
		expect(() => plan({ metrics: ['sessions'], dimensions: ['channel', 'campaign'] })).toThrow(/campaign is not available in live mode/);
	});

	it('source without channel: a publisher under two levers sums, except unique visitors', () => {
		const p = plan({ metrics: ['sessions', 'users'], dimensions: ['source'] });
		const { main } = p.assemble([
			...pubAnswers(['scopehitvisit', 'scopehitvisitor'], { SL: [['google', 6168, 4700]], SC: [['google', 10, 9]], ML: [['newsletter', 1362, 900]] }),
			content(['media_key', 'scopehitvisit', 'scopehitvisitor'], [['GLOBAL', 12513, 9000]]),
		]);
		expect(main.rows).toEqual([{ source: 'google', sessions: 6178, users: null }, { source: 'newsletter', sessions: 1362, users: 900 }]);
	});

	it('source with a channel filter reads only the kept levers', () => {
		const one = plan({ metrics: ['sessions'], dimensions: ['source'], filters: [{ dim: 'channel', op: 'eq', value: 'SEA' }] });
		expect(one.bodies.map((b) => b.reports[0].path ?? 'totals')).toEqual(['mcWEBSITE[?].mcDEINCOMING.mcMEDIASL.mcPUBLISHER', 'totals']);
		expect(one.bodies[0].reports[0].segmentFilterClauses).toBeUndefined();
		const { main } = one.assemble([content(['publisher_name', 'scopehitvisit'], [['google', 6168]]), content(['media_key', 'scopehitvisit'], [['GLOBAL', 12513], ['SPONSOREDLINK', 6168]])]);
		expect(main).toMatchObject({ rows: [{ source: 'google', sessions: 6168 }], totals: { sessions: 6168 } });
		const rest = plan({ metrics: ['sessions'], dimensions: ['channel', 'source'], filters: [{ dim: 'channel', op: 'nin', value: ['SEA', 'MAILING'] }] });
		// No totals report: the totals cannot carry a channel exclusion (additive columns are summed).
		expect(rest.bodies.map((b) => b.reports[0].path.match(/mcMEDIA(\w+)\./)[1])).toEqual(['AF', 'PT', 'OF', 'SC', 'AD', 'TF']);
		// A lever without publishers (SEO): nothing to read, no rows.
		const none = plan({ metrics: ['sessions'], dimensions: ['source'], filters: [{ dim: 'channel', op: 'eq', value: 'SEO' }] });
		expect(none.bodies).toHaveLength(1);
		expect(none.assemble([content(['media_key', 'scopehitvisit'], [['GLOBAL', 12513], ['SEARCHENGINE', 1380]])]).main.rows).toEqual([]);
	});

	it('source by week: buckets by position within each lever report', () => {
		const p = plan({ metrics: ['sessions'], dimensions: ['source'], granularity: 'week', period: { from: '2026-11-04', to: '2026-11-12' } });
		expect(p.bodies[0].reports[0]).toMatchObject({ dateScale: 'W', dateRangeSplitPerScale: true, weekStart: 'monday' });
		const { main } = p.assemble([...pubAnswers(['scopehitvisit'], { PT: [['groupon', 90], ['groupon', 17]] }), content(['media_key', 'scopehitvisit'], [['GLOBAL', 999]])]);
		expect(main.rows).toEqual([{ date: '2026-11-02', source: 'groupon', sessions: 90 }, { date: '2026-11-09', source: 'groupon', sessions: 17 }]);
	});

	it('source x page: declared dimension with the dedimension segment', () => {
		const p = plan({ metrics: ['sessions'], dimensions: ['source', 'page'] });
		expect(p.bodies[0].reports[0]).toMatchObject({ dimensions: [{ name: 'source', field: 'publisher_name' }, { name: 'page', field: 'Page' }], segments: [{ name: 'dedimension', type: 'dedimension' }] });
		const { main } = p.assemble([...pubAnswers(['Page', 'scopehitvisit'], { PT: [['groupon', 'page : produit/13337', 12]] }), content(['media_key', 'scopehitvisit'], [['GLOBAL', 12513]])]);
		expect(main.rows).toEqual([{ source: 'groupon', page: 'produit/13337', sessions: 12 }]);
	});
});

// Declared dimensions are matched by desource id (cDESOURCE), whatever the site names them.
describe('declared dimensions: technology, geography, orders', () => {
	const full = siteContext(
		[
			['Langue', 45], ['Région', 41], ['Modèle', 33], ['Écran', 34], ['OS', 31], ['Type de vente', 20], ['Paiement', 21], ['Type de devis', 22], ['Références produits', 10], ['Pays (hit)', 53], ['Pays', 28],
		].map(([name, desource]) => ({ name, desource })),
		[{ id: 2, name: 'Phone' }],
	);
	const fplan = (q) => planQuery(normalizeQuery({ period: SEPT, ...q }), full);

	it('maps each neutral dimension to its desource, the _s (visit start) one first', () => {
		expect(full.dims).toMatchObject({ language: 'Langue', region: 'Région', device_model: 'Modèle', screen_size: 'Écran', os: 'OS', order_type: 'Type de vente', payment: 'Paiement', lead_type: 'Type de devis', product: 'Références produits', country: 'Pays' });
	});

	it('order type: hit-level scope KPIs, rows add up to the site (demo-fr Nov 2026)', () => {
		const p = fplan({ metrics: ['conversions', 'revenue'], dimensions: ['order_type'] });
		const [r] = p.bodies[0].reports;
		expect(r).toMatchObject({ kind: 'rt#dewebsite', dimensions: [{ field: 'Type de vente' }], segments: [{ type: 'dedimension' }] });
		const { main } = p.assemble([
			content(['Type de vente', 'scopehitscartvalid', 'scopehitscartvalidamount'], [['order_type : web_simple', 77, 4806584], ['order_type : web_promo', 33, 2019250], ['order_type : magasin', 29, 1890857]]),
			content(['media_key', 'scopehitscartvalid', 'scopehitscartvalidamount'], [['GLOBAL', 139, 8716691]]),
		]);
		expect(main.rows[0]).toEqual({ order_type: 'web_simple', conversions: 77, revenue: 48065.84 });
		expect(main.totals).toEqual({ conversions: 139, revenue: 87166.91 });
		expect(() => fplan({ metrics: ['conversion_rate'], dimensions: ['order_type'] })).toThrow(/cannot be combined/);
	});
});

// Dimensions below one lever: rt#deincoming on the lever's path (checked on demo-fr, Nov 2026:
// 27 referring domains adding up to the REFERER lever, 375 visits; orderBy and limit honoured).
describe('lever paths: referrers and search engines', () => {
	it('referrer: the REFERER path, no lever column; total = the lever row under the same rule', () => {
		const p = plan({ metrics: ['sessions', 'revenue'], dimensions: ['referrer'], attribution: 6 });
		const [r, t] = p.bodies.map((b) => b.reports[0]);
		expect(r).toMatchObject({ kind: 'rt#deincoming', path: 'mcWEBSITE[?].mcDEINCOMING.mcMEDIARF.mcREFERERDOMAIN', dimensions: [{ field: 'refererdomain_name' }] });
		expect(r.segmentFilterClauses).toEqual([{ field: 'attributionrule', operator: 'IN', value: [6] }]);
		expect(t).toMatchObject({ kind: 'rt#deincoming', dimensions: [{ field: 'media_key' }], segmentFilterClauses: [{ field: 'attributionrule', value: [6] }] });
		expect(t.path).toBeUndefined();
		const { main } = p.assemble([
			content(['refererdomain_name', 'scopehitvisit', 'scopehitscartvalidamount'], [['www.bing.fr', 90, 285759], ['www.referant-0.fr', 20, 0]]),
			content(['media_key', 'scopehitvisit', 'scopehitscartvalidamount'], [['GLOBAL', 12513, 8716691], ['REFERER', 395, 285759], ['NATURAL', 1954, 0]]),
		]);
		expect(main.rows[0]).toEqual({ referrer: 'www.bing.fr', sessions: 90, revenue: 2857.59 });
		expect(main.totals).toEqual({ sessions: 395, revenue: 2857.59 });
	});

	it('top rows sorted and cut server side on a lever path; ratios still sorted here', () => {
		const [r] = plan({ metrics: ['sessions'], dimensions: ['search_keyword'], sort: { by: 'sessions', dir: 'desc' }, limit: 100 }).bodies[0].reports;
		expect(r).toMatchObject({ path: 'mcWEBSITE[?].mcDEINCOMING.mcMEDIASE.mcSEARCHENGINEKEYWORD', orderBy: [{ field: 'scopehitvisit', direction: 'DESC' }], limit: { start: 0, maxEntries: 100 } });
		const ratio = plan({ metrics: ['sessions', 'conversion_rate'], dimensions: ['search_engine'], sort: { by: 'conversion_rate', dir: 'desc' }, limit: 10 }).bodies[0].reports[0];
		expect(ratio.limit).toBeUndefined();
	});

	it('referrer URL: domain and path on the URI path, joined; with referrer as well, both read there', () => {
		const p = plan({ metrics: ['sessions'], dimensions: ['referrer', 'referrer_url'] });
		const [r] = p.bodies[0].reports;
		expect(r.path).toBe('mcWEBSITE[?].mcDEINCOMING.mcMEDIARF.mcREFERERDOMAINURI');
		expect(r.dimensions.map((d) => d.field)).toEqual(['refererdomain_name', 'refererdomainuri_uri']);
		const { main } = p.assemble([
			content(['refererdomain_name', 'refererdomainuri_uri', 'scopehitvisit'], [['www.bing.fr', '/search?q=levis', 60], ['www.bing.fr', '', 12]]),
			content(['media_key', 'scopehitvisit'], [['REFERER', 72]]),
		]);
		expect(main.rows).toEqual([{ referrer: 'www.bing.fr', referrer_url: 'www.bing.fr/search?q=levis', sessions: 60 }, { referrer: 'www.bing.fr', referrer_url: 'www.bing.fr', sessions: 12 }]);
	});

	it('keyword with its engine, by device; refuses a lever with another lever or with channel', () => {
		const [r] = plan({ metrics: ['sessions'], dimensions: ['search_engine', 'search_keyword'] }).bodies[0].reports;
		expect(r.dimensions.map((d) => d.field)).toEqual(['searchengine_name', 'searchenginekeyword_name']);
		const [byDevice] = plan({ metrics: ['sessions'], dimensions: ['search_keyword', 'device'] }).bodies[0].reports;
		expect(byDevice.segments).toEqual([{ type: 'device' }]);
		expect(() => plan({ metrics: ['sessions'], dimensions: ['referrer', 'search_engine'] })).toThrow(/cannot be crossed/);
		expect(() => plan({ metrics: ['sessions'], dimensions: ['channel', 'referrer'] })).toThrow(/already belong to one channel/);
	});
});

// A filter on a dimension the query also returns is applied to the rows: the totals must count
// only what it keeps (drill-down sends these: channel table filtered to one channel).
describe('filters on a returned dimension', () => {
	it('channel alone with a channel filter: totals from a filtered totals report, not GLOBAL', () => {
		const p = plan({ metrics: ['sessions'], dimensions: ['channel'], filters: [{ dim: 'channel', op: 'eq', value: 'SEO' }] });
		expect(p.bodies).toHaveLength(2); // the GLOBAL shortcut is off: a totals report is added
		const { main } = p.assemble([
			content(['media_key', 'scopehitvisit'], [['GLOBAL', 1000], ['SEARCHENGINE', 400], ['SPONSOREDLINK', 600]]),
			content(['media_key', 'scopehitvisit'], [['GLOBAL', 1000], ['SEARCHENGINE', 400], ['SPONSOREDLINK', 600]]),
		]);
		expect(main.rows).toEqual([{ channel: 'SEO', sessions: 400 }]);
		expect(main.totals).toEqual({ sessions: 400 });
	});

	it('summed fallback totals only add the rows the filter keeps', () => {
		// Two cities cannot travel as one segment: one report, rows filtered here, totals summed.
		const p = plan({ metrics: ['sessions'], dimensions: ['city'], filters: [{ dim: 'city', op: 'in', value: ['Paris', 'Lyon'] }] });
		expect(p.bodies).toHaveLength(1);
		const { main } = p.assemble([content(['Ville', 'scopehitvisit'], [['Paris', 10], ['Lyon', 20], ['Marseille', 300]])]);
		expect(main.rows).toEqual([{ city: 'Lyon', sessions: 20 }, { city: 'Paris', sessions: 10 }]);
		expect(main.totals).toEqual({ sessions: 30 });
	});
});
