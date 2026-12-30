import { METRICS, DIMENSIONS } from './catalog.js';

export class QueryError extends Error {
	constructor(message) {
		super(message);
		this.name = 'QueryError';
	}
}

export const GRANULARITIES = ['day', 'week', 'month', 'none'];
export const FILTER_OPS = ['eq', 'neq', 'in', 'nin'];
export const MAX_DIMENSIONS = 2;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function checkPeriod(p, name) {
	if (!p || !ISO_DATE.test(p.from) || !ISO_DATE.test(p.to) || p.from > p.to) {
		throw new QueryError(`${name} must be { from, to } with YYYY-MM-DD dates and from <= to`);
	}
	return { from: p.from, to: p.to };
}

/**
 * Validates a neutral query and fills defaults. Every source calls this first, so all
 * sources see the same canonical query (and the live cache can key on it).
 * A 'date' entry in dimensions is folded into granularity: time is always the first column.
 */
export function normalizeQuery(q) {
	if (!q || typeof q !== 'object') throw new QueryError('Query must be an object');

	const metrics = [...(q.metrics ?? [])];
	if (!metrics.length) throw new QueryError('At least one metric is required');
	for (const m of metrics) if (!METRICS[m]) throw new QueryError(`Unknown metric: ${m}`);

	let granularity = q.granularity ?? 'none';
	if (!GRANULARITIES.includes(granularity)) throw new QueryError(`Unknown granularity: ${granularity}`);

	const dimensions = [];
	for (const d of q.dimensions ?? []) {
		if (!DIMENSIONS[d]) throw new QueryError(`Unknown dimension: ${d}`);
		if (d === 'date') {
			if (granularity === 'none') granularity = 'day';
			continue;
		}
		if (!dimensions.includes(d)) dimensions.push(d);
	}
	if (dimensions.length > MAX_DIMENSIONS) throw new QueryError(`At most ${MAX_DIMENSIONS} dimensions in v1`);

	const filters = (q.filters ?? []).map((f) => {
		if (!DIMENSIONS[f.dim]) throw new QueryError(`Unknown filter dimension: ${f.dim}`);
		if (!FILTER_OPS.includes(f.op)) throw new QueryError(`Unknown filter op: ${f.op}`);
		const list = f.op === 'in' || f.op === 'nin';
		if (list !== Array.isArray(f.value)) throw new QueryError(`Filter ${f.op} on ${f.dim} needs ${list ? 'an array' : 'a single value'}`);
		// scope 'visit' on a page-level dimension: keep whole visits that saw (eq, in) or never saw
		// (neq, nin) the value, and count them like any visit ("visits that saw the cart").
		if (f.scope !== undefined) {
			if (f.scope !== 'visit' || DIMENSIONS[f.dim].level !== 'hit') throw new QueryError(`Filter scope "${f.scope}" is only for page-level dimensions (scope: visit)`);
			return { dim: f.dim, op: f.op, value: list ? [...f.value] : f.value, scope: 'visit' };
		}
		return { dim: f.dim, op: f.op, value: list ? [...f.value] : f.value };
	});

	const columns = [...(granularity !== 'none' ? ['date'] : []), ...dimensions, ...metrics];
	const sort = q.sort
		? { by: q.sort.by, dir: q.sort.dir === 'asc' ? 'asc' : 'desc' }
		: granularity !== 'none'
			? { by: 'date', dir: 'asc' }
			: { by: metrics[0], dir: 'desc' };
	if (!columns.includes(sort.by)) throw new QueryError(`Cannot sort by ${sort.by}: not a result column`);

	const limit = q.limit ?? null;
	if (limit !== null && !(Number.isInteger(limit) && limit > 0)) throw new QueryError('limit must be a positive integer');

	// Attribution rule id (Eulerian attributionrule); null = the site's default rule. Only
	// marketing dimensions depend on it: totals and other dimensions are the same under every rule.
	const attribution = q.attribution ?? null;
	if (attribution !== null && !(Number.isInteger(attribution) && attribution >= 0)) throw new QueryError('attribution must be a rule id (integer >= 0)');

	return {
		metrics,
		dimensions,
		filters,
		period: checkPeriod(q.period, 'period'),
		compare: q.compare ? checkPeriod(q.compare, 'compare') : null,
		granularity,
		sort,
		limit,
		attribution,
	};
}
