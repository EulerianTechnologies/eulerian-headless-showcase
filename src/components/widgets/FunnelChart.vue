<template>
	<WidgetFrame
		kind="funnel"
		:title="widget.title"
		:bare="widget.bare"
		:filters="widget.filters"
		:drill-skipped="drillSkipped"
		:not-compared="notCompared"
		:loading="loading"
		:ready="!!series.length"
		:error="error"
	>
		<div class="ehs-funnel">
			<div v-if="widget.editable" class="ehs-funnel__tools">
				<button type="button" class="ehs-funnel__edit" data-test="funnel-edit" :aria-expanded="editing" @click="toggleEdit">
					{{ editing ? s.ui.funnelDone : s.ui.funnelEdit }}
				</button>
			</div>

			<!-- Step editor: values of the dimension (top values of the period), order, final metric. -->
			<div v-if="editing" ref="editor" class="ehs-funnel__editor" data-test="funnel-editor">
				<p class="ehs-sr" aria-live="polite">{{ announce }}</p>
				<ol class="ehs-funnel__editsteps">
					<li v-for="(v, i) in choice.steps" :key="i" class="ehs-funnel__editstep">
						<span class="ehs-funnel__num">{{ i + 1 }}</span>
						<select :value="v" :data-test="`funnel-step-${i}`" :aria-label="`${s.ui.funnelStep} ${i + 1}`" @change="setStep(i, $event.target.value)">
							<option v-for="o in optionsFor(v)" :key="o" :value="o">{{ s.value(widget.dimension, o) }}</option>
						</select>
						<button type="button" class="ehs-funnel__icon" :data-test="`funnel-up-${i}`" :aria-label="`${s.ui.funnelUp}: ${i + 1}`" :disabled="i === 0" @click="move(i, -1)">↑</button>
						<button type="button" class="ehs-funnel__icon" :data-test="`funnel-down-${i}`" :aria-label="`${s.ui.funnelDown}: ${i + 1}`" :disabled="i === choice.steps.length - 1" @click="move(i, 1)">↓</button>
						<button
							type="button"
							class="ehs-funnel__icon"
							:data-test="`funnel-remove-${i}`"
							:aria-label="`${s.ui.funnelRemove}: ${i + 1}`"
							:disabled="choice.steps.length <= MIN_FUNNEL_STEPS"
							@click="removeStep(i)"
						>
							×
						</button>
					</li>
				</ol>
				<div class="ehs-funnel__editfoot">
					<button type="button" class="ehs-funnel__edit" data-test="funnel-add" :disabled="choice.steps.length >= MAX_FUNNEL_STEPS || !spare" @click="choice.steps.push(spare)">
						{{ s.ui.funnelAdd }}
					</button>
					<label v-if="finals.length" class="ehs-funnel__final">
						<span>{{ s.ui.funnelFinal }}</span>
						<select v-model="choice.final" data-test="funnel-final">
							<option :value="null">{{ s.ui.none }}</option>
							<option v-for="m in finals" :key="m" :value="m">{{ s.label(m) }}</option>
						</select>
					</label>
				</div>
			</div>

			<ol class="ehs-funnel__steps" data-test="funnel-steps">
				<li v-for="(step, i) in rows" :key="step.key" class="ehs-funnel__step" :data-step="step.key">
					<div class="ehs-funnel__head">
						<span class="ehs-funnel__num">{{ i + 1 }}</span>
						<span class="ehs-funnel__name">{{ step.kind === 'metric' ? s.label(step.key) : s.value(widget.dimension, step.key) }}</span>
						<span class="ehs-funnel__unit">{{ s.label(step.kind === 'metric' ? step.key : metric) }}</span>
					</div>
					<div v-for="(line, k) in step.lines" :key="k" class="ehs-funnel__line">
						<span v-if="line.segment" class="ehs-funnel__seg" :title="line.segment">
							<span class="ehs-segdot" :class="`ehs-segdot--${k + 1}`" aria-hidden="true"></span>{{ line.segment }}
						</span>
						<span class="ehs-funnel__track">
							<span class="ehs-funnel__bar" :class="`ehs-funnel__bar--${(k % 4) + 1}`" :style="{ width: `${width(line)}%` }"></span>
						</span>
						<span class="ehs-funnel__count" data-test="funnel-count" :data-raw="line.count ?? ''">{{ line.count === null ? '–' : s.metric(step.kind === 'metric' ? step.key : metric, line.count) }}</span>
						<span class="ehs-funnel__ratio" :title="i > 0 && line.ofFirst !== null ? `${s.fmt.percent(line.ofFirst)} ${s.ui.funnelOfFirst}` : null">
							<template v-if="i > 0 && line.ofPrevious !== null">{{ s.fmt.percent(line.ofPrevious) }} {{ s.ui.funnelOfPrevious }}</template>
						</span>
						<span v-if="line.previous !== undefined" class="ehs-funnel__delta" :class="deltaClass(step.kind === 'metric' ? step.key : metric, change(line.count, line.previous))">
							{{ deltaText(change(line.count, line.previous), s.fmt) }} <span class="ehs-kpi__vs">{{ s.ui.vsPrevious }}</span>
						</span>
					</div>
				</li>
			</ol>
			<p class="ehs-funnel__note" data-test="funnel-note">{{ s.ui.funnelNote }}</p>
		</div>
	</WidgetFrame>
</template>

