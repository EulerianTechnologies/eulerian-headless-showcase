<template>
	<SegmentBar v-if="segmentBar" />
	<!-- Drill-down breadcrumb: shown once a table row was clicked; each step can be undone. -->
	<nav v-if="drill.steps.value.length" class="ehs-drill" data-test="drill-bar" :aria-label="s.ui.drillClear">
		<button type="button" class="ehs-drill__step" data-test="drill-all" @click="drill.popTo(0)">{{ s.ui.drillAll }}</button>
		<template v-for="(step, i) in drill.steps.value" :key="step.dim">
			<span class="ehs-drill__sep" aria-hidden="true">›</span>
			<button
				v-if="i < drill.steps.value.length - 1"
				type="button"
				class="ehs-drill__step"
				:data-test="`drill-step-${step.dim}`"
				@click="drill.popTo(i + 1)"
			>
				{{ s.label(step.dim) }}: {{ s.value(step.dim, step.value) }}
			</button>
			<span v-else class="ehs-drill__current" :data-test="`drill-step-${step.dim}`">{{ s.label(step.dim) }}: {{ s.value(step.dim, step.value) }}</span>
		</template>
		<button type="button" class="ehs-drill__clear" data-test="drill-clear" :aria-label="s.ui.drillClear" :title="s.ui.drillClear" @click="drill.popTo(0)">×</button>
	</nav>
	<div class="ehs-grid" :class="`ehs-grid--${screen.columns}`">
		<div v-for="(w, i) in screen.widgets" :key="i" class="ehs-cell" :class="`ehs-span-${w.span ?? screen.columns}`">
			<component :is="WIDGETS[w.component]" :widget="w" />
		</div>
	</div>
</template>

<script setup>
import { computed } from 'vue';
import { WIDGETS } from './registry.js';
import SegmentBar from './SegmentBar.vue';
import { provideDrill } from '../composables/useDrill.js';
import { useSkin } from '../skins/context.js';

// Lays out one screen of a skin: a CSS grid where each widget spans `span` of `columns` (default 12).
// Spans map to classes, not inline styles, to keep the CSP free of 'unsafe-inline'.
// Widgets register their data with the collector the shell provides (go headless reads it).
// The grid also owns the screen's drill-down state: the shell keys it by skin, screen and site,
// so a new screen starts undrilled.
// segmentBar: false in the all heads tiles, where one shared bar sits above every head.
defineProps({ screen: { type: Object, required: true }, segmentBar: { type: Boolean, default: true } });
const drill = provideDrill();
const skin = useSkin();
const s = computed(() => skin.value);
</script>
