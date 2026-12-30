import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';
import stats from 'virtual:skin-stats';
import { demo } from './helpers.js';
import { ChartStub, renderSkin, settle } from './skin-harness.js';
import { skins, getSkin } from '../src/skins/loader.js';
import { setSource } from '../src/data/source.js';
import { useSessionStore } from '../src/stores/session.js';
import { usePeriodStore } from '../src/stores/period.js';
import AllHeadsView from '../src/views/AllHeadsView.vue';
import AnatomyView from '../src/views/AnatomyView.vue';
import AboutView from '../src/views/AboutView.vue';
import { REPO_URL, LOGIN_DISCLAIMER, ABOUT } from '../src/config/copy.js';

vi.mock('../src/components/echarts.js', () => ({ VChart: ChartStub }));
vi.mock('../src/skins/theme.js', () => ({ ensureTheme: () => Promise.resolve() }));

const SEPT = { from: '2026-09-01', to: '2026-09-30' };
const source = demo();
beforeAll(() => setSource(source));
afterAll(() => setSource(null));

async function mountPage(component) {
	const pinia = createPinia();
	setActivePinia(pinia);
	useSessionStore().$patch({ mode: 'demo', entered: true });
	usePeriodStore().setCustom(SEPT);
	const page = { render: () => null };
	const router = createRouter({
		history: createMemoryHistory(),
		routes: ['login', 'app', 'heads', 'anatomy', 'about'].map((name) => ({ path: `/${name}`, name, component: page })),
	});
	await router.push('/heads');
	const wrapper = mount(component, { global: { plugins: [pinia, router] } });
	return wrapper;
}

describe('go headless', () => {
	it('swaps the head for the raw rows, the neutral queries and the totals, then brings it back', async () => {
		const { wrapper } = await renderSkin(getSkin('style-1'), { screen: 'overview', period: SEPT });
		expect(wrapper.find('[data-test=headless]').exists()).toBe(false);
		await wrapper.find('[data-test=go-headless]').trigger('click');
		await flushPromises();

		const panel = wrapper.find('[data-test=headless]');
		expect(panel.exists()).toBe(true);
		expect(wrapper.find('.ehs-stage').attributes('style')).toContain('display: none');
		// Raw, unformatted totals straight from the data layer.
		const ref = await source.query({ metrics: ['sessions'], period: SEPT });
		expect(panel.findAll('[data-test=raw-totals]').some((tr) => tr.text().includes(String(ref.totals.sessions)))).toBe(true);
		const firstQuery = JSON.parse(panel.find('[data-test=neutral-query]').text());
		expect(firstQuery).toMatchObject({ period: SEPT });
		expect(panel.find('[data-test=live-request]').exists()).toBe(false); // demo mode sends nothing

		await panel.find('[data-test=head-back]').trigger('click');
		expect(wrapper.find('[data-test=headless]').exists()).toBe(false);
		expect(wrapper.find('.ehs-stage').attributes('style') ?? '').not.toContain('display: none');
		wrapper.unmount();
	});
});

describe('all heads', () => {
	it('renders every overview side by side, with the same numbers', async () => {
		const wrapper = await mountPage(AllHeadsView);
		await settle(wrapper);
		const tiles = wrapper.findAll('.ehs-tile');
		expect(tiles).toHaveLength(skins.length);
		const ref = await source.query({ metrics: ['users'], period: SEPT });
		for (const tile of tiles) {
			const users = tile.findAll('[data-metric="users"]').filter((el) => !el.element.closest('[data-filters]'));
			expect(users.length, tile.attributes('data-test')).toBeGreaterThan(0);
			for (const el of users) {
				const raw = el.attributes('data-raw') ?? el.find('[data-raw]').attributes('data-raw');
				expect(Number(raw), tile.attributes('data-test')).toBe(ref.totals.users);
			}
		}
		// One notice covers every style shown, naming none.
		const notice = wrapper.find('[data-test=showcase-notice]').text();
		expect(notice).toContain('any analytics vendor');
		wrapper.unmount();
	});
});

describe('anatomy', () => {
	it('build-time sizes for every skin, next to the vault', async () => {
		for (const s of skins) {
			expect(stats.skins[s.id].yml.lines, s.id).toBeGreaterThan(10);
			expect(stats.skins[s.id].css.bytes, s.id).toBeGreaterThan(100);
		}
		expect(stats.demoDataBytes).toBeGreaterThan(1_000_000);
		const wrapper = await mountPage(AnatomyView);
		await flushPromises();
		await vi.waitFor(() => expect(wrapper.find('[data-test=vault]').text()).toContain('sessions'));
		expect(wrapper.findAll('[data-skin-row]')).toHaveLength(skins.length);
		expect(wrapper.find('[data-test=vault]').text()).toContain('50,001');
		wrapper.unmount();
	});
});

describe('about', () => {
	it('message, full disclaimer, repo link; no draft marker', async () => {
		const wrapper = await mountPage(AboutView);
		expect(wrapper.text()).not.toMatch(/draft/i);
		for (const s of ABOUT.sections) expect(wrapper.text()).toContain(s.title);
		expect(wrapper.find('[data-test=about-disclaimer]').text()).toBe(LOGIN_DISCLAIMER);
		expect(wrapper.find('[data-test=repo-link]').attributes('href')).toBe(REPO_URL);
		wrapper.unmount();
	});
});

describe('disclaimer footer', () => {
	it('sits at the bottom of every showcase page', async () => {
		for (const view of [AllHeadsView, AnatomyView, AboutView]) {
			const wrapper = await mountPage(view);
			expect(wrapper.find('[data-test=footer]').text()).toBe(LOGIN_DISCLAIMER);
			wrapper.unmount();
		}
	});
});
