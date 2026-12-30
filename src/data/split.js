import { normalizeQuery } from './query.js';
import { checkScope, PAGE_REPORT } from './scope.js';
import { expandFormulas } from './formulas.js';

// A widget may ask for page-report metrics (bounce rate, time on page, entrances, exits) next to
// dimension KPIs (users, sales...), as in a KPI strip or a page table. Eulerian answers those from
// two contexts, so such a query is split in two, each half answered on its own, and the results
// merged on their common dimensions. Works the same for every source.

/** One query, or two when it mixes page-report-only metrics with other metrics. */
export function splitQuery(neutralQuery) {
	const q = normalizeQuery(neutralQuery);
	const page = q.metrics.filter((m) => PAGE_REPORT.only.includes(m));
	const rest = q.metrics.filter((m) => !PAGE_REPORT.only.includes(m));
	// Page views and visits are in the page report too: a query it fully covers stays whole.
	if (!page.length || !rest.length || q.metrics.every((m) => PAGE_REPORT.metrics.includes(m))) return [neutralQuery];
	// Sort and limit stay with the half that holds the sort column; a dimension sort applies to both.
	const part = (metrics) => {
		const owns = metrics.includes(q.sort.by) || !q.metrics.includes(q.sort.by);
		return { ...neutralQuery, metrics, sort: owns ? q.sort : undefined, limit: owns ? q.limit ?? undefined : undefined };
	};
	return [part(page), part(rest)];
}

/** Throws the first QueryError of any half (build-time skin validation, FreeformTable greying). */
export function checkQuery(neutralQuery) {
	const plain = expandFormulas(neutralQuery)?.query ?? neutralQuery;
	for (const part of splitQuery(plain)) checkScope(normalizeQuery(part));
}

/** Merges the halves' results: rows follow the half that owns the sort, keyed on the dimensions. */
export function mergeResults(neutralQuery, results) {
	const q = normalizeQuery(neutralQuery);
	const dims = [...(q.granularity !== 'none' ? ['date'] : []), ...q.dimensions];
	const keyOf = (r) => dims.map((d) => String(r[d])).join('\u001f');
	const base = results.find((r) => r.meta.query.metrics.includes(q.sort.by)) ?? results[0];
	const mergeSet = (pick) => {
		const lookups = results.map((r) => new Map(pick(r).rows.map((row) => [keyOf(row), row])));
		const rows = pick(base).rows.map((row) => {
			const out = Object.fromEntries(dims.map((d) => [d, row[d]]));
			results.forEach((r, i) => {
				const match = lookups[i].get(keyOf(row));
				for (const m of r.meta.query.metrics) out[m] = match?.[m] ?? null;
			});
			// Keep the requested column order.
			return Object.fromEntries([...dims, ...q.metrics].map((c) => [c, out[c]]));
		});
		const owner = (m) => results.find((r) => r.meta.query.metrics.includes(m));
		const totals = Object.fromEntries(q.metrics.map((m) => [m, pick(owner(m)).totals[m]]));
		return { rows, totals };
	};
	const main = mergeSet((r) => r);
	// Live halves each carry the report bodies they sent; demo halves send nothing (null).
	const requests = results.flatMap((r) => r.meta.request ?? []);
	// Each part's roles, with the metrics that part answers (the split shows in the explanations).
	const roles = results.flatMap((r) => (r.meta.request ?? []).map((_, i) => ({ ...(r.meta.roles?.[i] ?? {}), metrics: r.meta.query.metrics })));
	const merged = {
		columns: [...dims.map((id) => ({ id, kind: 'dimension' })), ...q.metrics.map((id) => ({ id, kind: 'metric' }))],
		rows: main.rows,
		totals: main.totals,
		meta: { source: base.meta.source, query: q, request: requests.length ? requests : null, roles, scope: 'split', parts: results.map((r) => r.meta) },
	};
	if (q.compare) merged.compare = mergeSet((r) => r.compare);
	return merged;
}
