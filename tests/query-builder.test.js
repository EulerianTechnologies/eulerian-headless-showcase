import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { demo } from './helpers.js';
import { ChartStub, renderSkin, settle } from './skin-harness.js';
import { getSkin, normalizeSkin } from '../src/skins/loader.js';
import { validateSkin } from '../src/skins/validate.js';
import { setSource } from '../src/data/source.js';
import { fixChoice, builderWidget, initialChoice } from '../src/skins/queryBuilder.js';
import { useSegmentsStore, ALL_ID } from '../src/stores/segments.js';

vi.mock('../src/components/echarts.js', () => ({ VChart: ChartStub }));
vi.mock('../src/skins/theme.js', () => ({ ensureTheme: () => Promise.resolve() }));

const SEPT = { from: '2026-09-01', to: '2026-09-30' };
const source = demo();
beforeAll(() => setSource(source));
afterAll(() => setSource(null));

const W = { component: 'QueryBuilder', metrics: ['users', 'sessions', 'revenue'], dimensions: ['channel', 'device'] };

describe('query builder choices', () => {
	it('a breakdown keeps one metric; a table needs a breakdown', () => {
		expect(fixChoice({ metrics: ['users', 'sessions'], breakdown: 'channel', chart: 'line' }).metrics).toEqual(['users']);
		expect(fixChoice({ metrics: ['users'], breakdown: null, chart: 'table' }).chart).toBe('line');
		expect(initialChoice(W)).toEqual({ metrics: ['users'], breakdown: null, chart: 'line', interval: 'day' });
	});

	it('renders as a regular widget', () => {
		expect(builderWidget(W, { metrics: ['users', 'revenue'], breakdown: null, chart: 'line', interval: 'week' })).toMatchObject({
			component: 'TimeSeriesChart',
			metrics: ['users', 'revenue'],
			granularity: 'week',
			type: 'line',
		});
		expect(builderWidget(W, { metrics: ['revenue'], breakdown: 'channel', chart: 'bar', interval: 'day' })).toMatchObject({
			component: 'BreakdownChart',
			metric: 'revenue',
			dimension: 'channel',
			type: 'bar',
		});
		expect(builderWidget(W, { metrics: ['users'], breakdown: 'device', chart: 'table', interval: 'day' })).toMatchObject({
			component: 'DataTable',
			dimensions: ['device'],
			metrics: ['users'],
		});
	});

	it('the skin check refuses unknown options and a start that is not offered', () => {
		const skin = (w) => normalizeSkin({ id: 'style-50', label: 'Style #50', screens: { overview: [{ ...W, ...w }] } });
		expect(validateSkin(skin({}))).toEqual([]);
		expect(validateSkin(skin({ metrics: ['nope'] })).join()).toMatch(/unknown metric nope/);
		expect(validateSkin(skin({ charts: ['pie'] })).join()).toMatch(/unknown chart pie/);
		expect(validateSkin(skin({ start: { metrics: ['pageviews'] } })).join()).toMatch(/start metric pageviews is not offered/);
		expect(validateSkin(skin({ start: { metrics: ['users'], breakdown: 'city' } })).join()).toMatch(/start breakdown city is not offered/);
	});
});

describe('query builder screen', () => {
	const pick = async (wrapper, test, value) => {
		await wrapper.find(`[data-test=${test}]`).setValue(value);
		await settle(wrapper);
	};
	// The answer widget is an async component and re-queries on each change: wait for it.
	const eventually = (wrapper, check) =>
		vi.waitFor(
			async () => {
				await settle(wrapper);
				check();
			},
			{ timeout: 5000, interval: 20 },
		);
	const seriesOf = (wrapper) => wrapper.find('.ehs-widget--builder .vchart-stub').attributes('data-series');

	it('answers each question with the matching widget and numbers', async () => {
		const { wrapper } = await renderSkin(getSkin('style-7'), { screen: 'segmentation', period: SEPT });
		const builder = () => wrapper.find('.ehs-widget--builder');
		// Start: one line of users.
		await eventually(wrapper, () => expect(seriesOf(wrapper)).toBe('1'));
		// Table needs a group by.
		expect(wrapper.find('[data-test=qb-chart-table]').attributes('disabled')).toBeDefined();

		// Two measures: two series.
		await pick(wrapper, 'qb-metric2', 'sessions');
		await eventually(wrapper, () => expect(seriesOf(wrapper)).toBe('2'));

		// Group by channel: one series per channel (top 5), a single measure.
		await pick(wrapper, 'qb-breakdown', 'channel');
		expect(wrapper.find('[data-test=qb-metric2]').attributes('disabled')).toBeDefined();
		await eventually(wrapper, () => expect(seriesOf(wrapper)).toBe('5'));

		// As a table: the data layer's rows.
		await wrapper.find('[data-test=qb-chart-table]').trigger('click');
		await settle(wrapper);
		const ref = await source.query({ metrics: ['users'], dimensions: ['channel'], period: SEPT });
		await eventually(wrapper, () => {
			const table = builder().find('.ehs-widget--table');
			expect(Number(table.find('td[data-metric=users]').attributes('data-raw'))).toBe(ref.totals.users);
			expect(table.findAll('tbody tr')).toHaveLength(Math.min(10, ref.rows.length));
		});

		// Dropping the group by goes back to a chart.
		await pick(wrapper, 'qb-breakdown', '');
		await eventually(wrapper, () => {
			expect(builder().find('.ehs-widget--table').exists()).toBe(false);
			expect(builder().find('.ehs-widget--chart').exists()).toBe(true);
		});
		wrapper.unmount();
	});

	it('compares segments like any chart', async () => {
		const { wrapper } = await renderSkin(getSkin('style-8'), { screen: 'insights', period: SEPT });
		const store = useSegmentsStore();
		store.toggle(ALL_ID);
		store.toggle('p-mobile');
		await vi.waitFor(async () => {
			await settle(wrapper);
			// Start: purchases by channel as bars, one bar series per segment.
			expect(wrapper.find('.ehs-widget--builder .vchart-stub').attributes('data-series')).toBe('2');
		});
		wrapper.unmount();
	});
});
