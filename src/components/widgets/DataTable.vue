<template>
	<WidgetFrame kind="table" :title="widget.title" :bare="widget.bare" :filters="widget.filters" :drill-skipped="drillSkipped" :not-compared="notCompared" :loading="loading" :ready="!!result" :error="error">
		<div v-if="result" class="ehs-table-wrap">
			<div v-if="widget.search || secondaryOptions.length" class="ehs-table__tools">
				<input v-if="widget.search" v-model="search" class="ehs-table__search" type="search" :placeholder="s.ui.search" :aria-label="s.ui.search" />
				<label v-if="secondaryOptions.length" class="ehs-table__secondary">
					<span>{{ s.ui.secondary }}</span>
					<select data-test="secondary" :value="second ?? ''" @change="setSecondary($event.target.value || null)">
						<option value="">{{ s.ui.none }}</option>
						<option v-for="d in secondaryOptions" :key="d" :value="d" :disabled="!canUse(d)">{{ s.label(d) }}</option>
					</select>
				</label>
			</div>
			<table class="ehs-table">
				<thead>
					<tr>
						<th v-if="widget.rank" class="ehs-table__rank" aria-label="#"></th>
						<th
							v-for="c in columns"
							:key="c.id"
							:class="[`is-${c.kind}`, { 'is-sorted': sortBy === c.id }]"
							:aria-sort="sortBy === c.id ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'"
						>
							<button type="button" class="ehs-table__sort" @click="toggleSort(c.id)">
								{{ s.label(c.id) }}<span class="ehs-table__arrow" aria-hidden="true">{{ sortBy === c.id ? (sortDir === 'asc' ? '▲' : '▼') : '' }}</span>
							</button>
						</th>
					</tr>
					<tr v-if="totalsAt === 'top'" class="ehs-table__totals">
						<td v-if="widget.rank"></td>
						<td v-for="c in columns" :key="c.id" :class="`is-${c.kind}`" :data-metric="c.kind === 'metric' ? c.id : null" :data-raw="c.kind === 'metric' ? result.totals[c.id] : null">
							<template v-if="c.kind === 'dimension'">{{ c === columns[0] ? s.ui.total : '' }}</template>
							<SegmentValues v-else-if="compared" :items="compared.map((v) => v.results[0].totals[c.id])" :segments="compared" :metric="c.id" test="seg-total" />
							<template v-else>
								<span class="ehs-table__total">{{ s.metric(c.id, result.totals[c.id]) }}</span>
								<span v-if="widget.percentOfTotal && additive(c.id)" class="ehs-table__oftotal">{{ s.ui.ofTotal }}: {{ s.fmt.percent(1) }}</span>
								<span v-if="previous" class="ehs-table__cmp" data-test="cmp-total">
									<span class="ehs-sr">{{ s.ui.vsPrevious }}: </span><span class="ehs-table__prev">{{ s.metric(c.id, previous.totals[c.id]) }}</span>
									<span class="ehs-table__delta" :class="deltaClass(c.id, totalChange(c.id))">{{ deltaText(totalChange(c.id), s.fmt) }}</span>
								</span>
							</template>
						</td>
					</tr>
				</thead>
				<tbody>
					<tr v-for="(r, i) in pageRows" :key="rowKey(r)">
						<td v-if="widget.rank" class="ehs-table__rank">{{ offset + i + 1 }}.</td>
						<td v-for="c in columns" :key="c.id" :class="`is-${c.kind}`">
							<template v-if="c.kind === 'dimension'">
								<button
									v-if="c.id === current && canDrill && r[c.id] !== null"
									type="button"
									class="ehs-table__drill"
									data-test="drill-row"
									@click="drillInto(r[c.id])"
								>
									{{ s.value(c.id, r[c.id]) }}
								</button>
								<template v-else>{{ s.value(c.id, r[c.id]) }}</template>
							</template>
							<SegmentValues v-else-if="compared" :items="segRows.map((m) => m.get(rowKey(r))?.[c.id] ?? null)" :segments="compared" :metric="c.id" test="seg-cell" />
							<template v-else>
								{{ s.metric(c.id, r[c.id]) }}
								<span v-if="widget.percentOfTotal && additive(c.id) && result.totals[c.id]" class="ehs-table__pct">
									({{ s.fmt.percent(r[c.id] / result.totals[c.id]) }})
								</span>
								<span v-if="previous" class="ehs-table__cmp" data-test="cmp">
									<span class="ehs-sr">{{ s.ui.vsPrevious }}: </span><span class="ehs-table__prev">{{ s.metric(c.id, prevOf(r, c.id)) }}</span>
									<span class="ehs-table__delta" :class="deltaClass(c.id, rowChange(r, c.id))">{{ deltaText(rowChange(r, c.id), s.fmt) }}</span>
								</span>
							</template>
						</td>
					</tr>
					<tr v-if="!pageRows.length">
						<td :colspan="columns.length + (widget.rank ? 1 : 0)" class="ehs-table__empty">{{ s.ui.noData }}</td>
					</tr>
				</tbody>
				<tfoot v-if="totalsAt === 'bottom'">
					<tr class="ehs-table__totals">
						<td v-if="widget.rank"></td>
						<td v-for="c in columns" :key="c.id" :class="`is-${c.kind}`" :data-metric="c.kind === 'metric' ? c.id : null" :data-raw="c.kind === 'metric' ? result.totals[c.id] : null">
							<template v-if="c.kind === 'dimension'">{{ c === columns[0] ? s.ui.total : '' }}</template>
							<SegmentValues v-else-if="compared" :items="compared.map((v) => v.results[0].totals[c.id])" :segments="compared" :metric="c.id" test="seg-total" />
							<template v-else>
								{{ s.metric(c.id, result.totals[c.id]) }}
								<span v-if="previous" class="ehs-table__cmp" data-test="cmp-total">
									<span class="ehs-sr">{{ s.ui.vsPrevious }}: </span><span class="ehs-table__prev">{{ s.metric(c.id, previous.totals[c.id]) }}</span>
									<span class="ehs-table__delta" :class="deltaClass(c.id, totalChange(c.id))">{{ deltaText(totalChange(c.id), s.fmt) }}</span>
								</span>
							</template>
						</td>
					</tr>
				</tfoot>
			</table>
			<div v-if="filtered.length > pageSize" class="ehs-table__pager">
				<span aria-live="polite">{{ offset + 1 }}–{{ Math.min(offset + pageSize, filtered.length) }} / {{ filtered.length }}</span>
				<button type="button" class="ehs-table__page" :disabled="page === 0" aria-label="Previous page" @click="page--">‹</button>
				<button type="button" class="ehs-table__page" :disabled="offset + pageSize >= filtered.length" aria-label="Next page" @click="page++">›</button>
			</div>
		</div>
	</WidgetFrame>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import WidgetFrame from '../WidgetFrame.vue';
