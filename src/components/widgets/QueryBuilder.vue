<template>
	<section class="ehs-widget ehs-widget--builder" :class="{ 'ehs-widget--bare': widget.bare }">
		<header v-if="widget.title" class="ehs-widget__head">
			<h3 class="ehs-widget__title">{{ widget.title }}</h3>
		</header>
		<!-- The question: what to measure, split by what, drawn how. -->
		<div class="ehs-qb" data-test="query-builder">
			<div class="ehs-qb__field" role="group" :aria-label="s.ui.qbMeasure">
				<span>{{ s.ui.qbMeasure }}</span>
				<MeasurePicker
					test="qb-metric"
					:label="s.ui.qbMeasure"
					:model-value="choice.metrics[0]"
					:metrics="widget.metrics"
					:can="(m) => can({ metrics: [m, ...choice.metrics.slice(1).filter((x) => x !== m)] })"
					@update:model-value="setMetric(0, $event)"
				/>
			</div>
			<div class="ehs-qb__field" role="group" :aria-label="s.ui.qbAnd">
				<span>{{ s.ui.qbAnd }}</span>
				<!-- A second measure shares the chart (second axis); a breakdown keeps one measure. -->
				<MeasurePicker
					test="qb-metric2"
					allow-none
					:label="s.ui.qbAnd"
					:disabled="!!choice.breakdown"
					:model-value="choice.metrics[1] ?? null"
					:metrics="widget.metrics.filter((x) => x !== choice.metrics[0])"
					:can="(m) => can({ metrics: [choice.metrics[0], m] })"
					@update:model-value="setMetric(1, $event)"
				/>
			</div>
			<label class="ehs-qb__field">
				<span>{{ s.ui.qbGroupBy }}</span>
				<select data-test="qb-breakdown" :value="choice.breakdown ?? ''" @change="setBreakdown($event.target.value || null)">
					<option value="">{{ s.ui.none }}</option>
					<option v-for="d in widget.dimensions" :key="d" :value="d" :disabled="!can({ breakdown: d, metrics: choice.metrics.slice(0, 1) })">{{ s.label(d) }}</option>
				</select>
			</label>
			<div class="ehs-qb__field" role="group" :aria-label="s.ui.qbChart">
				<span>{{ s.ui.qbChart }}</span>
				<div class="ehs-qb__toggle">
					<button
						v-for="c in charts"
						:key="c"
						type="button"
						class="ehs-qb__btn"
						:class="{ 'is-active': choice.chart === c }"
						:data-test="`qb-chart-${c}`"
						:aria-pressed="choice.chart === c"
						:disabled="c === 'table' && !choice.breakdown"
						:title="c === 'table' && !choice.breakdown ? s.ui.qbTableNeeds : null"
						@click="choice.chart = c"
					>
						{{ s.ui.qbCharts[c] }}
					</button>
				</div>
			</div>
			<label v-if="overTime" class="ehs-qb__field">
				<span>{{ s.ui.qbInterval }}</span>
				<select v-model="choice.interval" data-test="qb-interval">
					<option v-for="g in INTERVALS" :key="g" :value="g" :disabled="!can({ interval: g })">{{ s.ui.qbIntervals[g] }}</option>
				</select>
			</label>
			<div class="ehs-qb__share">
				<button type="button" class="ehs-qb__btn ehs-qb__copy" data-test="qb-copy-link" @click="copyLink">{{ copied ? s.ui.qbLinkCopied : s.ui.qbCopyLink }}</button>
				<span class="ehs-sr" aria-live="polite">{{ copied ? s.ui.qbLinkCopied : '' }}</span>
				<!-- No clipboard access (an insecure context, a refused permission): the link to copy by hand. -->
				<input v-if="manualLink" class="ehs-qb__link" data-test="qb-link" type="text" readonly :value="manualLink" :aria-label="s.ui.qbCopyLink" @focus="$event.target.select()" />
			</div>
		</div>
		<!-- The answer: a regular widget, so segments, drill-down and go headless all apply. -->
		<component :is="WIDGETS[inner.component]" :key="innerKey" :widget="inner" />
	</section>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { WIDGETS } from '../registry.js';
import MeasurePicker from '../MeasurePicker.vue';
import { useSkin } from '../../skins/context.js';
import { widgetQuery } from '../../skins/widgetQuery.js';
import { supports } from '../../data/source.js';
import { usePeriodStore } from '../../stores/period.js';
import { CHARTS, INTERVALS, initialChoice, fixChoice, builderWidget } from '../../skins/queryBuilder.js';
import { encodeShare, decodeShare } from '../../skins/share.js';
import { parseFormula } from '../../data/formulas.js';
import { useSegmentsStore, ALL_ID } from '../../stores/segments.js';
import { useSessionStore } from '../../stores/session.js';

