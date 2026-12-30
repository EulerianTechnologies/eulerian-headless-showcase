import { metricInfo } from '../data/formulas.js';

// Period comparison helpers shared by KPI tiles and tables: relative change, its text and whether
// it is good news (some metrics, like bounce rate, are better when they go down).

/** Relative change from prev to cur, or null when it cannot be computed. */
export function change(cur, prev) {
	if (cur === null || cur === undefined || prev === null || prev === undefined || !prev) return null;
	return (cur - prev) / prev;
}

/** "+12.3%" style text in the skin's percent format, or an en dash when there is no change to show. */
export function deltaText(c, fmt) {
	if (c === null) return '–';
	return (c > 0 ? '+' : '') + fmt.percent(c);
}

/** is-good | is-bad | is-flat, for colouring a change of metric m. */
export function deltaClass(m, c) {
	if (!c) return 'is-flat';
	const good = metricInfo(m)?.lowerIsBetter ? c < 0 : c > 0;
	return good ? 'is-good' : 'is-bad';
}
