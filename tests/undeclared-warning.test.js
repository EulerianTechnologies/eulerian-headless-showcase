import { describe, it, expect, vi } from 'vitest';
import { ChartStub, renderSkin } from './skin-harness.js';
import { getSkin } from '../src/skins/loader.js';
import { useSessionStore } from '../src/stores/session.js';

vi.mock('../src/components/echarts.js', () => ({ VChart: ChartStub }));
vi.mock('../src/skins/theme.js', () => ({ ensureTheme: () => Promise.resolve() }));

// The header warns, in live mode, about dimensions the site does not declare. The data source stays
// the demo one here: only the warning is under test.
describe('undeclared dimensions warning', () => {
	it('lists them in live mode, per site, until dismissed', async () => {
		const { wrapper } = await renderSkin(getSkin('style-1'), { screen: 'overview' });
		const session = useSessionStore();
		const warning = () => wrapper.find('[data-test=dims-warning]');
		expect(warning().exists()).toBe(false); // demo mode: never

		session.$patch({ mode: 'live', site: 'demo-fr', undeclared: ['country', 'city'] });
		await wrapper.vm.$nextTick();
		expect(warning().text()).toContain('2 dimensions are not declared on demo-fr');
		expect(warning().text()).toContain('Country, City');
		expect(warning().text()).toContain('Dimension Explorer');

		// A late answer for another site is ignored.
		session.setUndeclared('other-site', ['region']);
		await wrapper.vm.$nextTick();
		expect(warning().text()).not.toContain('Region');

		await wrapper.find('[data-test=dims-warning-close]').trigger('click');
		expect(warning().exists()).toBe(false);

		// Nothing missing: no warning.
		session.$patch({ undeclared: [] });
		await wrapper.vm.$nextTick();
		expect(warning().exists()).toBe(false);
		wrapper.unmount();
	});

	it('says when live calls wait for the per-minute limit', async () => {
		const { wrapper } = await renderSkin(getSkin('style-1'), { screen: 'overview' });
		const session = useSessionStore();
		const note = () => wrapper.find('[data-test=api-wait]');
		session.$patch({ mode: 'live', site: 'demo-fr' });
		session.setApiWait('demo-fr', { waiting: 3, resumeAt: Date.now() + 12_000 });
		await wrapper.vm.$nextTick();
		expect(note().text()).toContain('30 calls per minute');
		expect(note().text()).toMatch(/3 calls queued, resuming in 1[12] s/);
		session.setApiWait('other-site', null); // another site's source: ignored
		await wrapper.vm.$nextTick();
		expect(note().exists()).toBe(true);
		session.setApiWait('demo-fr', null);
		await wrapper.vm.$nextTick();
		expect(note().exists()).toBe(false);
		wrapper.unmount();
	});
});
