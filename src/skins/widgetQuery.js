// Turns a widget definition from skin.yml into the neutral queries it needs. Kept separate from
// the components so validation and tests can compute queries without rendering anything.
// Every query carries the shared period, so all skins ask exactly the same questions.

const base = (w, ctx) => ({
	filters: w.filters ?? [],
	period: ctx.period,
	compare: w.compare === false ? null : ctx.compare,
	// Only set when a rule is picked, so default queries stay identical to the demo ones.
	...(ctx.attribution != null ? { attribution: ctx.attribution } : {}),
});

export function widgetQuery(w, ctx) {
	switch (w.component) {
		case 'KpiTile': {
			const qs = [{ ...base(w, ctx), metrics: w.metrics }];
			// Sparklines need the daily series of the same metrics.
			if (w.sparkline) qs.push({ ...base(w, ctx), compare: null, metrics: w.metrics, granularity: w.granularity ?? 'day' });
			return qs;
		}
		case 'TimeSeriesChart':
			return [
				{
					...base(w, ctx),
					metrics: w.metrics,
					dimensions: w.breakdown ? [w.breakdown] : [],
					granularity: w.granularity ?? 'day',
					compare: w.breakdown ? null : base(w, ctx).compare, // compare lines only on plain series
				},
			];
		case 'BreakdownChart':
			return [{ ...base(w, ctx), compare: null, metrics: [w.metric], dimensions: [w.dimension], sort: { by: w.metric, dir: 'desc' } }];
		case 'DataTable':
			return [
				{
					...base(w, ctx),
					metrics: w.metrics,
					dimensions: w.dimensions,
					sort: w.sort ?? { by: w.metrics[0], dir: 'desc' },
					limit: w.limit ?? null,
				},
			];
		case 'FreeformTable': {
			const flat = { ...base(w, ctx), compare: null, metrics: w.metrics, sort: { by: w.metrics[0], dir: 'desc' } };
			if (!w.columns) return [{ ...flat, dimensions: w.rows }];
			// Pivot: cells, row totals, column totals. Separate queries keep users exact (not additive).
			return [
				{ ...flat, dimensions: [w.rows[0], w.columns] },
				{ ...flat, dimensions: [w.rows[0]] },
				{ ...flat, dimensions: [w.columns] },
			];
		}
		case 'FunnelChart': {
			// Open funnel: each step counts the visits that viewed it (one query for every step), so
			// visits are not followed from step to step. The optional last step is a metric (orders).
			const metric = w.metric ?? 'sessions';
			const qs = [
				{
					...base(w, ctx),
					metrics: [metric],
					dimensions: [w.dimension],
					filters: [...(w.filters ?? []), { dim: w.dimension, op: 'in', value: [...w.steps] }],
					sort: { by: metric, dir: 'desc' },
				},
			];
			if (w.final) qs.push({ ...base(w, ctx), metrics: [w.final] });
			return qs;
		}
		default:
			return []; // SessionLog reads the synthetic session files, not the query function
	}
}
