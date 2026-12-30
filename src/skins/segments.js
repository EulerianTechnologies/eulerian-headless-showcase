// Display helpers for segments, shared by the segment bar and the widgets.

/** The segment's name; "all visits" takes the skin's wording. */
export function segmentName(segment, ui) {
	return segment.name ?? ui.segmentAll;
}

/** "Device is Mobile and Channel is SEO, SEA", with the skin's labels and value names. */
export function segmentSummary(segment, skin) {
	if (!segment.conditions.length) return skin.ui.segmentAll;
	return segment.conditions
		.map((c) => `${skin.label(c.dim)} ${c.op === 'isNot' ? skin.ui.segmentIsNot : skin.ui.segmentIs} ${c.values.map((v) => skin.value(c.dim, v)).join(', ')}`)
		.join(` ${skin.ui.segmentAnd} `);
}
