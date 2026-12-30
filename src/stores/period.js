import { defineStore } from 'pinia';

// Bounds of the demo vault (generator: 90 days ending 2026-09-30).
export const DATA_BOUNDS = Object.freeze({ min: '2026-07-03', max: '2026-09-30' });

const DAY = 86400000;
const toMs = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const toIso = (ms) => new Date(ms).toISOString().slice(0, 10);

export function addDays(iso, n) {
	return toIso(toMs(iso) + n * DAY);
}

export function daysBetween(from, to) {
	return Math.round((toMs(to) - toMs(from)) / DAY) + 1;
}

/**
 * Live bounds: up to yesterday (Eulerian never has the current day in Dimension Explorer data),
 * back 15 months (the longest monthly split the API accepts).
 */
export function liveBounds(today = new Date()) {
	const y = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
	const max = addDays(y.toISOString().slice(0, 10), -1);
	return { min: addDays(max, -455), max };
}

/** The period of the same length that ends the day before `period` starts. */
export function previousPeriod(period) {
	const n = daysBetween(period.from, period.to);
	return { from: addDays(period.from, -n), to: addDays(period.from, -1) };
}

/** Preset ranges relative to the last day with data. */
export function presetPeriod(preset, max = DATA_BOUNDS.max) {
	const firstOfMonth = `${max.slice(0, 7)}-01`;
	switch (preset) {
		case 'last7':
			return { from: addDays(max, -6), to: max };
		case 'last28':
			return { from: addDays(max, -27), to: max };
		case 'last30':
			return { from: addDays(max, -29), to: max };
		case 'last90':
			return { from: addDays(max, -89), to: max };
		case 'thisMonth':
			return { from: firstOfMonth, to: max };
		case 'lastMonth': {
			const end = addDays(firstOfMonth, -1);
			return { from: `${end.slice(0, 7)}-01`, to: end };
		}
		default:
			return null;
	}
}

// One shared period for every skin: this is what makes all heads show the same numbers.
export const usePeriodStore = defineStore('period', {
	state: () => ({
		bounds: DATA_BOUNDS, // demo vault, or liveBounds() once a live source is active
		preset: 'thisMonth',
		period: presetPeriod('thisMonth'),
		compareOn: false,
	}),
	getters: {
		compare: (s) => (s.compareOn ? previousPeriod(s.period) : null),
	},
	actions: {
		/** New data bounds (demo or live): presets are recomputed against the new last day. */
		setBounds(bounds) {
			this.bounds = bounds;
			this.period = presetPeriod(this.preset === 'custom' ? 'thisMonth' : this.preset, bounds.max);
			if (this.preset === 'custom') this.preset = 'thisMonth';
		},
		setPreset(preset) {
			const p = presetPeriod(preset, this.bounds.max);
			if (!p) return;
			this.preset = preset;
			this.period = p;
		},
		setCustom(period) {
			if (!period.from || !period.to || period.from > period.to) return;
			this.preset = 'custom';
			this.period = { from: period.from, to: period.to };
		},
	},
});
