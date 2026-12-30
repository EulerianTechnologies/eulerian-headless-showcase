import { demoSource } from './demoSource.js';
import { splitQuery, mergeResults, checkQuery } from './split.js';
import { expandFormulas } from './formulas.js';

// The one data entry point for skins and components: query(neutralQuery) → result.
// Components never know which source answers. The live source (M6) is swapped in
// with setSource() after a successful credential check; logout restores the demo.
let active = demoSource;

export function setSource(source) {
	// The previous live source stops sending (its queue holds the old token): logout, site switch.
	if (active !== source && active !== demoSource) active?.dispose?.();
	active = source ?? demoSource;
}

export function activeSource() {
	return active;
}

/**
 * Runs a query. Formulas (metric ids "a/b") are computed from their two metrics after the plain
 * query returns (formulas.js); one mixing the page report with dimension KPIs becomes two, merged.
 */
export async function query(neutralQuery) {
	const formulas = expandFormulas(neutralQuery);
	if (formulas) return formulas.finish(await plainQuery(formulas.query));
	return plainQuery(neutralQuery);
}

async function plainQuery(neutralQuery) {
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
		const plain = expandFormulas(neutralQuery)?.query ?? neutralQuery;
		checkQuery(plain);
		if (!active.supports) return true;
		return splitQuery(plain).every((p) => active.supports(p));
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
