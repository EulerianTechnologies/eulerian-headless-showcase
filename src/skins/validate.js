import { METRICS, DIMENSIONS } from '../data/catalog.js';
import { checkQuery } from '../data/split.js';
import { WIDGETS } from '../components/registry.js';
import { widgetQuery } from './widgetQuery.js';
import { navLeaves } from './loader.js';
import { CHARTS, initialChoice, builderWidget } from './queryBuilder.js';
import { parseFormula } from '../data/formulas.js';
import { ICONS } from '../components/icons.js';
import { MAX_FUNNEL_STEPS } from './funnel.js';

const CHART_HEIGHTS = [200, 240, 280, 320, 360];

// Build/test-time only: never imported by the app, so it does not ship to the browser.

/**
 * Checks a skin against the catalog, the widget registry and the demo tables. Returns a list of
 * problems (empty when valid). Run by the tests for every skin, so a typo fails CI, not the demo.
 */
export function validateSkin(skin) {
	const problems = [];
	const where = (s, i) => `${skin.id}: screen ${s} widget ${i + 1}`;
	if (!skin.id || !skin.label) problems.push(`${skin.id ?? '?'}: id and label are required`);
	// Public labels never name a product: "Style #N" (the vendor mapping is kept out of the repo).
	if (skin.label && !/^Style #\d+$/.test(skin.label)) problems.push(`${skin.id}: label must be "Style #N"`);
	for (const n of [...skin.nav, ...skin.nav.flatMap((g) => g.children ?? [])]) {
		if (n.icon && !ICONS[n.icon]) problems.push(`${skin.id}: nav "${n.label}" uses unknown icon ${n.icon} (see src/components/icons.js)`);
	}
	if (!skin.screens.overview) problems.push(`${skin.id}: an "overview" screen is required (the all heads grid shows it)`);
	for (const leaf of navLeaves(skin)) {
		if (!skin.screens[leaf.screen]) problems.push(`${skin.id}: nav "${leaf.label}" points to missing screen ${leaf.screen}`);
	}
	for (const id of Object.keys(skin.labels)) {
		if (!METRICS[id] && !DIMENSIONS[id]) problems.push(`${skin.id}: label for unknown id ${id}`);
	}
	for (const [dim, map] of Object.entries(skin.values)) {
		if (!DIMENSIONS[dim]) problems.push(`${skin.id}: values for unknown dimension ${dim}`);
		// Relabelling must stay one-to-one, or two rows would show the same name with different numbers.
		const shown = Object.values(map);
		if (new Set(shown).size !== shown.length) problems.push(`${skin.id}: values.${dim} maps two values to the same label`);
	}
	for (const s of Object.values(skin.screens)) {
		s.widgets.forEach((w, i) => {
			if (!WIDGETS[w.component]) return problems.push(`${where(s.id, i)}: unknown component ${w.component}`);
			// Chart heights map to fixed CSS classes (ehs-chart--h*, skin-base.css): any other value renders 0px tall.
			if (w.height !== undefined && !CHART_HEIGHTS.includes(w.height)) {
				problems.push(`${where(s.id, i)}: height ${w.height} must be one of ${CHART_HEIGHTS.join(', ')}`);
			}
			for (const d of w.rail?.dimensions ?? []) if (!DIMENSIONS[d]) problems.push(`${where(s.id, i)}: rail has unknown dimension ${d}`);
			// Drill path: each level must be a query the data layer accepts, filtered by every level
			// above it (the clicked value does not matter for the check).
			if (w.drill) {
				if ((w.dimensions?.length ?? 0) !== 1) problems.push(`${where(s.id, i)}: drill needs a table with exactly one dimension`);
				else {
					const path = [w.dimensions[0], ...w.drill];
					if (new Set(path).size !== path.length) problems.push(`${where(s.id, i)}: drill repeats a dimension`);
					path.slice(1).forEach((d, k) => {
						if (!DIMENSIONS[d]) return problems.push(`${where(s.id, i)}: drill has unknown dimension ${d}`);
						const filters = [...(w.filters ?? []), ...path.slice(0, k + 1).map((p) => ({ dim: p, op: 'eq', value: '' }))];
						for (const q of widgetQuery({ ...w, dimensions: [d], filters }, { period: { from: '2026-09-01', to: '2026-09-30' }, compare: null })) {
							try {
								checkQuery(q);
							} catch (e) {
								problems.push(`${where(s.id, i)} (${w.component}): drill ${d}: ${e.message}`);
							}
						}
					});
				}
			}
			// Every secondary dimension offered must give a query the data layer accepts with the
			// table's metrics, or the picker would offer a dead option.
			if (w.secondary && (w.dimensions?.length ?? 0) !== 1) problems.push(`${where(s.id, i)}: secondary needs a table with exactly one dimension`);
			for (const d of w.secondary ?? []) {
				if (!DIMENSIONS[d]) {
					problems.push(`${where(s.id, i)}: secondary has unknown dimension ${d}`);
					continue;
				}
				for (const q of widgetQuery({ ...w, dimensions: [w.dimensions[0], d] }, { period: { from: '2026-09-01', to: '2026-09-30' }, compare: null })) {
					try {
						checkQuery(q);
					} catch (e) {
						problems.push(`${where(s.id, i)} (${w.component}): secondary ${d}: ${e.message}`);
					}
				}
			}
			for (const m of w.rail?.metrics ?? []) if (!METRICS[m]) problems.push(`${where(s.id, i)}: rail has unknown metric ${m}`);
			// Query builder: known options, and a first question the data layer can answer.
			if (w.component === 'FunnelChart') {
				if (!DIMENSIONS[w.dimension] || w.dimension === 'date') problems.push(`${where(s.id, i)}: FunnelChart needs a dimension`);
				if (!Array.isArray(w.steps) || w.steps.length < 2 || w.steps.length > MAX_FUNNEL_STEPS || !w.steps.every((x) => typeof x === 'string' && x))
					problems.push(`${where(s.id, i)}: FunnelChart needs 2 to ${MAX_FUNNEL_STEPS} steps (dimension values)`);
				for (const m of [w.metric, w.final].filter(Boolean)) if (!METRICS[m]) problems.push(`${where(s.id, i)}: FunnelChart has unknown metric ${m}`);
				for (const m of w.finals ?? []) if (!METRICS[m]) problems.push(`${where(s.id, i)}: FunnelChart has unknown final step ${m}`);
			}
			if (w.component === 'QueryBuilder') {
				if (!w.metrics?.length) problems.push(`${where(s.id, i)}: QueryBuilder needs metrics`);
				for (const m of w.metrics ?? []) if (!METRICS[m] && !parseFormula(m)) problems.push(`${where(s.id, i)}: QueryBuilder has unknown metric ${m}`);
				for (const d of w.dimensions ?? []) if (!DIMENSIONS[d] || d === 'date') problems.push(`${where(s.id, i)}: QueryBuilder has unknown dimension ${d}`);
				for (const c of w.charts ?? []) if (!CHARTS.includes(c)) problems.push(`${where(s.id, i)}: QueryBuilder has unknown chart ${c}`);
				if (w.metrics?.length) {
					const start = initialChoice(w);
					for (const m of start.metrics) if (!w.metrics.includes(m)) problems.push(`${where(s.id, i)}: start metric ${m} is not offered`);
					if (start.breakdown && !(w.dimensions ?? []).includes(start.breakdown)) problems.push(`${where(s.id, i)}: start breakdown ${start.breakdown} is not offered`);
					for (const q of widgetQuery(builderWidget(w, start), { period: { from: '2026-09-01', to: '2026-09-30' }, compare: null })) {
						try {
							checkQuery(q);
						} catch (e) {
							problems.push(`${where(s.id, i)} (QueryBuilder start): ${e.message}`);
						}
					}
				}
			}
			for (const q of widgetQuery(w, { period: { from: '2026-09-01', to: '2026-09-30' }, compare: null })) {
				try {
					checkQuery(q);
				} catch (e) {
					problems.push(`${where(s.id, i)} (${w.component}): ${e.message}`);
				}
			}
		});
	}
	return problems;
}

