<template>
	<div v-if="sources" class="ehs-export" @keydown.esc="close">
		<button
			ref="toggle"
			type="button"
			class="ehs-export__toggle"
			data-test="export-toggle"
			:aria-label="`${ui.exportMenu}${title ? `: ${title}` : ''}`"
			:title="ui.exportMenu"
			:aria-expanded="open"
			:aria-controls="menuId"
			:disabled="!ready"
			@click="toggleMenu"
		>
			<Menu :size="16" aria-hidden="true" />
		</button>
		<!-- Fixed position: the widget frame clips what overflows it. -->
		<!-- A disclosure (button + list of buttons): focus moves in on open, arrows move between the
		     items, Escape or leaving with Tab closes it. -->
		<div v-if="open" class="ehs-export__backdrop" @click="close"></div>
		<div v-if="open" :id="menuId" ref="menu" class="ehs-export__menu" data-test="export-menu" :style="menuPos" @keydown="menuKeys" @focusout="leaveMenu">
			<button type="button" data-test="export-csv" @click="csv">{{ ui.exportCsv }}</button>
			<button type="button" data-test="export-xlsx" @click="xlsx">{{ ui.exportXlsx }}</button>
			<button v-if="hasQueries" type="button" data-test="export-api" @click="showApi">{{ ui.exportApi }}</button>
		</div>

		<!-- The Eulerian calls behind the widget, as curl commands to copy or save. -->
		<div v-if="api" class="ehs-export__backdrop is-dim" @click="close"></div>
		<div v-if="api" ref="panel" class="ehs-export__api" role="dialog" aria-modal="true" :aria-label="ui.exportApi" data-test="export-api-panel" @keydown.tab="trapTab">
			<div class="ehs-export__apihead">
				<strong>{{ ui.exportApi }}</strong>
				<span class="ehs-export__actions">
					<button type="button" data-test="export-api-copy" @click="copyApi">{{ copied ? ui.qbLinkCopied : ui.exportCopy }}</button>
					<button type="button" data-test="export-api-download" @click="downloadApi">{{ ui.exportDownload }}</button>
					<button type="button" data-test="export-api-close" :aria-label="ui.exportClose" @click="close">×</button>
				</span>
				<span class="ehs-sr" aria-live="polite">{{ copied ? ui.qbLinkCopied : '' }}</span>
			</div>
			<pre class="ehs-export__json" data-test="export-api-curl" tabindex="0">{{ api }}</pre>
		</div>
	</div>
</template>

<script setup>
import { computed, nextTick, ref } from 'vue';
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
const menu = ref(null);
const panel = ref(null);
const menuPos = ref({});
const menuId = `ehs-export-${Math.random().toString(36).slice(2, 9)}`;

const items = () => [...(menu.value?.querySelectorAll('button') ?? [])];
async function toggleMenu() {
	if (open.value) return close();
	if (toggle.value) {
		// Under the button, right-aligned with it (set through the CSSOM, which the CSP allows).
		const r = toggle.value.getBoundingClientRect();
		menuPos.value = { top: `${Math.round(r.bottom + 4)}px`, right: `${Math.round(window.innerWidth - r.right)}px` };
	}
	open.value = true;
	await nextTick();
	items()[0]?.focus();
}

/** Closes the menu and the panel, and gives the focus back to the menu button. */
function close() {
	open.value = false;
	api.value = null;
	toggle.value?.focus();
}

// Arrow keys, Home and End move between the menu's buttons.
function menuKeys(e) {
	const list = items();
	const i = list.indexOf(document.activeElement);
	const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: list.length - 1 }[e.key];
	if (to === undefined) return;
	e.preventDefault();
	list[(to + list.length) % list.length]?.focus();
}
// Tabbing out of the menu closes it (its invisible backdrop would otherwise catch the next click).
function leaveMenu(e) {
	if (!menu.value?.contains(e.relatedTarget) && e.relatedTarget !== toggle.value) open.value = false;
}
// The panel is modal: Tab cycles inside it.
function trapTab(e) {
	const els = [...panel.value.querySelectorAll('button, [tabindex="0"]')];
	const first = els[0];
	const last = els[els.length - 1];
	if (e.shiftKey && document.activeElement === first) {
		e.preventDefault();
		last.focus();
	} else if (!e.shiftKey && document.activeElement === last) {
		e.preventDefault();
		first.focus();
	}
}

const table = () => exportTable(sources.value, ctx.value);
// Untitled widgets (most bare tables) are named after their first column: "Channels", "Page"...
const subject = (t) => props.title || t.columns[0] || props.kind;
const name = (t, ext) => fileName([ctx.value.skin.label, subject(t), period.period.from, period.period.to], ext);

function csv() {
	close();
	const t = table();
	downloadFile(new Blob([toCsv(t)], { type: 'text/csv;charset=utf-8' }), name(t, 'csv'));
}
function xlsx() {
	close();
	const t = table();
	downloadFile(toXlsx(t, subject(t)), name(t, 'xlsx'));
}
async function showApi() {
	open.value = false;
	const runs = sources.value.filter((s) => s.kind === 'query').flatMap((s) => s.runs);
	const where = { mode: session.mode, residency: session.residency, customer: normalizeCustomer(session.customer), site: session.site };
	api.value = toCurl(apiRequest(runs, where, ctx.value.label), where);
	await nextTick();
	panel.value?.querySelector('button')?.focus(); // into the dialog; Escape and × return to the menu button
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
