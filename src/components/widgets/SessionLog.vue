<template>
	<WidgetFrame kind="sessions" :title="widget.title" :bare="widget.bare" drill-skipped :loading="loading" :ready="!!all" :error="error">
		<p class="ehs-log__notice" :class="{ 'is-live': live }" data-test="synthetic-notice">
			{{ live ? s.ui.syntheticNotice : s.ui.sessionsLabel }}
		</p>
		<p v-if="all && !inPeriod.length" class="ehs-log__empty">{{ s.ui.logWindow }}</p>
		<ol v-else class="ehs-log" :class="`ehs-log--${widget.layout ?? 'rows'}`">
			<li v-for="v in pageRows" :key="v.session_id" class="ehs-log__visit" :class="{ 'is-open': isOpen(v) }">
				<button type="button" class="ehs-log__summary" :aria-expanded="isOpen(v)" @click="toggle(v)">
					<span class="ehs-log__when">
						<span class="ehs-log__date">{{ s.fmt.date(v.start.slice(0, 10)) }}</span>
						<span class="ehs-log__time">{{ v.start.slice(11, 19) }} UTC</span>
					</span>
					<span class="ehs-log__who">
						<span class="ehs-log__place"><NavIcon name="pin" :size="14" />{{ v.city }}, {{ s.value('country', v.country) }}</span>
						<span class="ehs-log__tech"><NavIcon :name="v.device" :size="14" />{{ s.value('device', v.device) }} · {{ v.browser }} · {{ v.os }}</span>
					</span>
					<span class="ehs-log__from">
						<span class="ehs-log__channel">{{ s.value('channel', v.channel) }}</span>
						<span class="ehs-log__source">{{ v.source }}<template v-if="v.campaign"> · {{ v.campaign }}</template></span>
					</span>
					<span class="ehs-log__stats">
						<span>{{ s.label('pageviews') }}: {{ v.events.filter((e) => e.type === 'page').length }}</span>
						<span>{{ s.fmt.duration(v.events[v.events.length - 1].t) }}</span>
						<span v-if="revenue(v)" class="ehs-log__revenue"><NavIcon name="order" :size="14" />{{ s.fmt.currency(revenue(v)) }}</span>
					</span>
					<span class="ehs-log__visitor">{{ v.returning ? s.ui.returning : s.ui.newVisitor }} · {{ v.visitor_id }}</span>
				</button>
				<ol v-if="isOpen(v)" class="ehs-log__events">
					<li v-for="(e, i) in v.events" :key="i" class="ehs-log__event" :class="`is-${e.type}`">
						<span class="ehs-log__t">{{ clock(e.t) }}</span>
						<span class="ehs-log__ename">{{ e.name }}</span>
						<span v-if="e.url" class="ehs-log__url">{{ e.url }}</span>
						<span v-if="e.params" class="ehs-log__params">{{ params(e.params) }}</span>
						<span v-if="e.type === 'order'" class="ehs-log__url">{{ s.fmt.currency(e.revenue) }}</span>
						<span v-if="e.type === 'lead'" class="ehs-log__url">{{ s.label('lead_revenue') }}: {{ s.fmt.currency(e.amount) }}</span>
					</li>
				</ol>
			</li>
		</ol>
		<div v-if="inPeriod.length > pageSize" class="ehs-table__pager">
			<span aria-live="polite">{{ page * pageSize + 1 }}–{{ Math.min((page + 1) * pageSize, inPeriod.length) }} / {{ inPeriod.length }}</span>
			<button type="button" class="ehs-table__page" :disabled="page === 0" aria-label="Previous page" @click="page--">‹</button>
			<button type="button" class="ehs-table__page" :disabled="(page + 1) * pageSize >= inPeriod.length" aria-label="Next page" @click="page++">›</button>
		</div>
	</WidgetFrame>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import WidgetFrame from '../WidgetFrame.vue';
import NavIcon from '../NavIcon.vue';
import { useSkin } from '../../skins/context.js';
import { sessionLog } from '../../data/source.js';
import { usePeriodStore } from '../../stores/period.js';
import { useSessionStore } from '../../stores/session.js';
import { registerExport } from '../../export/registry.js';

// Options (skin.yml): pageSize (default 20), expanded (open every visit), layout (rows | cards).
// The log is synthetic in both modes (v1); in live mode it says so on screen.
const props = defineProps({ widget: { type: Object, required: true } });
const skin = useSkin();
const s = computed(() => skin.value);
const period = usePeriodStore();
const live = computed(() => useSessionStore().mode === 'live');

const all = ref(null);
const loading = ref(true);
const error = ref(null);

onMounted(async () => {
	try {
		const src = sessionLog();
		const meta = await src.meta();
		const pages = await Promise.all(Array.from({ length: meta.dataset.session_log.files }, (_, i) => src.sessions(i + 1)));
		all.value = pages.flat();
	} catch (e) {
		error.value = e.message;
	} finally {
		loading.value = false;
	}
});

// Demo: same shared period as every other widget (dates are UTC days, like the fact tables).
// Live: the log is the synthetic one (labelled on screen), whose dates a live period never
// covers, so it is shown whole rather than filtered to nothing.
const inPeriod = computed(() =>
	live.value ? (all.value ?? []) : (all.value ?? []).filter((v) => v.start.slice(0, 10) >= period.period.from && v.start.slice(0, 10) <= period.period.to),
);

const page = ref(0);
const pageSize = computed(() => props.widget.pageSize ?? 20);
const pageRows = computed(() => inPeriod.value.slice(page.value * pageSize.value, (page.value + 1) * pageSize.value));
watch(() => period.period, () => (page.value = 0));

const open = ref(new Set());
const isOpen = (v) => props.widget.expanded || open.value.has(v.session_id);
function toggle(v) {
	const next = new Set(open.value);
	next.has(v.session_id) ? next.delete(v.session_id) : next.add(v.session_id);
	open.value = next;
}

// Export: the sessions of the period (every page of the log, not only the one on screen).
registerExport(
	computed(() => ({
		kind: 'table',
		columns: ['Start (UTC)', s.value.ui.visitor, s.value.ui.returning, s.value.label('country'), s.value.label('city'), s.value.label('device'), s.value.label('browser'), s.value.label('os'), s.value.label('channel'), s.value.label('source'), s.value.label('campaign'), s.value.label('pageviews'), `${s.value.ui.duration} (s)`, s.value.label('revenue')],
		rows: inPeriod.value.map((v) => [
			v.start,
			v.visitor_id,
			v.returning ? 'yes' : 'no',
			s.value.value('country', v.country),
			v.city,
			s.value.value('device', v.device),
			v.browser,
			v.os,
			s.value.value('channel', v.channel),
			v.source,
			v.campaign ?? '',
			v.events.filter((e) => e.type === 'page').length,
			v.events[v.events.length - 1].t,
			revenue(v),
		]),
	})),
);

const revenue = (v) => v.events.filter((e) => e.type === 'order').reduce((a, e) => a + e.revenue, 0);
const clock = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
const params = (p) => Object.entries(p).map(([k, v]) => `${k}: ${v}`).join(', ');
</script>
