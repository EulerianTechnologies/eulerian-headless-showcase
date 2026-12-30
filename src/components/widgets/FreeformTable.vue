<template>
	<WidgetFrame kind="freeform" :title="widget.title" :bare="widget.bare" :filters="widget.filters" :drill-skipped="drillSkipped" :not-compared="notCompared" :loading="loading" :ready="!!main" :error="error">
		<div class="ehs-ff" :class="{ 'ehs-ff--rail': widget.rail }">
			<!-- Component rail: pick the rows dimension and toggle metrics. -->
			<aside v-if="widget.rail" class="ehs-ff__rail" data-test="ff-rail">
				<p class="ehs-ff__railhead">{{ s.ui.dimensions }}</p>
				<button
					v-for="d in widget.rail.dimensions"
					:key="d"
					type="button"
					class="ehs-ff__item is-dimension"
					:class="{ 'is-on': rows.includes(d) }"
					:aria-pressed="rows.includes(d)"
					:disabled="!canUse({ rows: [d] })"
					:data-dim="d"
					@click="setRows(d)"
				>
					{{ s.label(d) }}
				</button>
				<p class="ehs-ff__railhead">{{ s.ui.metrics }}</p>
				<button
					v-for="m in widget.rail.metrics"
					:key="m"
					type="button"
					class="ehs-ff__item is-metric"
					:class="{ 'is-on': metrics.includes(m) }"
					:aria-pressed="metrics.includes(m)"
					:disabled="!metrics.includes(m) && !canUse({ metrics: [...metrics, m] })"
					:data-metric-toggle="m"
					@click="toggleMetric(m)"
				>
					{{ s.label(m) }}
				</button>
			</aside>

			<div class="ehs-ff__main">
				<div v-if="widget.rail" class="ehs-ff__tools">
					<label>
						{{ s.ui.breakdown }}
						<select data-test="ff-columns" :value="columns ?? ''" @change="setColumns($event.target.value || null)">
							<option value="">{{ s.ui.none }}</option>
							<option v-for="d in widget.rail.dimensions" :key="d" :value="d" :disabled="d === rows[0] || !canUse({ columns: d })">
								{{ s.label(d) }}
							</option>
						</select>
					</label>
				</div>

				<div v-if="main" class="ehs-table-wrap">
					<table class="ehs-table ehs-ff__table">
						<thead>
							<tr v-if="columns">
								<th :rowspan="2" scope="col" class="is-dimension">{{ rows.map((d) => s.label(d)).join(' › ') }}</th>
								<th v-for="c in colValues" :key="String(c)" :colspan="metrics.length" scope="colgroup" class="ehs-ff__colhead">{{ s.value(columns, c) }}</th>
								<th :colspan="metrics.length" scope="colgroup" class="ehs-ff__colhead">{{ s.ui.total }}</th>
							</tr>
							<tr>
								<template v-if="!columns">
									<th v-for="d in rows" :key="d" scope="col" class="is-dimension">{{ s.label(d) }}</th>
								</template>
								<template v-for="c in colKeys" :key="String(c)">
									<th v-for="m in metrics" :key="m" scope="col" class="is-metric">{{ s.label(m) }}</th>
								</template>
							</tr>
							<tr class="ehs-table__totals">
								<td :colspan="columns ? 1 : rows.length" class="is-dimension">{{ s.ui.total }}</td>
								<template v-for="c in colKeys" :key="String(c)">
									<td
										v-for="m in metrics"
										:key="m"
										class="is-metric"
										:data-metric="c === TOTAL ? m : null"
										:data-raw="c === TOTAL ? main.totals[m] : null"
									>
										{{ s.metric(m, colTotal(c, m)) }}
									</td>
								</template>
							</tr>
						</thead>
						<tbody>
							<tr v-for="r in pageRows" :key="r.key">
								<td v-for="(d, i) in rowDims" :key="d" role="rowheader" class="is-dimension">{{ s.value(d, r.dims[i]) }}</td>
								<template v-for="c in colKeys" :key="String(c)">
									<td v-for="m in metrics" :key="m" class="is-metric ehs-ff__cell">
										<span class="ehs-ff__num">{{ s.metric(m, cell(r, c, m)) }}</span>
										<span v-if="widget.percent && additive(m) && colTotal(c, m)" class="ehs-ff__pct">
											{{ s.fmt.percent((cell(r, c, m) ?? 0) / colTotal(c, m)) }}
										</span>
										<span v-if="widget.bars" class="ehs-ff__bar" aria-hidden="true"><span :style="{ width: barWidth(r, c, m) }"></span></span>
									</td>
								</template>
							</tr>
						</tbody>
					</table>
					<div v-if="tableRows.length > pageSize" class="ehs-table__pager">
						<span aria-live="polite">{{ page * pageSize + 1 }}–{{ Math.min((page + 1) * pageSize, tableRows.length) }} / {{ tableRows.length }}</span>
						<button type="button" class="ehs-table__page" :disabled="page === 0" aria-label="Previous page" @click="page--">‹</button>
						<button type="button" class="ehs-table__page" :disabled="(page + 1) * pageSize >= tableRows.length" aria-label="Next page" @click="page++">›</button>
					</div>
				</div>
			</div>
		</div>
	</WidgetFrame>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import WidgetFrame from '../WidgetFrame.vue';
