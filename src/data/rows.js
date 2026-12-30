// Helpers shared by every source: time buckets and row sorting.

const DAY = 86400000;
const toMs = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const toIso = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Bucket label: the day itself, the Monday of its ISO week, or the first of its month. */
export function bucketOf(date, granularity) {
	if (granularity === 'week') {
		const ms = toMs(date);
		const weekday = (new Date(ms).getUTCDay() + 6) % 7; // Monday = 0
		return toIso(ms - weekday * DAY);
	}
	if (granularity === 'month') return `${date.slice(0, 7)}-01`;
	return date;
}

/** Every bucket label of a period, in order (weeks and months clipped to the period). */
export function bucketsIn(period, granularity) {
	const out = [];
	for (let ms = toMs(period.from); ms <= toMs(period.to); ms += DAY) {
		const b = bucketOf(toIso(ms), granularity);
		if (out[out.length - 1] !== b) out.push(b);
	}
	return out;
}

export function daysIn(period) {
	return Math.round((toMs(period.to) - toMs(period.from)) / DAY) + 1;
}

/** Sorts in place; nulls (untracked campaign, undefined ratios) always sink to the bottom. */
export function sortRows(rows, { by, dir }) {
	const sign = dir === 'asc' ? 1 : -1;
	return rows.sort((a, b) => {
		const x = a[by];
		const y = b[by];
		if (x === null || x === undefined) return y === null || y === undefined ? 0 : 1;
		if (y === null || y === undefined) return -1;
		return (x < y ? -1 : x > y ? 1 : 0) * sign;
	});
}
