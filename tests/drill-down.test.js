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

const table = (w) => w.find('.ehs-widget--table');
const dimHeads = (w) => table(w).findAll('th.is-dimension').map((th) => th.text());
const tableTotal = (w, metric) => shownTotals(w).find((t) => t.metric === metric && t.filters)?.raw;

describe('drill-down', () => {
	it('a row click filters the screen and moves the table down its path; the breadcrumb undoes it', async () => {
		const { wrapper } = await renderSkin(getSkin('style-1'), { screen: 'channels', period: SEPT });
		expect(wrapper.find('[data-test=drill-bar]').exists()).toBe(false);
		expect(dimHeads(wrapper)).toEqual(['Default Channel Grouping']);

		// Level 1: the first channel → its sources.
		const first = table(wrapper).find('[data-test=drill-row]');
		const channelShown = first.text();
		await first.trigger('click');
		await settle(wrapper);
		expect(wrapper.find('[data-test=drill-bar]').text()).toContain(`Default Channel Grouping: ${channelShown}`);
		expect(dimHeads(wrapper)).toEqual(['Source']);
		// The table totals are the data layer totals for that channel.
		const filters = JSON.parse(table(wrapper).attributes('data-filters'));
		expect(filters).toHaveLength(1);
		expect(filters[0]).toMatchObject({ dim: 'channel', op: 'eq' });
		const ref = await source.query({ metrics: ['sessions'], filters, period: SEPT });
		expect(tableTotal(wrapper, 'sessions')).toBe(ref.totals.sessions);

		// Level 2: a source → campaigns, the last level: rows are no longer clickable.
		await table(wrapper).find('[data-test=drill-row]').trigger('click');
		await settle(wrapper);
		expect(dimHeads(wrapper)).toEqual(['Campaign']);
		expect(table(wrapper).find('[data-test=drill-row]').exists()).toBe(false);

		// Breadcrumb: back to the channel step, then to all.
		await wrapper.find('[data-test=drill-step-channel]').trigger('click');
		await settle(wrapper);
		expect(dimHeads(wrapper)).toEqual(['Source']);
		await wrapper.find('[data-test=drill-all]').trigger('click');
		await settle(wrapper);
		expect(dimHeads(wrapper)).toEqual(['Default Channel Grouping']);
		expect(wrapper.find('[data-test=drill-bar]').exists()).toBe(false);
		wrapper.unmount();
	});

	it('widgets the filter cannot reach keep their numbers and say so', async () => {
		const skin = normalizeSkin({
			id: 'style-1',
			label: 'Style #1',
			screens: {
				overview: {
					widgets: [
						{ component: 'DataTable', dimensions: ['channel'], metrics: ['sessions'], drill: ['source'] },
						// Page report metrics only split by device: a channel filter cannot reach them.
						{ component: 'DataTable', dimensions: ['page'], metrics: ['pageviews', 'exits'] },
					],
				},
			},
		});
		const { wrapper } = await renderSkin(skin, { screen: 'overview', period: SEPT, override: true });
		const pages = () => wrapper.findAll('.ehs-widget--table')[1];
		const before = pages().find('td[data-metric=pageviews]').attributes('data-raw');
		await wrapper.find('[data-test=drill-row]').trigger('click');
		await settle(wrapper);
		expect(pages().find('[data-test=not-filtered]').exists()).toBe(true);
		expect(pages().attributes('data-filters')).toBeUndefined();
		expect(pages().find('td[data-metric=pageviews]').attributes('data-raw')).toBe(before);
		wrapper.unmount();
	});

	it('the skin check refuses drill paths the data layer cannot answer', () => {
		const skin = normalizeSkin({
			id: 'x',
			label: 'Style #99',
			screens: {
				overview: {
					widgets: [
						{ component: 'DataTable', dimensions: ['channel'], metrics: ['sessions'], drill: ['nope'] },
						{ component: 'DataTable', dimensions: ['channel', 'device'], metrics: ['sessions'], drill: ['os'] },
						{ component: 'DataTable', dimensions: ['channel'], metrics: ['sessions'], drill: ['source', 'channel'] },
						{ component: 'DataTable', dimensions: ['page'], metrics: ['pageviews', 'exits'], drill: ['channel'] },
					],
				},
			},
		});
		const problems = validateSkin(skin).join('\n');
		expect(problems).toContain('drill has unknown dimension nope');
		expect(problems).toContain('drill needs a table with exactly one dimension');
		expect(problems).toContain('drill repeats a dimension');
		expect(problems).toContain('drill channel');
	});
});
