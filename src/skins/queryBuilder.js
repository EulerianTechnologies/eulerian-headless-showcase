// Query builder (widget `QueryBuilder`): the user picks metrics, an optional "group by" dimension,
// a chart type and an interval; the builder turns that choice into one of the regular widgets
// (TimeSeriesChart, BreakdownChart or DataTable) and renders it. Kept apart from the component so
// skin validation can check the default choice without rendering anything.

export const CHARTS = ['line', 'bar', 'table'];
export const INTERVALS = ['day', 'week', 'month'];

/** The builder's starting choice, from the skin options (`start`), filled with defaults. */
export function initialChoice(w) {
	const s = w.start ?? {};
	return {
		metrics: s.metrics ?? [w.metrics[0]],
		breakdown: s.breakdown ?? null,
		chart: s.chart ?? (w.charts ?? CHARTS)[0],
		interval: s.interval ?? 'day',
	};
}

/**
 * Normalises a choice: a breakdown keeps one metric (a series per value of one measure), and a
 * table needs a breakdown (its rows); without one it falls back to a line chart.
 */
export function fixChoice(choice) {
	const c = { ...choice, metrics: [...choice.metrics] };
	if (c.breakdown) c.metrics = c.metrics.slice(0, 1);
	else c.metrics = c.metrics.slice(0, 2);
	if (c.chart === 'table' && !c.breakdown) c.chart = 'line';
	return c;
}

/** The regular widget a choice renders as. */
export function builderWidget(w, choice) {
	const c = fixChoice(choice);
	const common = { bare: true, filters: w.filters ?? [], height: w.height ?? 320 };
	if (c.chart === 'table') {
		return { ...common, component: 'DataTable', dimensions: [c.breakdown], metrics: c.metrics, pageSize: 10, totals: 'top', search: true, percentOfTotal: true };
	}
	if (c.chart === 'bar' && c.breakdown) {
		return { ...common, component: 'BreakdownChart', metric: c.metrics[0], dimension: c.breakdown, type: 'bar', top: w.top ?? 10 };
	}
	return {
		...common,
		component: 'TimeSeriesChart',
		metrics: c.metrics,
		...(c.breakdown ? { breakdown: c.breakdown, top: w.top ?? 5 } : {}),
		type: c.chart === 'bar' ? 'bar' : 'line',
		granularity: c.interval,
		legend: true,
	};
}
