import { PAGE_DIMENSIONS } from '../stores/segments.js';

// Display helpers for segments, shared by the segment bar and the widgets.

/** The condition's verb: "is" / "is not", or "visited" / "did not visit" for pages. */
export function conditionVerb(c, ui) {
	if (PAGE_DIMENSIONS.includes(c.dim)) return c.op === 'isNot' ? ui.segmentNotVisited : ui.segmentVisited;
	return c.op === 'isNot' ? ui.segmentIsNot : ui.segmentIs;
}

/** The segment's name; "all visits" takes the skin's wording. */
export function segmentName(segment, ui) {
	return segment.name ?? ui.segmentAll;
}

/** "Device is Mobile and Channel is SEO, SEA", with the skin's labels and value names. */
export function segmentSummary(segment, skin) {
	if (!segment.conditions.length) return skin.ui.segmentAll;
	return segment.conditions
		.map((c) =>
			PAGE_DIMENSIONS.includes(c.dim)
				? `${conditionVerb(c, skin.ui)} ${skin.label(c.dim)} ${c.values.map((v) => skin.value(c.dim, v)).join(', ')}`
				: `${skin.label(c.dim)} ${conditionVerb(c, skin.ui)} ${c.values.map((v) => skin.value(c.dim, v)).join(', ')}`,
		)
		.join(` ${skin.ui.segmentAnd} `);
}
