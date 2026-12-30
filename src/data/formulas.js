import { METRICS } from './catalog.js';
import { QueryError, normalizeQuery } from './query.js';
import { sortRows } from './rows.js';

// Formulas: a metric id "a/b" is a ÷ b, computed after the query from the two metrics' values
// ("a/b%" shows the ratio as a percentage). The ids describe themselves, so a formula travels in
// queries, skin files and shared links without any registry. Sources never see them: query() in
// source.js asks for a and b, then adds the ratio to every row, total and comparison.

const FORMULA = /^([a-z_]+)\/([a-z_]+)(%?)$/;

/** { num, den, percent } for a formula id, or null for anything else. */
export function parseFormula(id) {
	const m = typeof id === 'string' ? FORMULA.exec(id) : null;
	if (!m || !METRICS[m[1]] || !METRICS[m[2]]) return null;
	return { num: m[1], den: m[2], percent: m[3] === '%' };
}

export const isFormula = (id) => parseFormula(id) !== null;

export function formulaId(num, den, percent = false) {
	return `${num}/${den}${percent ? '%' : ''}`;
}

/**
 * Catalog entry of any metric id, formulas included: { label, format, lowerIsBetter }. A ratio of
 * money to a count is money (revenue per user); "%" shows a percentage; anything else a decimal.
 */
export function metricInfo(id) {
	if (METRICS[id]) return METRICS[id];
	const f = parseFormula(id);
	if (!f) return null;
	const money = METRICS[f.num].format === 'currency' && METRICS[f.den].format !== 'currency';
	return {
		label: `${METRICS[f.num].label} ÷ ${METRICS[f.den].label}`,
		format: f.percent ? 'percent' : money ? 'currency' : 'decimal',
		lowerIsBetter: false,
	};
}

/**
 * Splits a query with formulas into the plain query the sources answer, and a function that adds
 * the ratios to its result. Returns null when the query has no formula. A sort on a formula (and
 * its limit) is applied after the ratios exist.
 */
export function expandFormulas(neutralQuery) {
	const metrics = neutralQuery?.metrics ?? [];
	if (!metrics.some((m) => typeof m === 'string' && m.includes('/'))) return null;
	const formulas = metrics.filter((m) => m.includes('/')).map((m) => {
		const f = parseFormula(m);
		if (!f) throw new QueryError(`Unknown formula: ${m}`);
		return { id: m, ...f };
	});
	const plain = [...new Set([...metrics.filter((m) => !m.includes('/')), ...formulas.flatMap((f) => [f.num, f.den])])];
	// The sort the caller meant (default: time, or the first metric) decides where sorting happens.
	const timed = (neutralQuery.granularity && neutralQuery.granularity !== 'none') || (neutralQuery.dimensions ?? []).includes('date');
	const sort = neutralQuery.sort ?? (timed ? { by: 'date', dir: 'asc' } : { by: metrics[0], dir: 'desc' });
	const late = sort.by.includes('/');
	const inner = { ...neutralQuery, metrics: plain, sort: late ? undefined : sort, limit: late ? undefined : neutralQuery.limit };

	const ratio = (n, d) => (n === null || n === undefined || !d ? null : n / d);
	const addRatios = (o) => {
		for (const f of formulas) o[f.id] = ratio(o[f.num], o[f.den]);
		return o;
	};
	const finishSet = (set) => {
		let rows = set.rows.map((r) => addRatios({ ...r }));
		if (late) rows = sortRows(rows, sort).slice(0, neutralQuery.limit ?? Infinity);
		return { ...set, rows, totals: addRatios({ ...set.totals }) };
	};
	const query = normalizeQuery(inner);
	return {
		query: inner,
		finish(result) {
			const main = finishSet(result);
			const out = {
				...result,
				rows: main.rows,
				totals: main.totals,
				columns: [...result.columns.filter((c) => c.kind === 'dimension'), ...metrics.map((id) => ({ id, kind: 'metric' }))],
				// The caller's query, with its formulas: widgets match results on it.
				meta: { ...result.meta, query: { ...query, metrics: [...metrics], sort, limit: neutralQuery.limit ?? null } },
			};
			if (result.compare) out.compare = finishSet(result.compare);
			return out;
		},
	};
}
