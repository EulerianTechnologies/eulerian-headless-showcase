import { defineStore } from 'pinia';

// Segments: named sets of visit conditions ("Device is mobile AND Channel is SEO"), shared by
// every skin and screen like the period, so all heads show the same subsets. Memory only: they
// last for the session and are cleared at logout.
//
// Picking one segment filters every widget; picking two or more compares them side by side
// (widgets that can show a comparison draw one line, series or bar per segment).

/**
 * Dimensions a segment condition may use: visit-level ones the demo data holds, and pages (a page
 * condition keeps visits that saw, or never saw, the page: see PAGE_DIMENSIONS).
 */
export const SEGMENT_DIMENSIONS = Object.freeze(['channel', 'source', 'campaign', 'device', 'browser', 'os', 'country', 'city', 'page_group', 'page']);

/** Page-level dimensions: their conditions read "visited" / "did not visit" and filter whole visits. */
export const PAGE_DIMENSIONS = Object.freeze(['page_group', 'page']);

/** At most this many segments at once: past four, charts and table cells get hard to read. */
export const MAX_SELECTED = 4;

/** The built-in "all visits" entry: no condition, it compares a segment with the whole site. */
export const ALL_ID = 'all';

// Starting examples, editable like any other. Device and channel are the conditions a live site
// can apply most widely (device as a report segment, channel on the channel report).
const PRESETS = [
	{ id: 'p-mobile', name: 'Mobile visits', conditions: [{ dim: 'device', op: 'is', values: ['mobile'] }] },
	{ id: 'p-desktop', name: 'Desktop visits', conditions: [{ dim: 'device', op: 'is', values: ['desktop'] }] },
	{ id: 'p-seo', name: 'Organic search', conditions: [{ dim: 'channel', op: 'is', values: ['SEO'] }] },
	{ id: 'p-sea', name: 'Paid search', conditions: [{ dim: 'channel', op: 'is', values: ['SEA'] }] },
];

const copy = (s) => ({ ...s, conditions: s.conditions.map((c) => ({ ...c, values: [...c.values] })) });

/**
 * Neutral query filters of a segment: one per condition, all of them must hold.
 * "is" with one value is eq, with several in; "is not" is neq or nin.
 */
export function segmentFilters(segment) {
	return (segment?.conditions ?? [])
		.filter((c) => c.values.length)
		.map((c) => {
			const many = c.values.length > 1;
			const op = c.op === 'isNot' ? (many ? 'nin' : 'neq') : many ? 'in' : 'eq';
			const f = { dim: c.dim, op, value: many ? [...c.values] : c.values[0] };
			return PAGE_DIMENSIONS.includes(c.dim) ? { ...f, scope: 'visit' } : f;
		});
}

/** Checks a segment from the builder; returns an error message or null. */
export function segmentError(segment) {
	if (!segment.name?.trim()) return 'Give the segment a name';
	if (!segment.conditions.length) return 'Add at least one condition';
	for (const c of segment.conditions) {
		if (!SEGMENT_DIMENSIONS.includes(c.dim)) return `Unknown dimension: ${c.dim}`;
		if (c.op !== 'is' && c.op !== 'isNot') return `Unknown condition: ${c.op}`;
		if (!c.values.length) return 'Pick at least one value in every condition';
	}
	return null;
}

let nextId = 0;

export const useSegmentsStore = defineStore('segments', {
	state: () => ({
		list: PRESETS.map(copy),
		selected: [], // ids, in the order they were picked: that order gives each its colour
	}),
	getters: {
		/** The picked segments, "all visits" included (as a segment without conditions). */
		chosen: (s) =>
			s.selected.map((id) => (id === ALL_ID ? { id: ALL_ID, name: null, conditions: [] } : s.list.find((x) => x.id === id))).filter(Boolean),
		/** One segment picked: every widget is filtered by it. */
		filtering: (s) => s.selected.length === 1,
		/** Two or more picked: widgets that can, show them side by side. */
		comparing: (s) => s.selected.length > 1,
	},
	actions: {
		/** Adds a new segment (no id) or replaces the one with the same id. Returns its id. */
		save(segment) {
			const err = segmentError(segment);
			if (err) throw new Error(err);
			const clean = copy({ ...segment, name: segment.name.trim() });
			const i = clean.id ? this.list.findIndex((x) => x.id === clean.id) : -1;
			if (i >= 0) this.list.splice(i, 1, clean);
			else {
				clean.id = `s${++nextId}`;
				this.list.push(clean);
			}
			return clean.id;
		},
		remove(id) {
			this.list = this.list.filter((x) => x.id !== id);
			this.selected = this.selected.filter((x) => x !== id);
		},
		/** Picks or unpicks a segment; a pick past the maximum is ignored. */
		toggle(id) {
			if (this.selected.includes(id)) this.selected = this.selected.filter((x) => x !== id);
			else if (this.selected.length < MAX_SELECTED) this.selected = [...this.selected, id];
		},
		clear() {
			this.selected = [];
		},
	},
});