import SegmentValues from '../SegmentValues.vue';
import { useSkin } from '../../skins/context.js';
import { useWidgetData } from '../../composables/useWidgetData.js';
import { isAdditive } from '../../data/scope.js';
import { widgetQuery } from '../../skins/widgetQuery.js';
import { supports } from '../../data/source.js';
import { usePeriodStore } from '../../stores/period.js';
import { useDrill } from '../../composables/useDrill.js';
import { change, deltaText, deltaClass } from '../../skins/compare.js';

// Options (skin.yml): dimensions (1-2), metrics, sort, limit, pageSize (default 10), rank,
// totals (top | bottom | none, default top), percentOfTotal, search,
// secondary (dimensions offered as a second column, on a one-dimension table; none by default),
// When the period comparison is on, every number also shows the previous period's value and the
// change (the query already carries compare; widget `compare: false` turns it off).
// drill (dimensions to drill into: clicking a row filters the whole screen by its value and the
// table moves on to the next dimension, e.g. channel → [source, campaign]).
const props = defineProps({ widget: { type: Object, required: true } });
const skin = useSkin();
const s = computed(() => skin.value);
const period = usePeriodStore();
const drill = useDrill();

// Drill path: the skin's dimension, then the drill dimensions. The table shows the first one the
// screen is not yet filtered by (the drill filters themselves reach the query via useWidgetData).
const path = computed(() => (props.widget.dimensions.length === 1 ? [props.widget.dimensions[0], ...(props.widget.drill ?? [])] : props.widget.dimensions));
const level = computed(() => {
	let n = 0;
	while (n < path.value.length - 1 && drill?.has(path.value[n])) n++;
	return n;
});
const current = computed(() => path.value[level.value]);
/** The next level exists and the source can answer it (any value: only the shape matters). */
const canDrill = computed(() => {
	if (!drill || props.widget.dimensions.length !== 1 || level.value >= path.value.length - 1) return false;
	const next = {
		...props.widget,
		dimensions: [path.value[level.value + 1]],
		filters: [...(props.widget.filters ?? []), ...drill.filters.value, { dim: current.value, op: 'eq', value: '' }],
	};
	return widgetQuery(next, { period: period.period, compare: null }).every((q) => supports(q));
});
function drillInto(value) {
	second.value = null;
	drill.push(current.value, value);
}

// Secondary dimension: picked by the user, appended to the skin's single dimension. The query
// follows, so the table always shows what the data layer returns for the pair.
const second = ref(null);
// Drilled dimensions are left out: they hold a single value now.
const secondaryOptions = computed(() =>
	props.widget.dimensions.length === 1 ? (props.widget.secondary ?? []).filter((d) => d !== current.value && !drill?.has(d)) : [],
);
const dims = computed(() => (props.widget.dimensions.length === 1 ? [current.value, ...(second.value ? [second.value] : [])] : props.widget.dimensions));
const effective = computed(() => ({ ...props.widget, dimensions: dims.value }));
const { results, variants, loading, error, drillSkipped, notCompared } = useWidgetData(() => effective.value, { compare: true });

