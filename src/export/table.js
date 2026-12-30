// Turns what a widget shows into one flat table for CSV and Excel: dimension values with the
// skin's names, metric values as raw numbers (spreadsheets format them), one row per result row,
// then a total row. Compared segments and the previous period get their own column.

const periodText = (p) => (p ? `${p.from} – ${p.to}` : '');

/**
 * @param {Array<object>} sources  export sources (see registry.js), already unwrapped
 * @param {object} skin            skin context: label(id), value(dim, v), ui
 * @returns {{ columns: string[], rows: Array<Array<string|number|null>> }}
 */
export function exportTable(sources, skin) {
	const tables = sources.filter((s) => s?.kind === 'table');
	if (tables.length) return { columns: tables[0].columns, rows: tables[0].rows };

	const queries = sources.filter((s) => s?.kind === 'query' && s.runs?.length);
	const segmented = queries.some((s) => s.runs.some((r) => r.segment));
	const compared = queries.some((s) => s.runs.some((r) => r.results[0]?.compare));

	// Rows keyed by segment, period and dimension values, so several sources merge into one table.
	const dims = [];
	const metrics = [];
	const rows = new Map();
	const add = (key, base, values) => {
		if (!rows.has(key)) rows.set(key, { ...base, values: {} });
		Object.assign(rows.get(key).values, values);
	};
	for (const src of queries) {
		for (const run of src.runs) {
			const result = run.results[0]; // the widget's main query (sparklines and pivot totals are views of it)
			if (!result) continue;
			const rd = result.columns.filter((c) => c.kind === 'dimension').map((c) => c.id);
			const rm = result.columns.filter((c) => c.kind === 'metric').map((c) => c.id);
			for (const d of rd) if (!dims.includes(d)) dims.push(d);
			for (const m of rm) if (!metrics.includes(m)) metrics.push(m);
			const segment = run.segment ? (run.segment.name ?? skin.ui.segmentAll) : '';
			const sets = [[result, result.meta.query.period], ...(result.compare ? [[result.compare, result.meta.query.compare]] : [])];
			for (const [set, period] of sets) {
				const base = { segment, period: periodText(period) };
				const pick = (row) => Object.fromEntries(rm.map((m) => [m, row[m] ?? null]));
				for (const row of set.rows) {
					const shown = Object.fromEntries(rd.map((d) => [d, d === 'date' ? row[d] : skin.value(d, row[d])]));
					add(JSON.stringify([segment, base.period, rd.map((d) => shown[d])]), { ...base, dims: shown }, pick(row));
				}
				// The total row: the only row of a widget without dimensions (KPI tiles).
				add(JSON.stringify([segment, base.period, 'total']), { ...base, dims: null }, pick(set.totals ?? {}));
			}
		}
	}

	const columns = [
		...(segmented ? [skin.ui.segments] : []),
		...(compared ? [skin.ui.period] : []),
		...dims.map((d) => skin.label(d)),
		...metrics.map((m) => skin.label(m)),
	];
	const out = [];
	for (const r of rows.values()) {
		const dimCells = dims.map((d, i) => (r.dims ? (r.dims[d] ?? '') : i === 0 ? skin.ui.total : ''));
		out.push([
			...(segmented ? [r.segment] : []),
			...(compared ? [r.period] : []),
			...dimCells,
			...metrics.map((m) => r.values[m] ?? null),
		]);
	}
	return { columns, rows: out };
}
