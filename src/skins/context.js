import { computed, inject, provide } from 'vue';
import { METRICS, DIMENSIONS } from '../data/catalog.js';
import { createFormatter } from './format.js';
import { metricInfo, parseFormula } from '../data/formulas.js';

const KEY = Symbol('skin');

/**
 * Provides the active skin to every widget below: labels, value relabelling and formats.
 * Components never look at skin ids; they only ask this context how to name and format things.
 */
export function provideSkin(skinRef) {
	const ctx = computed(() => {
		const skin = skinRef.value;
		if (!skin) return null;
		const fmt = createFormatter(skin.formats);
		const label = (id) => {
			// A formula reads with the skin's own metric names: "Revenue ÷ Active users".
			const f = !METRICS[id] && parseFormula(id);
			if (f) return `${label(f.num)} ÷ ${label(f.den)}${f.percent ? ' (%)' : ''}`;
			return skin.labels[id] ?? METRICS[id]?.label ?? DIMENSIONS[id]?.label ?? id;
		};
		const value = (dim, v) => {
			if (dim === 'date') return fmt.date(v);
			if (v === null || v === undefined) return skin.ui.notSet;
			return skin.values[dim]?.[v] ?? String(v);
		};
		const metric = (id, v) => fmt.metric(metricInfo(id)?.format ?? 'number', v);
		return { skin, fmt, label, value, metric, ui: skin.ui };
	});
	provide(KEY, ctx);
	return ctx;
}

export function useSkin() {
	const ctx = inject(KEY, null);
	if (!ctx) throw new Error('useSkin() outside a skin provider');
	return ctx;
}
