<template>
	<WidgetFrame kind="kpi" :title="widget.title" :bare="widget.bare" :filters="widget.filters" :drill-skipped="main.drillSkipped.value" :not-compared="main.notCompared.value" :loading="loading" :ready="ready" :error="error">
		<div v-if="ready" class="ehs-kpis" :class="`ehs-kpis--${widget.layout ?? 'tiles'}`">
			<div v-for="m in widget.metrics" :key="m" class="ehs-kpi" :class="{ 'is-unfiltered': outside(m) }" :data-metric="m">
				<Sparkline v-if="widget.sparkline && !variantsOf(m)" class="ehs-kpi__spark" :values="series(m)" :area="widget.sparklineArea" />
				<span class="ehs-kpi__label">{{ s.label(m) }}</span>
				<!-- Segments compared: one line per segment, its colour, name and value. -->
				<ul v-if="variantsOf(m)" class="ehs-segvals" data-test="kpi-segments">
					<li
						v-for="(v, i) in variantsOf(m)"
						:key="v.segment.id"
						class="ehs-segvals__row"
						:data-segment="v.segment.id"
						:data-raw="v.results[0].totals[m]"
						:title="segmentName(v.segment, s.ui)"
					>
						<span class="ehs-segdot" :class="`ehs-segdot--${i + 1}`" aria-hidden="true"></span>
						<span class="ehs-segvals__name">{{ segmentName(v.segment, s.ui) }}</span>
						<span class="ehs-segvals__value">{{ s.metric(m, v.results[0].totals[m]) }}</span>
					</li>
				</ul>
				<span v-else class="ehs-kpi__value" :data-raw="totalOf(m)">{{ s.metric(m, totalOf(m)) }}</span>
				<!-- A metric the selection cannot reach shows all visits, and says so. -->
				<span v-if="outside(m)" class="ehs-kpi__note" data-test="kpi-not-filtered" :title="s.ui.notFiltered">{{ s.ui.segmentAll }}</span>
				<span v-else-if="previousOf(m) && !variantsOf(m)" class="ehs-kpi__delta" :class="deltaClass(m)">
					{{ delta(m) }} <span class="ehs-kpi__vs">{{ s.ui.vsPrevious }}</span>
				</span>
			</div>
		</div>
	</WidgetFrame>
</template>

<script setup>
import { computed } from 'vue';
import WidgetFrame from '../WidgetFrame.vue';
import Sparkline from '../Sparkline.vue';
import { useSkin } from '../../skins/context.js';
import { useWidgetData, useSelectionReach } from '../../composables/useWidgetData.js';
import { useSegmentsStore } from '../../stores/segments.js';
import { useDrill } from '../../composables/useDrill.js';
import { change, deltaText, deltaClass as classOf } from '../../skins/compare.js';
import { segmentName } from '../../skins/segments.js';

// Options (skin.yml): metrics, title, layout (tiles | list | strip), sparkline, sparklineArea, compare.
const props = defineProps({ widget: { type: Object, required: true } });
const skin = useSkin();
const s = computed(() => skin.value);
const segments = useSegmentsStore();
const drill = useDrill();

// With a selection (drill-down or segments), the metrics split in two: those every selection can
// filter, queried with it, and the others (page report metrics under a channel segment, say),
// queried for all visits. Without a selection, or when no metric can take it, one query as before.
const reach = useSelectionReach();
const hasSelection = computed(() => segments.selected.length > 0 || !!drill?.steps.value.length);
const split = computed(() => {
	const all = props.widget.metrics;
	if (!hasSelection.value) return { inside: all, outside: [] };
	const inside = all.filter((m) => reach({ ...props.widget, metrics: [m] }));
	return inside.length ? { inside, outside: all.filter((m) => !inside.includes(m)) } : { inside: all, outside: [] };
});
const main = useWidgetData(() => ({ ...props.widget, metrics: split.value.inside }), { compare: true });
const rest = useWidgetData(() => (split.value.outside.length ? { ...props.widget, metrics: split.value.outside, filters: props.widget.filters } : null));

const outside = (m) => split.value.outside.includes(m);
const source = (m) => (outside(m) ? rest : main);
const loading = computed(() => main.loading.value || rest.loading.value);
const error = computed(() => main.error.value ?? rest.error.value);
// Ready once every metric has an answer from its own query.
const ready = computed(() => props.widget.metrics.every((m) => source(m).results.value[0]?.totals?.[m] !== undefined));

const totalOf = (m) => source(m).results.value[0].totals[m];
const previousOf = (m) => source(m).results.value[0]?.compare?.totals ?? null;
const variantsOf = (m) => (outside(m) ? null : main.variants.value);
const series = (m) => (source(m).results.value[1]?.rows ?? []).map((r) => r[m]);

const changeOf = (m) => change(totalOf(m), previousOf(m)?.[m]);
const delta = (m) => deltaText(changeOf(m), s.value.fmt);
const deltaClass = (m) => classOf(m, changeOf(m));
</script>
