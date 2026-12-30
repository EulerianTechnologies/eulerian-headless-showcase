<template>
	<div class="ehs-segbar" data-test="segment-bar" @keydown.esc="open && close()">
		<button
			ref="toggleEl"
			type="button"
			class="ehs-segbar__toggle"
			data-test="segments-toggle"
			aria-controls="ehs-segpanel"
			:aria-expanded="open"
			@click="togglePanel"
		>
			{{ ui.segments }}<span v-if="segments.selected.length" class="ehs-sr">: </span><span v-if="segments.selected.length" class="ehs-segbar__count">{{ segments.selected.length }}</span>
		</button>
		<!-- Picked segments, in their comparison colours; × unpicks one. -->
		<span v-for="(seg, i) in segments.chosen" :key="seg.id" class="ehs-segchip" :data-test="`seg-chip-${seg.id}`" :title="segmentSummary(seg, s)">
			<span class="ehs-segdot" :class="`ehs-segdot--${i + 1}`" aria-hidden="true"></span>
			{{ segmentName(seg, ui) }}
			<button type="button" class="ehs-segchip__remove" :aria-label="`${ui.drillClear}: ${segmentName(seg, ui)}`" @click="segments.toggle(seg.id)">×</button>
		</span>

		<div v-if="open" id="ehs-segpanel" ref="panelEl" class="ehs-segpanel" data-test="segment-panel">
			<!-- List: pick up to MAX_SELECTED; one filters the screen, more compare. -->
			<template v-if="!draft">
				<p class="ehs-segpanel__hint">{{ ui.segmentHint }}</p>
				<ul class="ehs-segpanel__list">
					<li class="ehs-segpanel__item">
						<label>
							<input type="checkbox" data-test="seg-pick-all" :checked="isPicked(ALL_ID)" :disabled="full && !isPicked(ALL_ID)" @change="segments.toggle(ALL_ID)" />
							{{ ui.segmentAll }}
						</label>
					</li>
					<li v-for="seg in segments.list" :key="seg.id" class="ehs-segpanel__item">
						<label>
							<input type="checkbox" :data-test="`seg-pick-${seg.id}`" :checked="isPicked(seg.id)" :disabled="full && !isPicked(seg.id)" @change="segments.toggle(seg.id)" />
							<span class="ehs-segpanel__name">{{ seg.name }}</span>
							<small class="ehs-segpanel__summary">{{ segmentSummary(seg, s) }}</small>
						</label>
						<span class="ehs-segpanel__actions">
							<button type="button" class="ehs-segpanel__link" :data-test="`seg-edit-${seg.id}`" @click="edit(seg)">{{ ui.segmentEdit }}</button>
							<button type="button" class="ehs-segpanel__link" :data-test="`seg-delete-${seg.id}`" @click="remove(seg.id)">{{ ui.segmentDelete }}</button>
						</span>
					</li>
				</ul>
				<div class="ehs-segpanel__foot">
					<button type="button" class="ehs-segpanel__btn" data-test="seg-new" @click="edit(null)">{{ ui.segmentNew }}</button>
					<button type="button" class="ehs-segpanel__link" @click="close">{{ ui.segmentCancel }}</button>
				</div>
			</template>

			<!-- Builder: a name and conditions, all of which must hold. -->
			<form v-else class="ehs-segform" data-test="segment-form" @submit.prevent="save">
				<label class="ehs-segform__name">
					<span>{{ ui.segmentName }}</span>
					<input v-model="draft.name" data-test="seg-name" type="text" maxlength="40" />
				</label>
				<fieldset v-for="(c, i) in draft.conditions" :key="c.key" class="ehs-segform__cond" :data-test="`seg-cond-${i}`">
					<legend v-if="i > 0" class="ehs-segform__and">{{ ui.segmentAnd }}</legend>
					<legend v-else class="ehs-sr">{{ s.label(c.dim) }}</legend>
					<div class="ehs-segform__row">
						<select data-test="seg-dim" :value="c.dim" :aria-label="ui.dimensions" @change="setDim(c, $event.target.value)">
							<option v-for="d in dims" :key="d" :value="d">{{ s.label(d) }}</option>
						</select>
						<select v-model="c.op" data-test="seg-op" :aria-label="ui.segmentIs">
							<option value="is">{{ conditionVerb({ dim: c.dim, op: 'is' }, ui) }}</option>
							<option value="isNot">{{ conditionVerb({ dim: c.dim, op: 'isNot' }, ui) }}</option>
						</select>
						<button type="button" class="ehs-segpanel__link" :aria-label="ui.segmentDelete" @click="draft.conditions.splice(i, 1)">×</button>
					</div>
					<p v-if="!values[c.dim]" class="ehs-segform__loading">{{ ui.loading }}</p>
					<div v-else class="ehs-segform__values" role="group" :aria-label="s.label(c.dim)">
						<label v-for="v in valuesFor(c)" :key="String(v)" class="ehs-segform__value">
							<input type="checkbox" :data-test="`seg-value-${v}`" :checked="c.values.includes(v)" @change="toggleValue(c, v)" />
							{{ s.value(c.dim, v) }}
						</label>
					</div>
					<p v-if="c.values.length && limited(c)" class="ehs-segform__warn" data-test="seg-limited">{{ ui.segmentLimited }}</p>
				</fieldset>
				<button type="button" class="ehs-segpanel__link" data-test="seg-add-cond" @click="addCondition">+ {{ ui.segmentAdd }}</button>
				<p v-if="formError" class="ehs-segform__error" role="alert">{{ formError }}</p>
				<div class="ehs-segpanel__foot">
					<button type="submit" class="ehs-segpanel__btn" data-test="seg-save">{{ ui.segmentSave }}</button>
					<button type="button" class="ehs-segpanel__link" @click="backToList">{{ ui.segmentCancel }}</button>
				</div>
			</form>
		</div>
	</div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { useSkin } from '../skins/context.js';