import { useSkin } from '../../skins/context.js';
import { useWidgetData } from '../../composables/useWidgetData.js';
import { widgetQuery } from '../../skins/widgetQuery.js';
import { supports } from '../../data/source.js';
import { usePeriodStore } from '../../stores/period.js';
import { isAdditive } from '../../data/scope.js';

// Options (skin.yml): rows (1-2 dimensions), columns (pivot dimension, with one row dimension),
// top (pivot columns kept, default 5), metrics, bars, percent, pageSize (default 10),
// rail: { dimensions: [...], metrics: [...] } makes the table editable from a component list.
const props = defineProps({ widget: { type: Object, required: true } });
const skin = useSkin();
const s = computed(() => skin.value);
const period = usePeriodStore();

// Editable state starts from skin.yml; the rail changes it, and the queries follow.
const rows = ref([...props.widget.rows]);
const columns = ref(props.widget.columns ?? null);
const metrics = ref([...props.widget.metrics]);
const effective = computed(() => ({ ...props.widget, rows: rows.value, columns: columns.value, metrics: metrics.value }));
const { results, loading, error, drillSkipped, notCompared } = useWidgetData(() => effective.value);

/** Would the source answer this variation of the table? Unsupported rail items are disabled. */
function canUse(change) {
	const w = { ...effective.value, ...change };
	if (change.rows) w.columns = w.columns === change.rows[0] ? null : w.columns;
	return widgetQuery(w, { period: period.period, compare: null }).every((q) => supports(q));
}
function setRows(d) {
	rows.value = [d];
	if (columns.value === d) columns.value = null;
}
function setColumns(d) {
	columns.value = d;
	rows.value = rows.value.slice(0, 1); // a pivot takes one row dimension
}
function toggleMetric(m) {
	if (metrics.value.includes(m)) {
		if (metrics.value.length > 1) metrics.value = metrics.value.filter((x) => x !== m);
	} else if (metrics.value.length < 6) metrics.value = [...metrics.value, m];
}

const TOTAL = Symbol('total');
// Additivity depends on the query: sessions by page overlap (one visit sees several pages).
const additive = (m) => !!main.value && isAdditive(m, main.value.meta.query);
const main = computed(() => results.value[0] ?? null);
const rowDims = computed(() => (columns.value ? rows.value.slice(0, 1) : rows.value));

// Pivot columns: the top N values of the column dimension by the first metric.
const colValues = computed(() => {
	if (!columns.value || !results.value[2]) return [];
	return results.value[2].rows.slice(0, props.widget.top ?? 5).map((r) => r[columns.value]);
});
const colKeys = computed(() => (columns.value ? [...colValues.value, TOTAL] : [TOTAL]));

const tableRows = computed(() => {
	if (!main.value) return [];
	const source = columns.value ? results.value[1]?.rows ?? [] : main.value.rows;
	return source.map((r) => ({ key: rowDims.value.map((d) => r[d]).join('|'), dims: rowDims.value.map((d) => r[d]), total: r }));
});

// Cell lookup for the pivot: "rowValue|colValue" → row of the cells query.
const cells = computed(() => {
	const map = new Map();
	if (!columns.value || !main.value) return map;
	for (const r of main.value.rows) map.set(`${r[rows.value[0]]}|${r[columns.value]}`, r);
	return map;
});
function cell(r, c, m) {
	if (c === TOTAL) return r.total[m];
	return cells.value.get(`${r.dims[0]}|${c}`)?.[m] ?? (additive(m) ? 0 : null);
}
function colTotal(c, m) {
	if (c === TOTAL) return main.value.totals[m];
	return results.value[2]?.rows.find((r) => r[columns.value] === c)?.[m] ?? null;
}
// Bars scale to the largest value in the column, so the longest bar is always full width.
function barWidth(r, c, m) {
	const max = Math.max(...tableRows.value.map((x) => cell(x, c, m) ?? 0));
	return max > 0 ? `${(((cell(r, c, m) ?? 0) / max) * 100).toFixed(1)}%` : '0%';
}

// A source that cannot answer the starting rows (a live site without that dimension) should not
// hide the rail: fall back to the first rail dimension it can answer.
watch(error, (e) => {
	if (!e?.unavailable || !props.widget.rail) return;
	const next = props.widget.rail.dimensions.find((d) => !rows.value.includes(d) && canUse({ rows: [d] }));
	if (next) setRows(next);
});

const page = ref(0);
const pageSize = computed(() => props.widget.pageSize ?? 10);
const pageRows = computed(() => tableRows.value.slice(page.value * pageSize.value, (page.value + 1) * pageSize.value));
watch([rows, columns, metrics, main], () => (page.value = 0));
</script>
