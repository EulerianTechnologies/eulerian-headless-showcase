<template>
	<!-- data-filters lets tests (and go headless) know which numbers are filtered subsets. -->
	<section
		class="ehs-widget"
		:class="[`ehs-widget--${kind}`, { 'ehs-widget--bare': bare }]"
		:data-filters="shownFilters.length ? JSON.stringify(shownFilters) : null"
	>
		<header v-if="title" class="ehs-widget__head">
			<h3 class="ehs-widget__title">{{ title }}</h3>
			<span v-if="subtitle" class="ehs-widget__sub">{{ subtitle }}</span>
		</header>
		<!-- Export menu (CSV, Excel, API request) of whatever this widget shows. After the title, so
		     a screen reader meets the widget's name first; positioned in the corner by CSS. -->
		<ExportMenu :title="title" :kind="kind" />
		<p v-if="drillSkipped && hasSelection" class="ehs-widget__notfiltered" data-test="not-filtered">{{ ui.notFiltered }}</p>
		<p v-else-if="notCompared && segments.comparing" class="ehs-widget__notfiltered" data-test="not-compared">{{ ui.notCompared }}</p>
		<div class="ehs-widget__body">
			<p v-if="error?.unavailable" class="ehs-widget__unavailable" data-test="unavailable">
				{{ ui.unavailable }}<small>{{ error.message }}</small>
			</p>
			<p v-else-if="error" class="ehs-widget__error" role="alert">{{ error }}</p>
			<p v-else-if="loading && !ready" class="ehs-widget__loading">{{ ui.loading }}</p>
			<slot v-else />
		</div>
	</section>
</template>

<script setup>
import { computed } from 'vue';
import { useSkin } from '../skins/context.js';
import { useDrill } from '../composables/useDrill.js';
import ExportMenu from './ExportMenu.vue';
import { useSegmentsStore, segmentFilters } from '../stores/segments.js';

const props = defineProps({
	kind: { type: String, required: true },
	title: { type: String, default: '' },
	subtitle: { type: String, default: '' },
	bare: { type: Boolean, default: false },
	loading: { type: Boolean, default: false },
	ready: { type: Boolean, default: false },
	error: { type: [String, Object], default: null }, // string, or { unavailable, message }
	filters: { type: Array, default: null },
	drillSkipped: { type: Boolean, default: false }, // the screen's drill-down or segment does not apply here
	notCompared: { type: Boolean, default: false }, // segments are compared, this widget shows one answer
});

const skin = useSkin();
const ui = computed(() => skin.value.ui);
// Filters behind the numbers shown: the widget's own, plus the screen's drill-down and the picked
// segment when they apply. Compared segments are not listed: each has its own numbers.
const drill = useDrill();
const segments = useSegmentsStore();
const hasSelection = computed(() => !!drill?.steps.value.length || segments.selected.length > 0);
const shownFilters = computed(() => {
	if (props.drillSkipped) return props.filters ?? [];
	const seg = segments.filtering ? segmentFilters(segments.chosen[0]) : [];
	return [...(props.filters ?? []), ...(drill?.filters.value ?? []), ...seg];
});
</script>