import { useSegmentsStore, segmentFilters, segmentError, SEGMENT_DIMENSIONS, MAX_SELECTED, ALL_ID } from '../stores/segments.js';
import { usePeriodStore } from '../stores/period.js';
import { query, supports } from '../data/source.js';
import { segmentName, segmentSummary, conditionVerb } from '../skins/segments.js';

// Segment picker and builder, at the top of every screen. Segments belong to the session, not
// to the screen: they stay picked across screens and heads, like the period.
const ctx = useSkin();
const s = computed(() => ctx.value);
const ui = computed(() => ctx.value.ui);
const segments = useSegmentsStore();
const period = usePeriodStore();

const open = ref(false);
const draft = ref(null); // the segment being edited: { id?, name, conditions: [{ key, dim, op, values }] }
const formError = ref('');
const full = computed(() => segments.selected.length >= MAX_SELECTED);
const isPicked = (id) => segments.selected.includes(id);

// Focus follows the panel: into it on open, back to the Segments button on close, and to a
// control that still exists when the one used disappears (Edit, Save, Cancel, Delete).
const focusIn = (sel) => nextTick(() => (panelEl.value?.querySelector(sel) ?? panelEl.value?.querySelector('input, button'))?.focus());
async function togglePanel() {
	if (open.value) return close();
	open.value = true;
	focusIn('input');
}
function close({ refocus = true } = {}) {
	open.value = false;
	draft.value = null;
	if (refocus) toggleEl.value?.focus();
}
function backToList() {
	draft.value = null;
	focusIn('[data-test=seg-new]');
}
function remove(id) {
	segments.remove(id);
	focusIn('[data-test=seg-new]');
}

// A press outside the open panel closes it (an unsaved segment draft is dropped, as with Cancel).
// mousedown, not click: a click inside can re-render the panel (Edit, Save), and by the time the
// click event arrives its target may no longer be inside it. The Segments button keeps its toggle.
const panelEl = ref(null);
const toggleEl = ref(null);
function onOutside(e) {
	if (panelEl.value?.contains(e.target) || toggleEl.value?.contains(e.target)) return;
	close({ refocus: false }); // the press already put the focus where the user wanted it
}
watch(open, (isOpen) => {
	if (isOpen) document.addEventListener('mousedown', onOutside);
	else document.removeEventListener('mousedown', onOutside);
});
onBeforeUnmount(() => document.removeEventListener('mousedown', onOutside));

// Dimensions the active source can split by (a live site may not declare city or country).
const probe = (extra) => ({ metrics: ['sessions'], period: period.period, ...extra });
const dims = computed(() => SEGMENT_DIMENSIONS.filter((d) => supports(probe({ dimensions: [d] }))));

// Values offered for a dimension: its top values for the current period, by visits. Loaded once
// per dimension while the panel is open; values already in a condition always stay listed.
const values = reactive({});
async function loadValues(dim) {
	if (values[dim]) return;
	try {
		const r = await query(probe({ dimensions: [dim], sort: { by: 'sessions', dir: 'desc' }, limit: 50 }));
		values[dim] = r.rows.map((row) => row[dim]).filter((v) => v !== null);
	} catch {
		values[dim] = [];
	}
}
watch(
	() => draft.value?.conditions.map((c) => c.dim) ?? [],
	(list) => list.forEach(loadValues),
	{ immediate: true },
);
// A new period may hold other values.
watch(() => period.period, () => Object.keys(values).forEach((k) => delete values[k]));

const valuesFor = (c) => [...new Set([...c.values, ...(values[c.dim] ?? [])])];

/** True when a site-wide query cannot take the condition: some widgets will ignore it. */
const limited = (c) => !supports(probe({ filters: segmentFilters({ conditions: [c] }) }));

let condKey = 0;
const condition = (c = {}) => ({ key: ++condKey, dim: c.dim ?? dims.value[0], op: c.op ?? 'is', values: [...(c.values ?? [])] });

function edit(seg) {
	formError.value = '';
	draft.value = seg
		? { id: seg.id, name: seg.name, conditions: seg.conditions.map(condition) }
		: { name: '', conditions: [condition()] };
	focusIn('[data-test=seg-name]');
}
function addCondition() {
	draft.value.conditions.push(condition({ dim: dims.value.find((d) => !draft.value.conditions.some((c) => c.dim === d)) }));
}
function setDim(c, dim) {
	c.dim = dim;
	c.values = [];
}
function toggleValue(c, v) {
	c.values = c.values.includes(v) ? c.values.filter((x) => x !== v) : [...c.values, v];
}
function save() {
	const seg = { ...draft.value, conditions: draft.value.conditions.map(({ dim, op, values: vs }) => ({ dim, op, values: vs })) };
	const err = segmentError(seg);
	if (err) {
		formError.value = err;
		return;
	}
	const id = segments.save(seg);
	// A new segment is picked right away: that is why it was made.
	if (!seg.id && !isPicked(id)) segments.toggle(id);
	backToList();
}
</script>
