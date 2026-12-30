// Open funnel (widget `FunnelChart`): each step is a value of one dimension (page groups by default),
// counted as the visits that viewed it; an optional last step is a metric (orders). Steps are
// counted independently: a visit is not followed from one step to the next, so a step can even
// count more than the one before it. Ratios are "this step ÷ that step", not conversion rates.

export const MAX_FUNNEL_STEPS = 6;
export const MIN_FUNNEL_STEPS = 2;

/**
 * The steps of one answer, in the widget's order.
 * @param {object} w            the widget (dimension, steps, metric, final)
 * @param {object} stepsResult  answer of the step query (rows by dimension value)
 * @param {object} [finalResult] answer of the final metric query
 * @param {'main'|'compare'} [which]  the current period, or the previous one
 * @returns {Array<{ key: string, kind: 'value'|'metric', count: number|null, ofFirst: number|null, ofPrevious: number|null }>}
 */
export function funnelSteps(w, stepsResult, finalResult, which = 'main') {
	const metric = w.metric ?? 'sessions';
	const set = (r) => (r ? (which === 'compare' ? r.compare : r) : null);
	const rows = set(stepsResult)?.rows ?? [];
	const counts = w.steps.map((v) => ({ key: v, kind: 'value', count: rows.find((r) => String(r[w.dimension]) === String(v))?.[metric] ?? 0 }));
	if (w.final) counts.push({ key: w.final, kind: 'metric', count: set(finalResult)?.totals?.[w.final] ?? null });
	const ratio = (a, b) => (a === null || !b ? null : a / b);
	const first = counts[0]?.count ?? null;
	return counts.map((s, i) => ({ ...s, ofFirst: i === 0 ? null : ratio(s.count, first), ofPrevious: i === 0 ? null : ratio(s.count, counts[i - 1].count) }));
}

/** Bar widths in percent of the largest step (an open funnel's first step is not always the largest). */
export function barWidths(stepsList) {
	const max = Math.max(0, ...stepsList.flat().map((s) => s.count ?? 0));
	return (s) => (max && s.count ? Math.max(0.5, (s.count / max) * 100) : 0);
}
