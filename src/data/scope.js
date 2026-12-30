import { METRICS, DIMENSIONS } from './catalog.js';
import { QueryError } from './query.js';

// Eulerian rules, shared by the demo source and the live translation (M6). Data comes from two
// contexts:
//
// 1. The page report: page views, visits, bounce rate, time on page, entrances and exits, by page
//    or site-wide, by day, week or month, filterable by device only. It returns at most 50 rows
//    and no total row: a table asks once with the page dimension (top rows) and once without it
//    (the total), which widgets already do.
//
// 2. Dimension queries: every other KPI, crossable with every dimension, without bounces or
//    duration. Each KPI is counted at a scope: hit (each matching hit), visit (once per visit),
//    dvisitor (once per visitor and day) or visitor (once per visitor and calendar month). The
//    mode follows from the levels of the query's dimensions and filters:
//      visit  only visit-level dimensions, or none: totals per visit attribute
//      hit    a page-level dimension: sessions = visits with a matching hit (scopehit...)
//      entry  landing_page: visit-scope KPIs, attributed to the first page (scopevisit...)
//    Pages and landing pages cannot be crossed in one query.

export const PAGE_REPORT = Object.freeze({
	/** Metrics only the page report provides. */
	only: ['bounce_rate', 'avg_time_on_page', 'entrances', 'exits'],
	/** Metrics it also returns, so a page table needs one call. */
	metrics: ['pageviews', 'sessions', 'bounce_rate', 'avg_time_on_page', 'entrances', 'exits'],
	dimensions: ['page'],
	filters: ['device', 'page'],
	maxRows: 50,
});

/** Dimension-query modes in which each metric exists. */
const MODES = {
	sessions: ['visit', 'hit', 'entry'],
	pageviews: ['visit', 'hit'],
	users: ['visit', 'hit', 'entry'],
	daily_users: ['visit', 'hit', 'entry'],
	pages_per_session: ['visit'],
	conversions: ['visit', 'hit'],
	revenue: ['visit', 'hit'],
	conversion_rate: ['visit'],
	avg_order_value: ['visit', 'hit'],
	leads: ['visit', 'hit'],
	lead_revenue: ['visit', 'hit'],
};

/** Counts that add up across rows, per mode. Visitors never do: one visitor spans several rows. */
const ADDITIVE = {
	sessions: ['visit', 'entry'], // by page, one visit counts on every page it saw
	pageviews: ['visit', 'hit', 'page'],
	conversions: ['visit', 'hit'],
	revenue: ['visit', 'hit'],
	leads: ['visit', 'hit'],
	lead_revenue: ['visit', 'hit'],
	entrances: ['page'],
	exits: ['page'],
};

const describe = (q) => [...q.dimensions, ...q.filters.map((f) => `filter ${f.dim}`)].join(', ');

/** Page report, or the dimension-query mode from the levels of the dimensions and filters. */
export function queryMode(q) {
	if (q.metrics.some((m) => PAGE_REPORT.only.includes(m))) return 'page';
	// A visit-scoped filter keeps or drops whole visits: it counts as a visit-level condition.
	const levels = new Set([...q.dimensions.map((d) => DIMENSIONS[d].level), ...q.filters.map((f) => (f.scope === 'visit' ? 'visit' : DIMENSIONS[f.dim].level))]);
	if (levels.has('hit') && levels.has('entry')) throw new QueryError('Pages and landing pages cannot be crossed in one query');
	if (levels.has('hit')) return 'hit';
	if (levels.has('entry')) return 'entry';
	return 'visit';
}

/** Throws a QueryError naming what the query asks that no Eulerian context can answer. */
export function checkScope(q) {
	const mode = queryMode(q);
	if (mode === 'page') {
		const extra = [
			...q.metrics.filter((m) => !PAGE_REPORT.metrics.includes(m)),
			...q.dimensions.filter((d) => !PAGE_REPORT.dimensions.includes(d)),
			...q.filters.filter((f) => f.scope === 'visit' || !PAGE_REPORT.filters.includes(f.dim)).map((f) => `filter ${f.dim}${f.scope ? ' (visits)' : ''}`),
		];
		if (extra.length) {
			const only = q.metrics.filter((m) => PAGE_REPORT.only.includes(m)).join(', ');
			throw new QueryError(`${only} come from the page report (by page, filtered by device at most): cannot add [${extra.join(', ')}]`);
		}
		return mode;
	}
	for (const m of q.metrics) {
		if (!MODES[m].includes(mode)) throw new QueryError(`${m} cannot be combined with [${describe(q)}]`);
	}
	return mode;
}

/**
 * Whether rows of `m` add up to the total for this query (drives "Others" slices and % of total).
 * A query mixing contexts is split (split.js): judge `m` by the half that answers it.
 */
export function isAdditive(m, q) {
	if (!METRICS[m] || !q) return false;
	const half = PAGE_REPORT.only.includes(m) ? q.metrics.filter((x) => PAGE_REPORT.only.includes(x)) : q.metrics.filter((x) => !PAGE_REPORT.only.includes(x));
	return (ADDITIVE[m] ?? []).includes(queryMode({ ...q, metrics: half }));
}
