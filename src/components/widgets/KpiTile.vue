<template>
	<WidgetFrame kind="kpi" :title="widget.title" :bare="widget.bare" :filters="widget.filters" :drill-skipped="drillSkipped" :loading="loading" :ready="!!totals" :error="error">
		<div v-if="totals" class="ehs-kpis" :class="`ehs-kpis--${widget.layout ?? 'tiles'}`">
			<div v-for="m in widget.metrics" :key="m" class="ehs-kpi" :data-metric="m">
				<Sparkline v-if="widget.sparkline" class="ehs-kpi__spark" :values="series(m)" :area="widget.sparklineArea" />
				<span class="ehs-kpi__label">{{ s.label(m) }}</span>
				<span class="ehs-kpi__value" :data-raw="totals[m]">{{ s.metric(m, totals[m]) }}</span>
				<span v-if="previous" class="ehs-kpi__delta" :class="deltaClass(m)">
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
import { useWidgetData } from '../../composables/useWidgetData.js';
import { change, deltaText, deltaClass as classOf } from '../../skins/compare.js';

// Options (skin.yml): metrics, title, layout (tiles | list | strip), sparkline, sparklineArea, compare.
const props = defineProps({ widget: { type: Object, required: true } });
const skin = useSkin();
const s = computed(() => skin.value);
const { results, loading, error, drillSkipped } = useWidgetData(() => props.widget);

const totals = computed(() => results.value[0]?.totals ?? null);
const previous = computed(() => results.value[0]?.compare?.totals ?? null);
const series = (m) => (results.value[1]?.rows ?? []).map((r) => r[m]);

const changeOf = (m) => change(totals.value[m], previous.value[m]);
const delta = (m) => deltaText(changeOf(m), s.value.fmt);
const deltaClass = (m) => classOf(m, changeOf(m));
</script>
