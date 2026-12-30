import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { nextTick } from 'vue';
import { demo } from './helpers.js';
import { ChartStub, renderSkin, settle } from './skin-harness.js';
import { getSkin } from '../src/skins/loader.js';
import { setSource } from '../src/data/source.js';
import { decodeShare } from '../src/skins/share.js';
import { useSessionStore } from '../src/stores/session.js';
import { apiHost } from '../src/config/residency.js';

vi.mock('../src/components/echarts.js', () => ({ VChart: ChartStub }));
vi.mock('../src/skins/theme.js', () => ({ ensureTheme: () => Promise.resolve() }));

// Keyboard and focus behaviour of the menus and panels (review pass), and the live-mode link rule.
const SEPT = { from: '2026-09-01', to: '2026-09-30' };
const source = demo();
beforeAll(() => setSource(source));
afterAll(() => setSource(null));
const focused = () => document.activeElement?.getAttribute('data-test');

describe('keyboard and focus', () => {
	it('export menu: focus moves in, arrows move, Escape and a download give it back', async () => {
		const { wrapper } = await renderSkin(getSkin('style-1'), { screen: 'channels', period: SEPT, attach: true });
		const toggle = wrapper.findAll('[data-test=export-toggle]').find((t) => t.attributes('disabled') === undefined);
		await toggle.trigger('click');
		await nextTick();
		expect(focused()).toBe('export-csv');
		await wrapper.find('[data-test=export-menu]').trigger('keydown', { key: 'ArrowDown' });
		expect(focused()).toBe('export-xlsx');
		await wrapper.find('[data-test=export-menu]').trigger('keydown', { key: 'Escape' });
		expect(wrapper.find('[data-test=export-menu]').exists()).toBe(false);
		expect(document.activeElement).toBe(toggle.element);

		// The API panel: focus goes into it, Escape closes it and returns to the menu button.
		await toggle.trigger('click');
		await nextTick();
		await wrapper.find('[data-test=export-api]').trigger('click');
		await nextTick();
		expect(wrapper.find('[data-test=export-api-panel]').element.contains(document.activeElement)).toBe(true);
		await wrapper.find('[data-test=export-api-panel]').trigger('keydown', { key: 'Escape' });
		expect(wrapper.find('[data-test=export-api-panel]').exists()).toBe(false);
		expect(document.activeElement).toBe(toggle.element);
		wrapper.unmount();
	});

	it('segment panel: focus moves in, Escape returns it, the builder keeps it inside', async () => {
		const { wrapper } = await renderSkin(getSkin('style-1'), { screen: 'channels', period: SEPT, attach: true });
		const toggle = wrapper.find('[data-test=segments-toggle]');
		await toggle.trigger('click');
		await nextTick();
		expect(focused()).toBe('seg-pick-all');
		await wrapper.find('[data-test=seg-new]').trigger('click');
		await nextTick();
		expect(focused()).toBe('seg-name');
		await wrapper.find('[data-test=seg-name]').trigger('keydown', { key: 'Escape' });
		expect(wrapper.find('[data-test=segment-panel]').exists()).toBe(false);
		expect(document.activeElement).toBe(toggle.element);
		wrapper.unmount();
	});

	it('funnel editor: the moved step keeps the focus and its new place is announced', async () => {
		const { wrapper } = await renderSkin(getSkin('style-7'), { screen: 'funnels', period: SEPT, attach: true });
		await vi.waitFor(async () => {
			await settle(wrapper);
			expect(wrapper.find('[data-test=funnel-edit]').exists()).toBe(true);
		});
		await wrapper.find('[data-test=funnel-edit]').trigger('click');
		await wrapper.find('[data-test=funnel-down-0]').trigger('click');
		await nextTick();
		expect(focused()).toBe('funnel-down-1');
		expect(wrapper.find('.ehs-funnel__editor [aria-live]').text()).toContain('2');
		wrapper.unmount();
	});
});

describe('shared links in live mode', () => {
	it('keep the address clean; Copy link builds the link on demand', async () => {
		const { wrapper, router } = await renderSkin(getSkin('style-7'), { screen: 'segmentation', period: SEPT });
		await vi.waitFor(() => expect(router.currentRoute.value.query.q).toBeTruthy()); // demo: in the address
		useSessionStore().$patch({ mode: 'live' });
		await vi.waitFor(() => expect(router.currentRoute.value.query.q).toBeUndefined());
		let copied = null;
		Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => (copied = t) }, configurable: true });
		await wrapper.find('[data-test=qb-copy-link]').trigger('click');
		await vi.waitFor(() => expect(copied).toBeTruthy());
		const q = new URLSearchParams(copied.split('?')[1]).get('q');
		expect(decodeShare(q).choice.metrics).toEqual(['users']);
		expect(copied).toContain('skin=style-7');
		useSessionStore().$patch({ mode: 'demo' });
		wrapper.unmount();
	});
});

describe('API host', () => {
	it('refuses a customer that is not one plain DNS label', () => {
		expect(apiHost('eu', 'dem')).toBe('dem.api.eulerian.com');
		expect(() => apiHost('eu', 'evil.com/')).toThrow(/customer/);
		expect(() => apiHost('eu', 'a.b')).toThrow(/customer/);
	});
});
