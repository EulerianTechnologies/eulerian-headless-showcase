import { demoSource } from './demoSource.js';
import { splitQuery, mergeResults, checkQuery } from './split.js';

// The one data entry point for skins and components: query(neutralQuery) → result.
// Components never know which source answers. The live source (M6) is swapped in
// with setSource() after a successful credential check; logout restores the demo.
let active = demoSource;

export function setSource(source) {
	active = source ?? demoSource;
}

export function activeSource() {
	return active;
}

/** Runs a query; one mixing the page report with dimension KPIs becomes two, merged (split.js). */
export async function query(neutralQuery) {
	const parts = splitQuery(neutralQuery);
	if (parts.length === 1) return active.query(neutralQuery);
	const source = active;
	return mergeResults(neutralQuery, await Promise.all(parts.map((p) => source.query(p))));
}

/**
 * True when the query is valid for the data model (scope rules: page report limits...) and the
 * active source can answer it. Sources without their own check accept every valid query.
 */
export function supports(neutralQuery) {
	try {
		checkQuery(neutralQuery);
		if (!active.supports) return true;
		return splitQuery(neutralQuery).every((p) => active.supports(p));
	} catch {
		return false; // invalid query (unknown id...)
	}
}

/**
 * Session log: always synthetic in v1, in both modes (HANDOFF locked decision). The live source
 * has no session feed, so this falls back to the demo files.
 */
export function sessionLog() {
	return active.sessions ? active : demoSource;
}
