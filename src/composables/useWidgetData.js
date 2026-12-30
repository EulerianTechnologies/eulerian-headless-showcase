import { inject, provide, reactive, ref, watch, onBeforeUnmount } from 'vue';
import { query, supports } from '../data/source.js';
import { useDrill } from './useDrill.js';
import { usePeriodStore } from '../stores/period.js';
import { useSessionStore } from '../stores/session.js';
import { widgetQuery } from '../skins/widgetQuery.js';

const COLLECTOR = Symbol('screen-data');

/**
 * A screen provides a collector; every widget on it registers its queries and results there.
 * "Go headless" (M5) reads it to show the screen's raw rows without knowing any widget.
 */
export function provideScreenData() {
	const entries = reactive(new Map());
	provide(COLLECTOR, entries);
	return entries;
}

let nextId = 0;

/** Runs the widget's neutral queries for the shared period; re-runs when the period changes. */
export function useWidgetData(widget) {
	const period = usePeriodStore();
	const session = useSessionStore();
	const collector = inject(COLLECTOR, null);
	const id = `w${++nextId}`;
	const results = ref([]);
	const loading = ref(true);
	const error = ref(null);
	const drill = useDrill();
	// True when the screen has a drill-down selection this widget cannot be filtered by (for
	// example page report metrics, which only split by device): it then shows its unfiltered
	// numbers with a note, instead of failing.
	const drillSkipped = ref(false);
	let seq = 0;

	const ctx = () => ({ period: period.period, compare: period.compare, attribution: session.mode === 'live' ? session.attribution : null });
	const effective = () => {
		const w = widget();
		const extra = drill?.filters.value ?? [];
		if (!extra.length) return { w, skipped: false };
		const drilled = { ...w, filters: [...(w.filters ?? []), ...extra] };
		return widgetQuery(drilled, ctx()).every((q) => supports(q)) ? { w: drilled, skipped: false } : { w, skipped: true };
	};
	// The skipped flag is part of the key: a widget the drill-down cannot reach keeps the same
	// queries, but must still learn that a selection exists (to show its note).
	const key = () => {
		const { w, skipped } = effective();
		return JSON.stringify({ q: widgetQuery(w, ctx()), skipped });
	};

	watch(
		key,
		async () => {
			const mine = ++seq;
			const { w, skipped } = effective();
			const qs = widgetQuery(w, ctx());
			drillSkipped.value = skipped;
			loading.value = true;
			error.value = null;
			try {
				const res = await Promise.all(qs.map((q) => query(q)));
				if (mine !== seq) return; // a newer period superseded this answer
				results.value = res;
				collector?.set(id, { widget: w, queries: qs, results: res });
			} catch (e) {
				// A QueryError means the source cannot answer this widget (for example a dimension the
				// live site does not declare): shown as a neutral note, not as a failure.
				if (mine === seq) error.value = e.name === 'QueryError' ? { unavailable: true, message: e.message } : e.message;
			} finally {
				if (mine === seq) loading.value = false;
			}
		},
		{ immediate: true },
	);

	onBeforeUnmount(() => {
		seq++;
		collector?.delete(id);
	});

	return { results, loading, error, drillSkipped };
}
