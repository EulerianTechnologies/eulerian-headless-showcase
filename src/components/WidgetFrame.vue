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
		<p v-if="drillSkipped && drill?.steps.value.length" class="ehs-widget__notfiltered" data-test="not-filtered">{{ ui.notFiltered }}</p>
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

const props = defineProps({
	kind: { type: String, required: true },
	title: { type: String, default: '' },
	subtitle: { type: String, default: '' },
	bare: { type: Boolean, default: false },
	loading: { type: Boolean, default: false },
	ready: { type: Boolean, default: false },
	error: { type: [String, Object], default: null }, // string, or { unavailable, message }
	filters: { type: Array, default: null },
	drillSkipped: { type: Boolean, default: false }, // the screen's drill-down does not apply here
});

const skin = useSkin();
const ui = computed(() => skin.value.ui);
// Filters behind the numbers shown: the widget's own, plus the screen's drill-down when it applies.
const drill = useDrill();
const shownFilters = computed(() => [...(props.filters ?? []), ...(props.drillSkipped ? [] : drill?.filters.value ?? [])]);
</script>
