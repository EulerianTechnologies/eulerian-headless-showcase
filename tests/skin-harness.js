// Shared harness for rendering skins in jsdom: real demo data, real stores, stubbed charts.
import { defineComponent, h } from 'vue';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';
import { vi } from 'vitest';
import SkinShell from '../src/views/SkinShell.vue';
import { useSkinStore } from '../src/stores/skin.js';
import { useSessionStore } from '../src/stores/session.js';
import { usePeriodStore } from '../src/stores/period.js';

/** Stand-in for vue-echarts: jsdom has no canvas. Exposes the option for assertions. */
export const ChartStub = defineComponent({
	props: { option: { type: Object, default: null } },
	render() {
		return h('div', { class: 'vchart-stub', 'data-series': this.option?.series?.length ?? 0 });
	},
});

export async function renderSkin(skin, { screen, period, override = false, query, attach = false } = {}) {
	const pinia = createPinia();
	setActivePinia(pinia);
	useSessionStore().$patch({ mode: 'demo', entered: true });
	if (!override) {
		useSkinStore().select(skin.id);
	}
	if (period) usePeriodStore().setCustom(period);
	const router = createRouter({
		history: createMemoryHistory(),
		routes: [
			{ path: '/', name: 'login', component: { render: () => null } },
			{ path: '/app/:screen?', name: 'app', component: SkinShell },
			...['heads', 'anatomy', 'about'].map((name) => ({ path: `/${name}`, name, component: { render: () => null } })),
		],
	});
	router.push({ name: 'app', params: screen ? { screen } : {}, ...(query ? { query } : {}) });
	await router.isReady();
	// attach: in the document, for handlers listening on it (outside clicks).
	const wrapper = mount(SkinShell, {
		...(attach ? { attachTo: document.body } : {}),
		props: override ? { skinOverride: skin } : {},
		global: { plugins: [pinia, router] },
	});
	await settle(wrapper);
	return { wrapper, router, pinia };
}

/** Waits until every widget has finished loading. */
export async function settle(wrapper) {
	await vi.waitFor(
		async () => {
			await flushPromises();
			const widgets = wrapper.findAll('.ehs-widget');
			if (!widgets.length) throw new Error('no widgets yet');
			if (wrapper.find('.ehs-widget__loading').exists()) throw new Error('still loading');
		},
		{ timeout: 5000, interval: 20 },
	);
}

/**
 * Every number a screen shows as a total (KPI values, headline numbers, table totals rows), with
 * its raw value and the filters of the widget it sits in (null when unfiltered).
 */
export function shownTotals(wrapper) {
	const out = [];
	const filtersOf = (el) => {
		const f = el.element.closest('.ehs-widget')?.getAttribute('data-filters');
		return f ? JSON.parse(f) : null;
	};
	for (const kpi of wrapper.findAll('.ehs-kpi')) {
		const v = kpi.find('.ehs-kpi__value');
		out.push({ metric: kpi.attributes('data-metric'), raw: Number(v.attributes('data-raw')), text: v.text(), filters: filtersOf(kpi) });
	}
	for (const el of wrapper.findAll('.ehs-headline, td[data-metric]')) {
		out.push({ metric: el.attributes('data-metric'), raw: Number(el.attributes('data-raw')), text: el.text(), filters: filtersOf(el) });
	}
	return out;
}