// Options (skin.yml): metrics (offered measures), dimensions (offered "group by" dimensions),
// charts (subset of line, bar, table; default all), start ({ metrics, breakdown, chart,
// interval }: the first question shown), top (series or bars kept with a breakdown), height.
const props = defineProps({ widget: { type: Object, required: true } });
const ctx = useSkin();
const s = computed(() => ctx.value);
const period = usePeriodStore();

const charts = computed(() => props.widget.charts ?? CHARTS);
const choice = reactive(initialChoice(props.widget));
const inner = computed(() => builderWidget(props.widget, choice));
// A new chart kind is a new component; same kind, new options: the widget re-queries by itself.
const innerKey = computed(() => inner.value.component);
const overTime = computed(() => inner.value.component === 'TimeSeriesChart');

/** Can the data layer answer the choice with this change? Dead options are disabled. */
function can(change) {
	const w = builderWidget(props.widget, { ...choice, ...change });
	return widgetQuery(w, { period: period.period, compare: null }).every((q) => supports(q));
}

// --- Shareable link: the question, the picked segments and the period live in the page address.
const route = useRoute();
const router = useRouter();
const segments = useSegmentsStore();

/** A measure the skin offers: one of its metrics, or a formula between two of them. */
const offered = (m) => {
	const f = parseFormula(m);
	return f ? props.widget.metrics.includes(f.num) && props.widget.metrics.includes(f.den) : props.widget.metrics.includes(m);
};
const sameSegment = (a, b) => a.name === b.name && JSON.stringify(a.conditions) === JSON.stringify(b.conditions);

/** Applies a decoded link; parts this builder does not offer are ignored. */
function applyShared(shared) {
	const c = shared.choice;
	if (c.metrics.every(offered) && (c.breakdown === null || (props.widget.dimensions ?? []).includes(c.breakdown)) && charts.value.includes(c.chart)) {
		Object.assign(choice, fixChoice(c));
	}
	// The link's segments replace the current pick; a segment already in the list is reused.
	segments.clear();
	for (const seg of shared.segments) {
		if (seg.all) segments.toggle(ALL_ID);
		else segments.toggle(segments.list.find((x) => sameSegment(x, seg))?.id ?? segments.save(seg));
	}
	const p = shared.period;
	if (p?.preset) period.setPreset(p.preset);
	else if (p && p.from >= period.bounds.min && p.to <= period.bounds.max) period.setCustom(p);
}
const incoming = typeof route.query.q === 'string' ? decodeShare(route.query.q) : null;
if (incoming) applyShared(incoming);

const link = computed(() =>
	encodeShare({ choice, segments: segments.chosen, period: { preset: period.preset, ...period.period } }),
);
/** The full address of this exact view. */
const shareUrl = () => new URL(router.resolve({ name: route.name, params: route.params, query: { skin: ctx.value.skin.id, q: link.value } }).href, window.location.href).toString();

// Demo: every change rewrites the address (replace: no history entry per click), so the page
// address is always the link to this view. Live: segments may hold the site's own values (campaign
// codes, page names), which should not stay in the browser's history, so the address stays clean
// and "Copy link" builds the link on demand. A link opened in live mode is applied, then dropped.
const live = computed(() => useSessionStore().mode === 'live');
watch(
	[link, live],
	([q, isLive]) => {
		const { q: _q, skin: _s, ...rest } = route.query;
		if (isLive) {
			if (_q !== undefined || _s !== undefined) router.replace({ query: rest });
		} else if (_q !== q || _s !== ctx.value.skin.id) router.replace({ query: { ...rest, skin: ctx.value.skin.id, q } });
	},
	{ immediate: true },
);

const copied = ref(false);
const manualLink = ref('');
async function copyLink() {
	const url = shareUrl();
	try {
		await navigator.clipboard.writeText(url);
		copied.value = true;
		setTimeout(() => (copied.value = false), 2000);
	} catch {
		manualLink.value = url;
	}
}

function setMetric(i, m) {
	const next = [...choice.metrics];
	if (m) next[i] = m;
	else next.splice(i, 1);
	choice.metrics = [...new Set(next)];
}
function setBreakdown(d) {
	choice.breakdown = d;
	Object.assign(choice, fixChoice(choice));
}
</script>
