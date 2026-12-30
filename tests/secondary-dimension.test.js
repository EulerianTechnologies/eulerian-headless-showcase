import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { demo } from './helpers.js';
import { ChartStub, renderSkin, settle, shownTotals } from './skin-harness.js';
import { getSkin, normalizeSkin } from '../src/skins/loader.js';
import { validateSkin } from '../src/skins/validate.js';
import { setSource } from '../src/data/source.js';

vi.mock('../src/components/echarts.js', () => ({ VChart: ChartStub }));
vi.mock('../src/skins/theme.js', () => ({ ensureTheme: () => Promise.resolve() }));

const SEPT = { from: '2026-09-01', to: '2026-09-30' };
const source = demo();
beforeAll(() => setSource(source));
afterAll(() => setSource(null));

describe('DataTable secondary dimension', () => {
	it('adds a second column, splits the rows and keeps the data layer totals', async () => {
		const { wrapper } = await renderSkin(getSkin('style-1'), { screen: 'channels', period: SEPT });
		const table = () => wrapper.find('.ehs-widget--table');
		const select = table().find('[data-test=secondary]');
		expect(select.exists()).toBe(true);
		const before = shownTotals(wrapper).find((t) => t.metric === 'sessions').raw;
		const channels = table().findAll('tbody tr').length;

		await select.setValue('device');
		await settle(wrapper);
		expect(table().findAll('th.is-dimension').map((th) => th.text())).toEqual(['Default Channel Grouping', 'Device Category']);
		// Every channel splits into up to three devices: the table shows the pair's rows (first page
		// of 10), and the total does not move.
		const pair = await source.query({ metrics: ['sessions'], dimensions: ['channel', 'device'], period: SEPT });
		expect(pair.rows.length).toBeGreaterThan(channels);
		expect(table().findAll('tbody tr')).toHaveLength(Math.min(pair.rows.length, 10));
		expect(shownTotals(wrapper).find((t) => t.metric === 'sessions').raw).toBe(before);

		// Back to none: one dimension column again.
		await table().find('[data-test=secondary]').setValue('');
		await settle(wrapper);
		expect(table().findAll('th.is-dimension')).toHaveLength(1);
		wrapper.unmount();
	});

	it('is not offered unless the skin asks for it', async () => {
		const { wrapper } = await renderSkin(getSkin('style-1'), { screen: 'pages', period: SEPT });
		expect(wrapper.find('[data-test=secondary]').exists()).toBe(false);
		wrapper.unmount();
	});

	it('the skin check refuses pairs the data layer cannot answer', () => {
		const skin = normalizeSkin({
			id: 'x',
			label: 'Style #99',
			screens: {
				overview: {
					widgets: [
						// Page report metrics only split by page: no secondary dimension.
						{ component: 'DataTable', dimensions: ['page'], metrics: ['pageviews', 'exits'], secondary: ['channel'] },
						{ component: 'DataTable', dimensions: ['channel'], metrics: ['sessions'], secondary: ['nope'] },
						{ component: 'DataTable', dimensions: ['channel', 'device'], metrics: ['sessions'], secondary: ['os'] },
					],
				},
			},
		});
		const problems = validateSkin(skin).join('\n');
		expect(problems).toContain('secondary channel');
		expect(problems).toContain('secondary has unknown dimension nope');
		expect(problems).toContain('secondary needs a table with exactly one dimension');
	});
});
