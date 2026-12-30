<template>
	<section class="ehs-widget ehs-widget--builder" :class="{ 'ehs-widget--bare': widget.bare }">
		<header v-if="widget.title" class="ehs-widget__head">
			<h3 class="ehs-widget__title">{{ widget.title }}</h3>
		</header>
		<!-- The question: what to measure, split by what, drawn how. -->
		<div class="ehs-qb" data-test="query-builder">
			<label class="ehs-qb__field">
				<span>{{ s.ui.qbMeasure }}</span>
				<select data-test="qb-metric" :value="choice.metrics[0]" @change="setMetric(0, $event.target.value)">
					<option v-for="m in widget.metrics" :key="m" :value="m" :disabled="!can({ metrics: [m, ...choice.metrics.slice(1).filter((x) => x !== m)] })">{{ s.label(m) }}</option>
				</select>
			</label>
			<label class="ehs-qb__field">
				<span>{{ s.ui.qbAnd }}</span>
				<!-- A second measure shares the chart (second axis); a breakdown keeps one measure. -->
				<select data-test="qb-metric2" :value="choice.metrics[1] ?? ''" :disabled="!!choice.breakdown" @change="setMetric(1, $event.target.value || null)">
					<option value="">{{ s.ui.none }}</option>
					<option
						v-for="m in widget.metrics.filter((x) => x !== choice.metrics[0])"
						:key="m"
						:value="m"
						:disabled="!can({ metrics: [choice.metrics[0], m] })"
					>
						{{ s.label(m) }}
					</option>
				</select>
			</label>
			<label class="ehs-qb__field">
				<span>{{ s.ui.qbGroupBy }}</span>
				<select data-test="qb-breakdown" :value="choice.breakdown ?? ''" @change="setBreakdown($event.target.value || null)">
					<option value="">{{ s.ui.none }}</option>
					<option v-for="d in widget.dimensions" :key="d" :value="d" :disabled="!can({ breakdown: d, metrics: choice.metrics.slice(0, 1) })">{{ s.label(d) }}</option>
				</select>
			</label>
			<div class="ehs-qb__field" role="group" :aria-label="s.ui.qbChart">
				<span>{{ s.ui.qbChart }}</span>
				<div class="ehs-qb__toggle">
					<button
						v-for="c in charts"
						:key="c"
						type="button"
						class="ehs-qb__btn"
						:class="{ 'is-active': choice.chart === c }"
						:data-test="`qb-chart-${c}`"
						:aria-pressed="choice.chart === c"
						:disabled="c === 'table' && !choice.breakdown"
						:title="c === 'table' && !choice.breakdown ? s.ui.qbTableNeeds : null"
						@click="choice.chart = c"
					>
						{{ s.ui.qbCharts[c] }}
					</button>
				</div>
			</div>
			<label v-if="overTime" class="ehs-qb__field">
				<span>{{ s.ui.qbInterval }}</span>
				<select v-model="choice.interval" data-test="qb-interval">
					<option v-for="g in INTERVALS" :key="g" :value="g" :disabled="!can({ interval: g })">{{ s.ui.qbIntervals[g] }}</option>
				</select>
			</label>
		</div>
		<!-- The answer: a regular widget, so segments, drill-down and go headless all apply. -->
		<component :is="WIDGETS[inner.component]" :key="innerKey" :widget="inner" />
	</section>
</template>

<script setup>
import { computed, reactive } from 'vue';
import { WIDGETS } from '../registry.js';
import { useSkin } from '../../skins/context.js';
import { widgetQuery } from '../../skins/widgetQuery.js';
import { supports } from '../../data/source.js';
import { usePeriodStore } from '../../stores/period.js';
import { CHARTS, INTERVALS, initialChoice, fixChoice, builderWidget } from '../../skins/queryBuilder.js';

// Options (skin.yml): metrics (offered measures), dimensions (offered "group by" dimensions),
// charts (subset of line, bar, table; default all), start ({ metrics, breakdown, chart,
// interval }: the first question shown), top (series or bars kept with a breakdown), height.
const props = defineProps({ widget: { type: Object, required: true } });
const ctx = useSkin();
const s = computed(() => ctx.value);
const period = usePeriodStore();

const charts = computed(() => props.widget.charts ?? CHARTS);
const choice = reactive(initialChoice(props.widget));
const inner = computed(() => builderWidget(props.widget, choice));
// A new chart kind is a new component; same kind, new options: the widget re-queries by itself.
const innerKey = computed(() => inner.value.component);
const overTime = computed(() => inner.value.component === 'TimeSeriesChart');

/** Can the data layer answer the choice with this change? Dead options are disabled. */
function can(change) {
	const w = builderWidget(props.widget, { ...choice, ...change });
	return widgetQuery(w, { period: period.period, compare: null }).every((q) => supports(q));
}

function setMetric(i, m) {
	const next = [...choice.metrics];
	if (m) next[i] = m;
	else next.splice(i, 1);
	choice.metrics = [...new Set(next)];
}
function setBreakdown(d) {
	choice.breakdown = d;
	Object.assign(choice, fixChoice(choice));
}
</script>