<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue';
import WidgetFrame from '../WidgetFrame.vue';
import { useSkin } from '../../skins/context.js';
import { useWidgetData } from '../../composables/useWidgetData.js';
import { registerExport } from '../../export/registry.js';
import { query } from '../../data/source.js';
import { usePeriodStore } from '../../stores/period.js';
import { funnelSteps, barWidths, MAX_FUNNEL_STEPS, MIN_FUNNEL_STEPS } from '../../skins/funnel.js';
import { segmentName } from '../../skins/segments.js';
import { change, deltaText, deltaClass } from '../../skins/compare.js';

// Options (skin.yml): dimension (page_group by default in skins), steps (2–6 values of it),
// metric (counted per step, default sessions: visits that viewed the step), final (optional last
// step: a metric such as conversions), finals (final metrics the user may pick), editable.
const props = defineProps({ widget: { type: Object, required: true } });
const skin = useSkin();
const s = computed(() => skin.value);
const period = usePeriodStore();
const metric = computed(() => props.widget.metric ?? 'sessions');

// The user's steps (editable widgets); the skin's until changed. Reset when the widget changes.
const choice = reactive({ steps: [...props.widget.steps], final: props.widget.final ?? null });
watch(
	() => props.widget,
	(w) => Object.assign(choice, { steps: [...w.steps], final: w.final ?? null }),
);
const effective = computed(() => ({ ...props.widget, steps: [...choice.steps], final: choice.final }));
const finals = computed(() => [...new Set([...(props.widget.finals ?? []), ...(props.widget.final ? [props.widget.final] : [])])]);

const { results, variants, loading, error, drillSkipped, notCompared } = useWidgetData(() => effective.value, { compare: true });

// One series per compared segment, or the single answer (with the previous period when asked).
const series = computed(() => {
	const w = effective.value;
	if (variants.value) return variants.value.map((v) => ({ segment: segmentName(v.segment, s.value.ui), steps: funnelSteps(w, v.results[0], v.results[1]) }));
	if (!results.value[0]) return [];
	const steps = funnelSteps(w, results.value[0], results.value[1]);
	const prev = results.value[0].compare ? funnelSteps(w, results.value[0], results.value[1], 'compare') : null;
	return [{ segment: null, steps, prev }];
});
const width = computed(() => barWidths(series.value.map((x) => x.steps)));

// Steps as rows, each with one line per series.
const rows = computed(() => {
	const first = series.value[0]?.steps ?? [];
	return first.map((step, i) => ({
		key: step.key,
		kind: step.kind,
		lines: series.value.map((x) => ({ segment: x.segment, ...x.steps[i], ...(x.prev ? { previous: x.prev[i].count } : {}) })),
	}));
});

// --- Editing: the dimension's top values for the period (fetched when the editor opens).
const editing = ref(false);
const values = ref([]);
async function toggleEdit() {
	editing.value = !editing.value;
	if (!editing.value || values.value.length) return;
	try {
		const r = await query({ metrics: ['sessions'], dimensions: [props.widget.dimension], period: period.period, sort: { by: 'sessions', dir: 'desc' }, limit: 50 });
		values.value = r.rows.map((x) => String(x[props.widget.dimension]));
	} catch {
		values.value = []; // the editor still offers the current steps
	}
}
const optionsFor = (v) => [...new Set([v, ...values.value])];
const spare = computed(() => values.value.find((v) => !choice.steps.includes(v)) ?? null);
function setStep(i, v) {
	choice.steps.splice(i, 1, v);
}
// Keyboard users keep their place: after a move the focus follows the step (on the same arrow,
// or the other one at either end) and the new position is announced; after a removal it goes to
// the step now in that place.
const editor = ref(null);
const announce = ref('');
const focusTest = (...tests) =>
	nextTick(() => {
		for (const t of tests) {
			const el = editor.value?.querySelector(`[data-test="${t}"]`);
			if (el && !el.disabled) return el.focus();
		}
	});
function move(i, d) {
	const [x] = choice.steps.splice(i, 1);
	choice.steps.splice(i + d, 0, x);
	const to = i + d;
	announce.value = `${s.value.value(props.widget.dimension, x)}: ${s.value.ui.funnelStep} ${to + 1}`;
	focusTest(d < 0 ? `funnel-up-${to}` : `funnel-down-${to}`, d < 0 ? `funnel-down-${to}` : `funnel-up-${to}`);
}
function removeStep(i) {
	choice.steps.splice(i, 1);
	const at = Math.min(i, choice.steps.length - 1);
	focusTest(`funnel-step-${at}`);
}

// Export: the steps as shown (the raw query rows would lose the order and the ratios).
registerExport(
	computed(() => {
		if (!series.value.length) return null;
		const ui = s.value.ui;
		const seg = series.value.some((x) => x.segment);
		const prev = series.value.some((x) => x.prev);
		return {
			kind: 'table',
			columns: [...(seg ? [ui.segments] : []), ui.funnelStep, s.value.label(props.widget.dimension), ui.funnelCount, `% ${ui.funnelOfFirst}`, `% ${ui.funnelOfPrevious}`, ...(prev ? [ui.vsPrevious] : [])],
			rows: series.value.flatMap((x) =>
				x.steps.map((st, i) => [
					...(seg ? [x.segment] : []),
					i + 1,
					st.kind === 'metric' ? s.value.label(st.key) : s.value.value(props.widget.dimension, st.key),
					st.count,
					st.ofFirst,
					st.ofPrevious,
					...(prev ? [x.prev?.[i]?.count ?? null] : []),
				]),
			),
		};
	}),
);
</script>
