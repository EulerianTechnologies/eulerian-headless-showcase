import { computed, inject, provide, reactive, ref, shallowRef, watch, onBeforeUnmount } from 'vue';
import { registerExport } from '../export/registry.js';
import { query, supports } from '../data/source.js';
import { useDrill } from './useDrill.js';
import { usePeriodStore } from '../stores/period.js';
import { useSessionStore } from '../stores/session.js';
import { useSegmentsStore, segmentFilters } from '../stores/segments.js';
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

/**
 * Whether a widget can take the screen's whole selection (drill-down steps and every picked
 * segment) as filters. KpiTile uses it per metric, so one metric the selection cannot reach (bounce
 * rate, from the page report) does not leave every other tile unfiltered.
 */
export function useSelectionReach() {
	const period = usePeriodStore();
	const segments = useSegmentsStore();
	const drill = useDrill();
	return (w) => {
		const drillF = drill?.filters.value ?? [];
		const sets = segments.chosen.length ? segments.chosen.map((seg) => [...drillF, ...segmentFilters(seg)]) : [drillF];
		const compare = segments.comparing ? null : period.compare;
		return sets.every(
			(extra) => !extra.length || widgetQuery({ ...w, filters: [...(w.filters ?? []), ...extra] }, { period: period.period, compare }).every((q) => supports(q)),
		);
	};
}

/**
 * Runs the widget's neutral queries for the shared period; re-runs when the period changes.
 *
 * The screen selection is added to the widget's own filters: the drill-down steps and the picked
 * segment. With two or more segments picked, a widget that can show a comparison (`compare`
 * option, true or a function of the widget) runs its queries once per segment: `variants` then
 * holds [{ segment, results }] and `results` the first segment's, so the widget still has a
 * single answer to fall back on. Other widgets keep one unsegmented answer and set `notCompared`.
 */
export function useWidgetData(widget, { compare = false } = {}) {
	const period = usePeriodStore();
	const session = useSessionStore();
	const segments = useSegmentsStore();
	const collector = inject(COLLECTOR, null);
	const id = `w${++nextId}`;
	const results = ref([]);
	const variants = ref(null);
	const loading = ref(true);
	const error = ref(null);
	const drill = useDrill();
	// True when the screen has a selection (drill-down or segment) this widget cannot be filtered
	// by (for example page report metrics, which only split by device): it then shows its
	// unfiltered numbers with a note, instead of failing.
	const drillSkipped = ref(false);
	// True when segments are compared but this widget shows a single answer.
	const notCompared = ref(false);
	let seq = 0;
	// What the widget shows now, for its export menu (CSV, Excel, API request): no new request.
	const shown = shallowRef(null);
	registerExport(computed(() => shown.value && { kind: 'query', ...shown.value }));

	const ctx = (c) => ({ period: period.period, compare: c, attribution: session.mode === 'live' ? session.attribution : null });
	const canCompare = (w) => (typeof compare === 'function' ? compare(w) : compare);
	const withFilters = (w, extra) => (extra.length ? { ...w, filters: [...(w.filters ?? []), ...extra] } : w);
	const answerable = (w, c) => widgetQuery(w, ctx(c)).every((q) => supports(q));

	/**
	 * What to run: a list of { segment, w, c } (c: the period comparison, off while segments are
	 * compared: one comparison at a time keeps every number readable), and the two notes.
	 */
	const plan = () => {
		const w = widget();
		if (!w) return { runs: [], skipped: false, notCompared: false }; // nothing to show (see KpiTile)
		const drillF = drill?.filters.value ?? [];
		const chosen = segments.chosen;
		if (segments.comparing) {
			if (canCompare(w)) {
				const runs = chosen.map((segment) => ({ segment, w: withFilters(w, [...drillF, ...segmentFilters(segment)]), c: null }));
				if (runs.every((r) => answerable(r.w, null))) return { runs, skipped: false, notCompared: false };
			}
			// Not comparable here, or one segment cannot reach it: one answer, drill-down only.
			const drilled = withFilters(w, drillF);
			const ok = answerable(drilled, period.compare);
			return { runs: [{ segment: null, w: ok ? drilled : w, c: period.compare }], skipped: !ok && drillF.length > 0, notCompared: true };
		}
		const extra = [...drillF, ...(segments.filtering ? segmentFilters(chosen[0]) : [])];
		if (!extra.length) return { runs: [{ segment: null, w, c: period.compare }], skipped: false, notCompared: false };
		const filtered = withFilters(w, extra);
		return answerable(filtered, period.compare)
			? { runs: [{ segment: null, w: filtered, c: period.compare }], skipped: false, notCompared: false }
			: { runs: [{ segment: null, w, c: period.compare }], skipped: true, notCompared: false };
	};
	// The notes are part of the key: a widget the selection cannot reach keeps the same queries,
	// but must still learn that a selection exists (to show its note).
	const key = () => {
		const p = plan();
		return JSON.stringify({ q: p.runs.map((r) => [r.segment?.id ?? null, widgetQuery(r.w, ctx(r.c))]), s: p.skipped, n: p.notCompared });
	};

	watch(
		key,
		async () => {
			const mine = ++seq;
			const p = plan();
			const runs = p.runs.map((r) => ({ ...r, queries: widgetQuery(r.w, ctx(r.c)) }));
			drillSkipped.value = p.skipped;
			notCompared.value = p.notCompared;
			if (!runs.length) {
				results.value = [];
				variants.value = null;
				shown.value = null;
				loading.value = false;
				collector?.delete(id);
				return;
			}
			loading.value = true;
			error.value = null;
			try {
				const answers = await Promise.all(runs.map((r) => Promise.all(r.queries.map((q) => query(q)))));
				if (mine !== seq) return; // a newer period superseded this answer
				results.value = answers[0];
				variants.value = runs[0].segment ? runs.map((r, i) => ({ segment: r.segment, results: answers[i] })) : null;
				collector?.set(id, { widget: runs[0].w, queries: runs.flatMap((r) => r.queries), results: answers.flat() });
				shown.value = { widget: runs[0].w, runs: runs.map((r, i) => ({ segment: r.segment, queries: r.queries, results: answers[i] })) };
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

	return { results, variants, loading, error, drillSkipped, notCompared };
}
