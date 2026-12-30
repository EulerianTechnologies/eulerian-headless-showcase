import { computed, inject, provide, ref } from 'vue';

const DRILL = Symbol('drill');

/**
 * Drill-down state of one screen: the values the user clicked in tables, in order
 * (e.g. channel = SEO, then source = google). Every widget on the screen adds them to its
 * filters (see useWidgetData). The screen grid provides it, so it resets with the screen.
 */
export function provideDrill() {
	const steps = ref([]);
	const api = {
		steps,
		filters: computed(() => steps.value.map((s) => ({ dim: s.dim, op: 'eq', value: s.value }))),
		/** Adds one step; a dimension already drilled is not added twice. */
		push(dim, value) {
			if (!steps.value.some((s) => s.dim === dim)) steps.value = [...steps.value, { dim, value }];
		},
		/** Keeps the first n steps (0 clears everything). */
		popTo(n) {
			steps.value = steps.value.slice(0, n);
		},
		has: (dim) => steps.value.some((s) => s.dim === dim),
	};
	provide(DRILL, api);
	return api;
}

/** The screen's drill state, or null outside a screen (all heads tiles, tests mounting a widget alone). */
export function useDrill() {
	return inject(DRILL, null);
}
