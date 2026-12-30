<template>
	<WidgetFrame kind="breakdown" :title="widget.title" :bare="widget.bare" :filters="widget.filters" :drill-skipped="drillSkipped" :not-compared="notCompared" :loading="loading" :ready="!!option" :error="error">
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
import { metricInfo } from '../../data/formulas.js';
import { isAdditive } from '../../data/scope.js';
import { segmentName } from '../../skins/segments.js';
import { readChartTheme, tooltipRow, compactAxis } from '../chartTheme.js';

// Options (skin.yml): metric, dimension, type (pie | donut | bar), top (default 6), height,
// others (default true): additive metrics get an "Others" slice so the parts add up to the total.
const props = defineProps({ widget: { type: Object, required: true } });
const skin = useSkin();
// Bars compare segments (one bar per segment and value); a pie has no room for that.
const { results, variants, loading, error, drillSkipped, notCompared } = useWidgetData(() => props.widget, { compare: (w) => w.type === 'bar' });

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
		aria: { enabled: true }, // text description of the chart for screen readers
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
	if (w.type === 'bar' && variants.value) {
		// Values: the largest across all segments (summed), so each segment's top values show.
		const sums = new Map();
		for (const v of variants.value) for (const r of v.results[0].rows) sums.set(r[w.dimension], (sums.get(r[w.dimension]) ?? 0) + (r[m] ?? 0));
		const keys = [...sums.entries()].sort((a, b) => b[1] - a[1]).slice(0, w.top ?? 6).map(([k]) => k).reverse();
		return {
			...base,
			tooltip: { ...base.tooltip, trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: (ps) => ps.map((p) => tooltipRow(p.color, p.seriesName, s.metric(m, p.value))).join('') },
			legend: { top: 0, left: 0, icon: 'roundRect', itemWidth: 10, itemHeight: 10, textStyle: { color: t.text } },
			grid: { left: 8, right: 16, top: 28, bottom: 4, containLabel: true },
			xAxis: { type: 'value', splitLine: { lineStyle: { color: t.grid } }, axisLabel: { color: t.axis, formatter: compactAxis(s.fmt, metricInfo(m).format) } },
			yAxis: { type: 'category', data: keys.map((k) => s.value(w.dimension, k)), axisTick: { show: false }, axisLine: { lineStyle: { color: t.grid } }, axisLabel: { color: t.axis } },
			series: variants.value.map((v, i) => {
				const byKey = new Map(v.results[0].rows.map((r) => [r[w.dimension], r[m]]));
				return { type: 'bar', name: segmentName(v.segment, s.ui), data: keys.map((k) => byKey.get(k) ?? 0), itemStyle: { color: t.colors[i % t.colors.length] }, barMaxWidth: 12 };
			}),
		};
	}
	if (w.type === 'bar') {
		const rows = [...items].reverse(); // largest on top in a horizontal bar chart
		return {
			...base,
			grid: { left: 8, right: 16, top: 4, bottom: 4, containLabel: true },
			xAxis: { type: 'value', splitLine: { lineStyle: { color: t.grid } }, axisLabel: { color: t.axis, formatter: compactAxis(s.fmt, metricInfo(m).format) } },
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
