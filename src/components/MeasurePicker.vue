<template>
	<!-- One measure of the query builder: a metric, or a formula "a ÷ b" between two of them. -->
	<span class="ehs-measure">
		<select :data-test="test" :value="selectValue" :disabled="disabled" :aria-label="label" @change="pick($event.target.value)">
			<option v-if="allowNone" value="">{{ s.ui.none }}</option>
			<option v-for="m in metrics" :key="m" :value="m" :disabled="!can(m)">{{ s.label(m) }}</option>
			<option :value="FORMULA">{{ s.ui.qbFormula }}</option>
		</select>
		<span v-if="formula" class="ehs-measure__formula" :data-test="`${test}-formula`">
			<select :data-test="`${test}-num`" :value="formula.num" :aria-label="s.ui.qbNumerator" @change="emitFormula({ num: $event.target.value })">
				<option v-for="m in metrics" :key="m" :value="m" :disabled="!can(formulaId(m, formula.den, formula.percent))">{{ s.label(m) }}</option>
			</select>
			<span class="ehs-measure__op" aria-hidden="true">÷</span>
			<select :data-test="`${test}-den`" :value="formula.den" :aria-label="s.ui.qbDenominator" @change="emitFormula({ den: $event.target.value })">
				<option v-for="m in metrics" :key="m" :value="m" :disabled="m === formula.num || !can(formulaId(formula.num, m, formula.percent))">{{ s.label(m) }}</option>
			</select>
			<label class="ehs-measure__pct">
				<input type="checkbox" :aria-label="s.ui.qbPercent" :data-test="`${test}-pct`" :checked="formula.percent" @change="emitFormula({ percent: $event.target.checked })" />
				%
			</label>
		</span>
	</span>
</template>

<script setup>
import { computed } from 'vue';
import { useSkin } from '../skins/context.js';
import { parseFormula, formulaId } from '../data/formulas.js';

// modelValue: a metric id, a formula id ("revenue/users", "conversions/sessions%") or null.
// metrics: the plain metrics offered. can(id): whether the data layer can answer that measure
// with the rest of the question (dead options are disabled).
const props = defineProps({
	modelValue: { type: String, default: null },
	metrics: { type: Array, required: true },
	can: { type: Function, default: () => true },
	allowNone: { type: Boolean, default: false },
	disabled: { type: Boolean, default: false },
	label: { type: String, default: '' },
	test: { type: String, default: 'measure' },
});
const emit = defineEmits(['update:modelValue']);
const ctx = useSkin();
const s = computed(() => ctx.value);

const FORMULA = '__formula';
const formula = computed(() => parseFormula(props.modelValue));
const selectValue = computed(() => (formula.value ? FORMULA : (props.modelValue ?? '')));

function pick(v) {
	if (v === FORMULA) {
		// A first formula: a classic ratio when offered (revenue per user, sales per visit),
		// otherwise the second metric over the first.
		const has = (a, b) => props.metrics.includes(a) && props.metrics.includes(b);
		const pair = [['revenue', 'users'], ['conversions', 'sessions'], ['pageviews', 'sessions']].find(([a, b]) => has(a, b) && props.can(formulaId(a, b)));
		const [num, den] = pair ?? [props.metrics[1] ?? props.metrics[0], props.metrics[0]];
		emit('update:modelValue', formulaId(num, den));
	} else emit('update:modelValue', v || null);
}
function emitFormula(change) {
	const f = { ...formula.value, ...change };
	emit('update:modelValue', formulaId(f.num, f.den, f.percent));
}
</script>
