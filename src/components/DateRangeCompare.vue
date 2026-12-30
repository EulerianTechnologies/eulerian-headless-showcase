<template>
	<div class="ehs-range">
		<label class="ehs-range__preset">
			<span class="ehs-range__label">{{ ui.period }}</span>
			<select data-test="period-preset" :value="period.preset" @change="onPreset($event.target.value)">
				<option v-for="(text, id) in ui.presets" :key="id" :value="id">{{ text }}</option>
			</select>
		</label>
		<span v-if="period.preset !== 'custom'" class="ehs-range__dates">{{ fmt.date(period.period.from) }} – {{ fmt.date(period.period.to) }}</span>
		<span v-else class="ehs-range__custom">
			<input type="date" :min="period.bounds.min" :max="period.period.to" :value="period.period.from" aria-label="From" @change="setFrom($event.target.value)" />
			–
			<input type="date" :min="period.period.from" :max="period.bounds.max" :value="period.period.to" aria-label="To" @change="setTo($event.target.value)" />
		</span>
		<label class="ehs-range__compare">
			<input v-model="period.compareOn" data-test="compare" type="checkbox" />
			{{ ui.compare }}
		</label>
	</div>
</template>

<script setup>
import { computed } from 'vue';
import { useSkin } from '../skins/context.js';
import { usePeriodStore } from '../stores/period.js';

const skin = useSkin();
const ui = computed(() => skin.value.ui);
const fmt = computed(() => skin.value.fmt);
const period = usePeriodStore();

function onPreset(id) {
	if (id === 'custom') period.setCustom(period.period);
	else period.setPreset(id);
}
const setFrom = (from) => period.setCustom({ from, to: period.period.to });
const setTo = (to) => period.setCustom({ from: period.period.from, to });
</script>
