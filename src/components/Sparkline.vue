<template>
	<svg class="ehs-spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
		<polygon v-if="area" class="ehs-spark__area" :points="areaPoints" />
		<polyline class="ehs-spark__line" :points="points" vector-effect="non-scaling-stroke" />
	</svg>
</template>

<script setup>
import { computed } from 'vue';

// Plain SVG, no chart library: dozens of sparklines stay cheap. Colours come from CSS
// (stroke: currentColor by default), so themes restyle them without props.
const props = defineProps({
	values: { type: Array, default: () => [] },
	area: { type: Boolean, default: false },
});

const coords = computed(() => {
	const v = props.values.map((x) => x ?? 0);
	if (v.length < 2) return [];
	const min = Math.min(...v);
	const max = Math.max(...v);
	const span = max - min || 1;
	// 2px vertical padding so the stroke is not clipped at the extremes.
	return v.map((x, i) => [(i / (v.length - 1)) * 100, 28 - ((x - min) / span) * 26]);
});
const points = computed(() => coords.value.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' '));
const areaPoints = computed(() => (coords.value.length ? `0,30 ${points.value} 100,30` : ''));
</script>
