<template>
	<WidgetFrame kind="breakdown" :title="widget.title" :bare="widget.bare" :filters="widget.filters" :drill-skipped="drillSkipped" :loading="loading" :ready="!!option" :error="error">
		<div ref="host" class="ehs-chart" :class="`ehs-chart--h${widget.height ?? 240}`">
			<VChart v-if="option" :option="option" autoresize />
		</div>
	</WidgetFrame>
</template>

<script setup>
import { computed, ref } from 'vue';
import WidgetFrame from '../WidgetFrame.vue';
import { VChart } from '../echarts.js';
import { useSkin } from '../../skins/context.js';
import { useWidgetData } from '../../composables/useWidgetData.js';
import { METRICS } from '../../data/catalog.js';
import { isAdditive } from '../../data/scope.js';
import { readChartTheme, tooltipRow, compactAxis } from '../chartTheme.js';

// Options (skin.yml): metric, dimension, type (pie | donut | bar), top (default 6), height,
// others (default true): additive metrics get an "Others" slice so the parts add up to the total.
const props = defineProps({ widget: { type: Object, required: true } });
const skin = useSkin();
const { results, loading, error, drillSkipped } = useWidgetData(() => props.widget);

// The chart host only exists once the frame stops showing its loading state; read the theme
// colours from it then (they come from the skin's theme.css custom properties).
const host = ref(null);
const theme = computed(() => (host.value ? readChartTheme(host.value) : null));

const option = computed(() => {
	const result = results.value[0];
	const t = theme.value;
	if (!result || !t) return null;
	const w = props.widget;
	const s = skin.value;
	const m = w.metric;
	const top = result.rows.slice(0, w.top ?? 6);
	const items = top.map((r) => ({ name: s.value(w.dimension, r[w.dimension]), value: r[m] }));
	const rest = result.totals[m] - items.reduce((a, x) => a + x.value, 0);
	if (w.others !== false && isAdditive(m, result.meta.query) && rest > 0) items.push({ name: s.ui.others ?? 'Others', value: rest });

	const base = {
		animation: false,
		color: t.colors,
		textStyle: { fontFamily: t.font, fontSize: t.fontSize, color: t.text },
		tooltip: {
			trigger: 'item',
			backgroundColor: t.tooltipBg,
			borderColor: t.tooltipBorder,
			textStyle: { color: t.text, fontFamily: t.font },
			className: 'ehs-tt',
			formatter: (p) => tooltipRow(p.color, p.name, s.metric(m, p.value)),
		},
	};
	if (w.type === 'bar') {
		const rows = [...items].reverse(); // largest on top in a horizontal bar chart
		return {
			...base,
			grid: { left: 8, right: 16, top: 4, bottom: 4, containLabel: true },
			xAxis: { type: 'value', splitLine: { lineStyle: { color: t.grid } }, axisLabel: { color: t.axis, formatter: compactAxis(s.fmt, METRICS[m].format) } },
			yAxis: { type: 'category', data: rows.map((x) => x.name), axisTick: { show: false }, axisLine: { lineStyle: { color: t.grid } }, axisLabel: { color: t.axis } },
			series: [{ type: 'bar', data: rows.map((x) => x.value), itemStyle: { color: t.colors[0] }, barMaxWidth: 18 }],
		};
	}
	return {
		...base,
		// Pie on the left 58%, legend on the right 40%: they never overlap, whatever the card width.
		legend: { orient: 'vertical', left: '60%', top: 'middle', icon: 'circle', itemWidth: 8, itemHeight: 8, textStyle: { color: t.text, overflow: 'truncate', width: 140 } },
		series: [
			{
				type: 'pie',
				radius: w.type === 'donut' ? ['42%', '66%'] : [0, '66%'],
				center: ['31%', '50%'],
				label: { show: false },
				data: items,
			},
		],
	};
});
</script>
