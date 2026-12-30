<template>
	<!-- One value per compared segment, each after its segment colour (the chips' colours). -->
	<ul class="ehs-segvals ehs-segvals--cell" :data-test="test">
		<li v-for="(v, i) in segments" :key="v.segment.id" class="ehs-segvals__row" :data-segment="v.segment.id" :data-raw="items[i]" :title="segmentName(v.segment, skin.ui)">
			<span class="ehs-segdot" :class="`ehs-segdot--${i + 1}`" aria-hidden="true"></span>
			<!-- The colour alone does not say which segment: screen readers hear the name. -->
			<span class="ehs-sr">{{ segmentName(v.segment, skin.ui) }}: </span>
			<span class="ehs-segvals__value">{{ skin.metric(metric, items[i]) }}</span>
		</li>
	</ul>
</template>

<script setup>
import { computed } from 'vue';
import { useSkin } from '../skins/context.js';
import { segmentName } from '../skins/segments.js';

// segments: the widget's variants ([{ segment }]); items: the value of each, same order.
defineProps({
	segments: { type: Array, required: true },
	items: { type: Array, required: true },
	metric: { type: String, required: true },
	test: { type: String, default: null },
});
const ctx = useSkin();
const skin = computed(() => ctx.value);
</script>
