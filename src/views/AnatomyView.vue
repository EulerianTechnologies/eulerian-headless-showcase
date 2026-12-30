<template>
	<div class="ehs-page">
		<ShowcaseBar />
		<div class="ehs-page__body">
			<h1>Anatomy of a head</h1>
			<p class="ehs-page__lede">
				Each head is two text files: <code>skin.yml</code> (menu, screens, wording, formats) and <code>theme.css</code> (look).
				All {{ rows.length }} heads together weigh {{ kb(totalBytes) }}. The head is a few hundred lines; the value is in the vault.
			</p>

			<h2>The vault</h2>
			<div class="ehs-anatomy__vault" data-test="vault">
				<template v-if="live">
					<p class="ehs-anatomy__fact"><strong>{{ live.site }}</strong><span>live site on {{ live.host }}</span></p>
					<p class="ehs-anatomy__fact"><strong>{{ live.dimensions }}</strong><span>declared Dimension Explorer dimensions</span></p>
				</template>
				<template v-else-if="meta">
					<p class="ehs-anatomy__fact"><strong>{{ n(meta.dataset.sessions) }}</strong><span>sessions in the demo vault</span></p>
					<p class="ehs-anatomy__fact"><strong>{{ n(meta.totals.pageviews) }}</strong><span>page views</span></p>
					<p class="ehs-anatomy__fact"><strong>{{ meta.dataset.days }}</strong><span>days ({{ meta.dataset.from }} to {{ meta.dataset.to }})</span></p>
					<p class="ehs-anatomy__fact"><strong>{{ mb(stats.demoDataBytes) }}</strong><span>of generated data, {{ ratio }}× all heads together</span></p>
				</template>
				<p class="ehs-anatomy__fact"><strong>{{ dimensionCount }}</strong><span>neutral dimensions</span></p>
				<p class="ehs-anatomy__fact"><strong>{{ metricCount }}</strong><span>neutral metrics</span></p>
			</div>

			<h2>The heads</h2>
			<div class="ehs-anatomy__table-wrap">
				<table class="ehs-anatomy__table" data-test="anatomy-table">
					<thead>
						<tr>
							<th>Head</th>
							<th>skin.yml lines</th>
							<th>theme.css lines</th>
							<th>Total lines</th>
							<th>Size</th>
							<th class="ehs-anatomy__bar"><span class="ehs-sr">Relative size</span></th>
						</tr>
					</thead>
					<tbody>
						<tr v-for="r in rows" :key="r.id" :data-skin-row="r.id">
							<td>{{ r.label }}</td>
							<td>{{ r.yml.lines }}</td>
							<td>{{ r.css.lines }}</td>
							<td>{{ r.yml.lines + r.css.lines }}</td>
							<td>{{ kb(r.bytes) }}</td>
							<td class="ehs-anatomy__bar"><span :style="{ width: `${(r.bytes / maxBytes) * 100}%` }"></span></td>
						</tr>
					</tbody>
				</table>
			</div>
		</div>
		<ShowcaseFooter />
	</div>
</template>

<script setup>
import { computed, ref } from 'vue';
import stats from 'virtual:skin-stats';
import ShowcaseBar from '../components/ShowcaseBar.vue';
import ShowcaseFooter from '../components/ShowcaseFooter.vue';
import { skins } from '../skins/loader.js';
import { METRICS, DIMENSIONS } from '../data/catalog.js';
import { demoSource } from '../data/demoSource.js';
import { activeSource } from '../data/source.js';
import { apiHost } from '../config/residency.js';
import { normalizeCustomer } from '../config/customer.js';
import { useSessionStore } from '../stores/session.js';

// Sizes come from the build (vite.config.js, virtual:skin-stats); no skin source ships here.
const rows = computed(() =>
	skins
		.filter((s) => stats.skins[s.id])
		.map((s) => ({ id: s.id, label: s.label, ...stats.skins[s.id], bytes: stats.skins[s.id].yml.bytes + stats.skins[s.id].css.bytes })),
);
const totalBytes = computed(() => rows.value.reduce((n, r) => n + r.bytes, 0));
const maxBytes = computed(() => Math.max(...rows.value.map((r) => r.bytes)));
const ratio = computed(() => Math.round(stats.demoDataBytes / totalBytes.value));
const metricCount = Object.keys(METRICS).length;
const dimensionCount = Object.keys(DIMENSIONS).filter((d) => d !== 'date').length;

const n = (v) => v.toLocaleString('en-US');
const kb = (b) => `${(b / 1024).toFixed(1)} KB`;
const mb = (b) => `${(b / 1024 / 1024).toFixed(1)} MB`;

// Dataset facts from the demo vault (the active source when in demo mode).
const meta = ref(null);
(activeSource().meta ?? demoSource.meta)().then((m) => (meta.value = m));

// In live mode the vault is the customer's site: show what the live source discovered.
const session = useSessionStore();
const live = ref(null);
const src = activeSource();
if (src.id === 'live' && session.isAuthenticated) {
	src.ready.then((ctx) => {
		live.value = { site: src.site, host: apiHost(session.residency, normalizeCustomer(session.customer)), dimensions: Object.keys(ctx.dims).length };
	});
}
</script>