/** Can the active source answer the table with this secondary dimension? Others are disabled. */
function canUse(d) {
	const w = { ...props.widget, dimensions: [current.value, d], filters: [...(props.widget.filters ?? []), ...(drill?.filters.value ?? [])] };
	return widgetQuery(w, { period: period.period, compare: null }).every((q) => supports(q));
}
function setSecondary(d) {
	// Sorting on a dimension column that goes away falls back to the default metric sort.
	if (sortBy.value === second.value && d !== second.value) {
		sortBy.value = props.widget.sort?.by ?? props.widget.metrics[0];
		sortDir.value = props.widget.sort?.dir ?? 'desc';
	}
	second.value = d;
}
// A source that refuses the pair (a live site without that dimension) must not leave the table
// stuck on an error: drop back to the skin's own dimension.
watch(error, (e) => {
	if (e?.unavailable && second.value) setSecondary(null);
});

// Only a result for the dimensions shown now: right after a drill or a secondary pick, the
// previous answer has other columns, so the table shows its loading state until the new one.
const result = computed(() => {
	const r = results.value[0];
	return r && r.meta.query.dimensions.join('|') === dims.value.join('|') ? r : null;
});
// Segments compared: each metric cell lists one value per segment. Rows are the union of every
// segment's rows (a value may exist in one segment only), sorted on the first segment's numbers.
const compared = computed(() => {
	const vs = variants.value;
	if (!vs || !result.value) return null;
	return vs.every((v) => v.results[0].meta.query.dimensions.join('|') === dims.value.join('|')) ? vs : null;
});
const segRows = computed(() => (compared.value ?? []).map((v) => new Map(v.results[0].rows.map((r) => [rowKey(r), r]))));
const baseRows = computed(() => {
	if (!compared.value) return result.value?.rows ?? [];
	const out = new Map();
	for (const v of compared.value) {
		for (const r of v.results[0].rows) {
			const k = rowKey(r);
			if (out.has(k)) continue;
			const first = segRows.value[0].get(k);
			out.set(k, { ...Object.fromEntries(dims.value.map((d) => [d, r[d]])), ...Object.fromEntries(props.widget.metrics.map((m) => [m, first?.[m] ?? null])) });
		}
	}
	return [...out.values()];
});
const columns = computed(() => [
	...dims.value.map((id) => ({ id, kind: 'dimension' })),
	...props.widget.metrics.map((id) => ({ id, kind: 'metric' })),
]);
const totalsAt = computed(() => props.widget.totals ?? 'top');

// Previous period: rows matched on the dimension values (a row may not exist then: shown as –).
const previous = computed(() => result.value?.compare ?? null);
const prevRows = computed(() => new Map((previous.value?.rows ?? []).map((r) => [rowKey(r), r])));
const prevOf = (r, m) => prevRows.value.get(rowKey(r))?.[m] ?? null;
const rowChange = (r, m) => change(r[m], prevOf(r, m));
const totalChange = (m) => change(result.value.totals[m], previous.value?.totals[m]);
const pageSize = computed(() => props.widget.pageSize ?? 10);
// Additivity depends on the query: sessions by page overlap (one visit sees several pages).
const additive = (m) => !!result.value && isAdditive(m, result.value.meta.query);

// Sorting and paging are client-side: the query already returned every row of the period.
const sortBy = ref(props.widget.sort?.by ?? props.widget.metrics[0]);
const sortDir = ref(props.widget.sort?.dir ?? 'desc');
const search = ref('');
const page = ref(0);
watch([search, result], () => (page.value = 0));
// Moving down or back up the drill path: a sort on the old dimension column and the search text
// no longer apply.
watch(current, () => {
	if (!dims.value.includes(sortBy.value) && !props.widget.metrics.includes(sortBy.value)) {
		sortBy.value = props.widget.sort?.by ?? props.widget.metrics[0];
		sortDir.value = props.widget.sort?.dir ?? 'desc';
	}
	search.value = '';
});

function toggleSort(id) {
	if (sortBy.value === id) sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc';
	else {
		sortBy.value = id;
		sortDir.value = columns.value.find((c) => c.id === id).kind === 'metric' ? 'desc' : 'asc';
	}
}

const filtered = computed(() => {
	const rows = baseRows.value;
	const q = search.value.trim().toLowerCase();
	const dim = dims.value[0];
	const kept = q ? rows.filter((r) => s.value.value(dim, r[dim]).toLowerCase().includes(q)) : rows;
	const sign = sortDir.value === 'asc' ? 1 : -1;
	const key = sortBy.value;
	const isDim = dims.value.includes(key);
	return [...kept].sort((a, b) => {
		const x = isDim ? s.value.value(key, a[key]) : a[key];
		const y = isDim ? s.value.value(key, b[key]) : b[key];
		if (x === null) return 1;
		if (y === null) return -1;
		return (x < y ? -1 : x > y ? 1 : 0) * sign;
	});
});
const offset = computed(() => page.value * pageSize.value);
const pageRows = computed(() => filtered.value.slice(offset.value, offset.value + pageSize.value));
const rowKey = (r) => dims.value.map((d) => r[d]).join('|');
</script>
