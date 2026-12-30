<template>
	<WidgetFrame kind="chart" :title="widget.title" :bare="widget.bare" :filters="widget.filters" :drill-skipped="drillSkipped" :not-compared="notCompared" :loading="loading" :ready="!!option" :error="error">
		<div v-if="widget.headline && results[0] && !variants" class="ehs-headline" :data-metric="widget.metrics[0]" :data-raw="results[0].totals[widget.metrics[0]]">
			<span class="ehs-headline__value">{{ skin.metric(widget.metrics[0], results[0].totals[widget.metrics[0]]) }}</span>
			<span class="ehs-headline__label">{{ skin.label(widget.metrics[0]) }}</span>
		</div>
		<div ref="host" class="ehs-chart" :class="`ehs-chart--h${widget.height ?? 280}`">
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
import { segmentName } from '../../skins/segments.js';
import { readChartTheme, tooltipRow, escapeHtml, compactAxis } from '../chartTheme.js';

// Options (skin.yml): metrics (1-2; two get a second axis), breakdown (dimension, one series
// per value), top (series kept with a breakdown, default 5), type (line | area | bar),
// stack, smooth, granularity, compare, height (200 | 240 | 280 | 320 | 360), legend,
// headline (shows the period total of the first metric above the chart).
const props = defineProps({ widget: { type: Object, required: true } });
const skin = useSkin();
// Segments are compared on plain series (one line per segment); a breakdown already splits the
// chart by value, so it keeps a single answer.
const { results, variants, loading, error, drillSkipped, notCompared } = useWidgetData(() => props.widget, { compare: (w) => !w.breakdown });

// The chart host only exists once the frame stops showing its loading state; read the theme
// colours from it then (they come from the skin's theme.css custom properties).
const host = ref(null);
const theme = computed(() => (host.value ? readChartTheme(host.value) : null));

function buildSeries(result, w, s, compared) {
	const metrics = w.metrics;
	if (compared) {
		// One series per segment and metric, coloured by segment; a second metric is dashed.
		const dates = compared[0].results[0].rows.map((r) => r.date);
		const series = [];
		metrics.forEach((m, axis) =>
			compared.forEach((v, i) => {
				const byDate = new Map(v.results[0].rows.map((r) => [r.date, r[m]]));
				const name = segmentName(v.segment, s.ui) + (metrics.length > 1 ? ` · ${s.label(m)}` : '');
				series.push({ id: `${m}:${v.segment.id}`, metric: m, name, data: dates.map((d) => byDate.get(d) ?? null), axis, segment: i, dashed: axis > 0 });
			}),
		);
		return { dates, series };
	}
	if (!w.breakdown) {
		const dates = result.rows.map((r) => r.date);
		const series = metrics.map((m, i) => ({ id: m, metric: m, name: s.label(m), data: result.rows.map((r) => r[m]), axis: i }));
		if (result.compare) {
			metrics.forEach((m, i) =>
				series.push({ id: `${m}:prev`, metric: m, name: `${s.label(m)} (${s.ui.vsPrevious})`, data: result.compare.rows.map((r) => r[m]), axis: i, previous: true }),
			);
		}
		return { dates, series };
	}
	// Breakdown: keep the top N values by total, one series each, zero-filled per date.
	const m = metrics[0];
	const totals = new Map();
	for (const r of result.rows) totals.set(r[w.breakdown], (totals.get(r[w.breakdown]) ?? 0) + (r[m] ?? 0));
	const keep = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, w.top ?? 5).map(([k]) => k);
	const dates = [...new Set(result.rows.map((r) => r.date))].sort();
	const series = keep.map((k) => {
		const byDate = new Map(result.rows.filter((r) => r[w.breakdown] === k).map((r) => [r.date, r[m]]));
		return { id: `${m}:${k}`, metric: m, name: s.value(w.breakdown, k), data: dates.map((d) => byDate.get(d) ?? 0), axis: 0 };
	});
	return { dates, series };
}

const option = computed(() => {
	const result = results.value[0];
	const t = theme.value;
	if (!result || !t) return null;
	const w = props.widget;
	const s = skin.value;
	const type = w.type ?? 'line';
	const { dates, series } = buildSeries(result, w, s, variants.value);
	const formatOf = (m) => metricInfo(m)?.format ?? 'number';
	const axisCount = w.breakdown ? 1 : Math.min(w.metrics.length, 2);

	return {
		animation: false,
		aria: { enabled: true }, // text description of the chart for screen readers
		textStyle: { fontFamily: t.font, fontSize: t.fontSize, color: t.text },
		grid: { left: 8, right: 8, top: w.legend || variants.value ? 32 : 12, bottom: 4, containLabel: true },
		legend: w.legend || variants.value ? { type: 'scroll', top: 0, left: 0, icon: 'roundRect', itemWidth: 10, itemHeight: 10, textStyle: { color: t.text } } : undefined,
		tooltip: {
			trigger: 'axis',
			backgroundColor: t.tooltipBg,
			borderColor: t.tooltipBorder,
			textStyle: { color: t.text, fontFamily: t.font, fontSize: t.fontSize + 1 },
			className: 'ehs-tt',
			formatter: (params) => {
				const list = Array.isArray(params) ? params : [params];
				const head = `<div class="ehs-tt__head">${escapeHtml(s.fmt.date(dates[list[0].dataIndex]))}</div>`;
				return head + list.map((p) => tooltipRow(p.color, p.seriesName, s.metric(series[p.seriesIndex].metric, p.value))).join('');
			},
		},
		xAxis: {
			type: 'category',
			data: dates,
			boundaryGap: type === 'bar',
			axisLine: { lineStyle: { color: t.grid } },
			axisTick: { show: false },
			axisLabel: { color: t.axis, formatter: (d) => s.fmt.dateShort(d), hideOverlap: true },
		},
		yAxis: Array.from({ length: axisCount }, (_, i) => ({
			type: 'value',
			splitLine: { show: i === 0, lineStyle: { color: t.grid } },
			axisLabel: { color: t.axis, formatter: compactAxis(s.fmt, formatOf(w.metrics[i])) },
		})),
		series: series.map((x, i) => ({
			id: x.id,
			name: x.name,
			type: type === 'area' ? 'line' : type,
			data: x.data,
			yAxisIndex: x.axis,
			stack: w.stack && !variants.value ? 'total' : undefined, // segments overlap: never stacked
			smooth: w.smooth ?? false,
			showSymbol: false,
			symbol: 'circle',
			// Previous-period lines share one muted colour; current series take the palette in order.
			// Segments keep their colour across metrics, the same one as in their chips and table cells.
			color: x.previous ? t.compare : t.colors[(x.segment ?? i) % t.colors.length],
			lineStyle: { width: t.lineWidth, type: x.previous || x.dashed ? 'dashed' : 'solid' },
			areaStyle: type === 'area' || (t.areaOpacity > 0 && type === 'line' && !x.previous && !w.breakdown && !variants.value) ? { opacity: type === 'area' ? Math.max(t.areaOpacity, 0.15) : t.areaOpacity } : undefined,
			barMaxWidth: 24,
		})),
	};
});
</script>
