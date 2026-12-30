<template>
	<div v-if="sources" class="ehs-export" @keydown.esc="close">
		<button
			ref="toggle"
			type="button"
			class="ehs-export__toggle"
			data-test="export-toggle"
			:aria-label="`${ui.exportMenu}${title ? `: ${title}` : ''}`"
			:title="ui.exportMenu"
			aria-haspopup="menu"
			:aria-expanded="open"
			:disabled="!ready"
			@click="toggleMenu"
		>
			<Menu :size="16" aria-hidden="true" />
		</button>
		<!-- Fixed position: the widget frame clips what overflows it. -->
		<div v-if="open" class="ehs-export__backdrop" @click="open = false"></div>
		<div v-if="open" class="ehs-export__menu" role="menu" data-test="export-menu" :style="menuPos">
			<button type="button" role="menuitem" data-test="export-csv" @click="csv">{{ ui.exportCsv }}</button>
			<button type="button" role="menuitem" data-test="export-xlsx" @click="xlsx">{{ ui.exportXlsx }}</button>
			<button v-if="hasQueries" type="button" role="menuitem" data-test="export-api" @click="showApi">{{ ui.exportApi }}</button>
		</div>

		<!-- The Eulerian calls behind the widget, as curl commands to copy or save. -->
		<div v-if="api" class="ehs-export__backdrop is-dim" @click="api = null"></div>
		<div v-if="api" class="ehs-export__api" role="dialog" aria-modal="true" :aria-label="ui.exportApi" data-test="export-api-panel">
			<div class="ehs-export__apihead">
				<strong>{{ ui.exportApi }}</strong>
				<span class="ehs-export__actions">
					<button type="button" data-test="export-api-copy" @click="copyApi">{{ copied ? ui.qbLinkCopied : ui.exportCopy }}</button>
					<button type="button" data-test="export-api-download" @click="downloadApi">{{ ui.exportDownload }}</button>
					<button type="button" :aria-label="ui.exportClose" @click="api = null">×</button>
				</span>
			</div>
			<pre class="ehs-export__json" data-test="export-api-curl" tabindex="0">{{ api }}</pre>
		</div>
	</div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { Menu } from 'lucide-vue-next';
import { useSkin } from '../skins/context.js';
import { useExports } from '../export/registry.js';
import { exportTable } from '../export/table.js';
import { toCsv } from '../export/csv.js';
import { toXlsx } from '../export/xlsx.js';
import { downloadFile, fileName } from '../export/download.js';
import { apiRequest, toCurl } from '../data/apiRequest.js';
import { useSessionStore } from '../stores/session.js';
import { usePeriodStore } from '../stores/period.js';
import { normalizeCustomer } from '../config/customer.js';

// Export menu of a widget frame: CSV, Excel and the Eulerian API request, all built in the
// browser from what the widget shows now (segments, drill-down and comparison included). No
// request is sent to make them.
const props = defineProps({ title: { type: String, default: '' }, kind: { type: String, default: 'widget' } });
const ctx = useSkin();
const ui = computed(() => ctx.value.ui);
const session = useSessionStore();
const period = usePeriodStore();

const list = useExports();
const sources = computed(() => (list ? list.map((r) => r.value).filter(Boolean) : null));
const ready = computed(() => !!sources.value?.length);
const hasQueries = computed(() => sources.value?.some((s) => s.kind === 'query'));

const open = ref(false);
const api = ref(null);
const copied = ref(false);
const toggle = ref(null);
const menuPos = ref({});

function toggleMenu() {
	if (!open.value && toggle.value) {
		// Under the button, right-aligned with it (set through the CSSOM, which the CSP allows).
		const r = toggle.value.getBoundingClientRect();
		menuPos.value = { top: `${Math.round(r.bottom + 4)}px`, right: `${Math.round(window.innerWidth - r.right)}px` };
	}
	open.value = !open.value;
}

function close() {
	open.value = false;
	api.value = null;
	toggle.value?.focus();
}

const table = () => exportTable(sources.value, ctx.value);
// Untitled widgets (most bare tables) are named after their first column: "Channels", "Page"...
const subject = (t) => props.title || t.columns[0] || props.kind;
const name = (t, ext) => fileName([ctx.value.skin.label, subject(t), period.period.from, period.period.to], ext);

function csv() {
	open.value = false;
	const t = table();
	downloadFile(new Blob([toCsv(t)], { type: 'text/csv;charset=utf-8' }), name(t, 'csv'));
}
function xlsx() {
	open.value = false;
	const t = table();
	downloadFile(toXlsx(t, subject(t)), name(t, 'xlsx'));
}
function showApi() {
	open.value = false;
	const runs = sources.value.filter((s) => s.kind === 'query').flatMap((s) => s.runs);
	const where = { mode: session.mode, residency: session.residency, customer: normalizeCustomer(session.customer), site: session.site };
	api.value = toCurl(apiRequest(runs, where, ctx.value.label), where);
}
async function copyApi() {
	try {
		await navigator.clipboard.writeText(api.value);
		copied.value = true;
		setTimeout(() => (copied.value = false), 2000);
	} catch {
		// No clipboard access: the commands stay on screen to select by hand.
	}
}
function downloadApi() {
	downloadFile(new Blob([api.value], { type: 'text/x-shellscript' }), name({ columns: [] }, 'sh'));
}
</script>
