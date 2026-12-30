<template>
	<section class="ehs-headless" aria-labelledby="ehs-headless-title" data-test="headless">
		<header class="ehs-headless__head">
			<div>
				<h2 id="ehs-headless-title">Headless · {{ screenTitle }}</h2>
				<p>
					The {{ skinLabel }} head is gone; this is what it was drawing. {{ widgets.length }} widgets,
					{{ queryCount }} neutral queries, {{ mode === 'live' ? 'answered by the Eulerian API' : 'answered by the synthetic demo vault' }}.
				</p>
			</div>
			<button type="button" class="ehs-btn ehs-btn--primary" data-test="head-back" @click="$emit('back')">Bring the head back</button>
		</header>

		<article v-for="(w, i) in widgets" :key="i" class="ehs-headless__widget">
			<h3>{{ w.widget.title || w.widget.component }} <small>{{ w.widget.component }}</small></h3>
			<div v-for="(r, j) in w.results" :key="j" class="ehs-headless__query">
				<details :open="i === 0 && j === 0">
					<summary>Neutral query</summary>
					<pre data-test="neutral-query">{{ pretty(r.meta.query) }}</pre>
				</details>
				<details v-if="r.meta.request" :open="i === 0 && j === 0">
					<summary>Request sent to Eulerian ({{ r.meta.request.length }} {{ r.meta.request.length === 1 ? 'report' : 'reports' }})</summary>
					<pre data-test="live-request">{{ pretty(r.meta.request) }}</pre>
				</details>
				<div class="ehs-headless__tablewrap">
					<table class="ehs-headless__table">
						<thead>
							<tr><th v-for="c in r.columns" :key="c.id" :class="`is-${c.kind}`">{{ c.id }}</th></tr>
						</thead>
						<tbody>
							<tr v-for="(row, k) in r.rows.slice(0, MAX_ROWS)" :key="k">
								<td v-for="c in r.columns" :key="c.id" :class="`is-${c.kind}`">{{ raw(row[c.id]) }}</td>
							</tr>
						</tbody>
						<tfoot>
							<tr data-test="raw-totals">
								<td v-for="c in r.columns" :key="c.id" :class="`is-${c.kind}`">{{ c.kind === 'metric' ? raw(r.totals[c.id]) : c === r.columns[0] ? 'totals' : '' }}</td>
							</tr>
						</tfoot>
					</table>
				</div>
				<p class="ehs-headless__note">
					{{ r.rows.length }} rows<template v-if="r.rows.length > MAX_ROWS">, first {{ MAX_ROWS }} shown</template><template v-if="r.compare">; comparison period returned {{ r.compare.rows.length }} rows</template>.
				</p>
			</div>
		</article>
	</section>
</template>

<script setup>
import { computed } from 'vue';

// What a skin draws, without the skin: every widget's neutral queries and raw results, read from
// the screen's data collector. Values are shown unformatted (no skin, no locale), as text only.
const props = defineProps({
	entries: { type: Object, required: true }, // Map from provideScreenData()
	screenTitle: { type: String, default: '' },
	skinLabel: { type: String, default: '' },
	mode: { type: String, default: 'demo' },
});
defineEmits(['back']);

const MAX_ROWS = 25;
const widgets = computed(() => [...props.entries.values()]);
const queryCount = computed(() => widgets.value.reduce((n, w) => n + w.queries.length, 0));
const pretty = (v) => JSON.stringify(v, null, 2);
const raw = (v) => (v === null || v === undefined ? 'null' : typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : String(v));
</script>
