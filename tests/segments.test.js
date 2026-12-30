import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { demo } from './helpers.js';
import { ChartStub, renderSkin, settle } from './skin-harness.js';
import { getSkin, normalizeSkin } from '../src/skins/loader.js';
import { setSource } from '../src/data/source.js';
import { useSegmentsStore, segmentFilters, segmentError, MAX_SELECTED, ALL_ID } from '../src/stores/segments.js';
import { logout } from '../src/auth/logout.js';

vi.mock('../src/components/echarts.js', () => ({ VChart: ChartStub }));
vi.mock('../src/skins/theme.js', () => ({ ensureTheme: () => Promise.resolve() }));

const SEPT = { from: '2026-09-01', to: '2026-09-30' };
const source = demo();
beforeAll(() => setSource(source));
afterAll(() => setSource(null));

// Widgets that already show numbers keep them while reloading (no loading state for settle() to
// see): wait for what the new selection draws instead.
async function until(wrapper, selector) {
	await vi.waitFor(
		async () => {
			await settle(wrapper);
			if (!wrapper.find(selector).exists()) throw new Error(`no ${selector} yet`);
		},
		{ timeout: 5000, interval: 20 },
	);
}

const MOBILE = [{ dim: 'device', op: 'eq', value: 'mobile' }];

describe('segment store', () => {
	it('turns conditions into neutral filters', () => {
		const seg = {
			conditions: [
				{ dim: 'device', op: 'is', values: ['mobile'] },
				{ dim: 'channel', op: 'is', values: ['SEO', 'SEA'] },
				{ dim: 'country', op: 'isNot', values: ['FR'] },
				{ dim: 'browser', op: 'isNot', values: ['Edge', 'Safari'] },
			],
		};
		expect(segmentFilters(seg)).toEqual([
			{ dim: 'device', op: 'eq', value: 'mobile' },
			{ dim: 'channel', op: 'in', value: ['SEO', 'SEA'] },
			{ dim: 'country', op: 'neq', value: 'FR' },
			{ dim: 'browser', op: 'nin', value: ['Edge', 'Safari'] },
		]);
		expect(segmentFilters({ id: ALL_ID, conditions: [] })).toEqual([]);
	});

	it('refuses incomplete segments', () => {
		expect(segmentError({ name: ' ', conditions: [{ dim: 'device', op: 'is', values: ['mobile'] }] })).toMatch(/name/);
		expect(segmentError({ name: 'x', conditions: [] })).toMatch(/condition/);
		expect(segmentError({ name: 'x', conditions: [{ dim: 'device', op: 'is', values: [] }] })).toMatch(/value/);
		expect(segmentError({ name: 'x', conditions: [{ dim: 'landing_page', op: 'is', values: ['/'] }] })).toMatch(/Unknown dimension/);
	});

	it('picks at most MAX_SELECTED, unpicks deleted segments, and clears at logout', () => {
		setActivePinia(createPinia());
		const store = useSegmentsStore();
		const ids = [ALL_ID, ...store.list.map((s) => s.id)];
		ids.forEach((id) => store.toggle(id));
		expect(store.selected).toEqual(ids.slice(0, MAX_SELECTED));
		expect(store.comparing).toBe(true);
		store.remove(ids[1]);
		expect(store.selected).not.toContain(ids[1]);
		const id = store.save({ name: ' Mine ', conditions: [{ dim: 'os', op: 'is', values: ['iOS'] }] });
		expect(store.list.at(-1)).toMatchObject({ id, name: 'Mine' });
		logout();
		setSource(source); // logout falls back to the browser demo source
		expect(store.selected).toEqual([]);
		expect(store.list.some((s) => s.id === id)).toBe(false);
	});
});

describe('segments on a screen', () => {
	it('one segment filters every widget it can reach', async () => {
		const { wrapper } = await renderSkin(getSkin('style-1'), { screen: 'channels', period: SEPT });
		useSegmentsStore().toggle('p-mobile');
		await until(wrapper, '.ehs-widget--table[data-filters]');
		const table = wrapper.find('.ehs-widget--table');
		expect(JSON.parse(table.attributes('data-filters'))).toEqual(MOBILE);
		const ref = await source.query({ metrics: ['sessions'], filters: MOBILE, period: SEPT });
		await vi.waitFor(() => expect(Number(wrapper.find('.ehs-widget--table td[data-metric=sessions]').attributes('data-raw'))).toBe(ref.totals.sessions));
		expect(wrapper.find('[data-test=seg-chip-p-mobile]').exists()).toBe(true);
		wrapper.unmount();
	});

	it('two or more segments are compared side by side', async () => {
		const { wrapper } = await renderSkin(getSkin('style-1'), { screen: 'overview', period: SEPT });
		const store = useSegmentsStore();
		store.toggle(ALL_ID);
		store.toggle('p-mobile');
		await until(wrapper, '[data-test=kpi-segments]');
		await until(wrapper, '[data-test=seg-cell]');
		const [all, mobile] = await Promise.all([
			source.query({ metrics: ['users', 'sessions'], period: SEPT }),
			source.query({ metrics: ['users', 'sessions'], filters: MOBILE, period: SEPT }),
		]);

		// KPI tile: one line per segment.
		const kpi = wrapper.find('.ehs-kpi[data-metric=sessions]');
		const lines = kpi.findAll('[data-test=kpi-segments] li');
		expect(lines.map((l) => l.attributes('data-segment'))).toEqual([ALL_ID, 'p-mobile']);
		expect(lines.map((l) => Number(l.attributes('data-raw')))).toEqual([all.totals.sessions, mobile.totals.sessions]);
		expect(lines[0].text()).toContain('All visits');

		// Line chart: one series per segment.
		expect(wrapper.find('.ehs-widget--chart .vchart-stub').attributes('data-series')).toBe('2');

		// Tables: a value per segment in each cell, rows sorted on the first segment.
		const table = wrapper.find('.ehs-widget--table');
		const q = (filters) => source.query({ metrics: ['users', 'sessions'], dimensions: ['browser'], filters, period: SEPT });
		const [byAll, byMobile] = await Promise.all([q([]), q(MOBILE)]);
		const top = byAll.rows[0];
		const firstRow = table.find('tbody tr');
		expect(firstRow.find('td.is-dimension').text()).toBe(top.browser);
		const cells = firstRow.findAll('[data-test=seg-cell]');
		expect(cells).toHaveLength(2); // users, sessions
		const sessionsCell = cells[1].findAll('li').map((l) => Number(l.attributes('data-raw')));
		expect(sessionsCell).toEqual([top.sessions, byMobile.rows.find((r) => r.browser === top.browser)?.sessions]);

		// The device pie cannot show a comparison: it says so and shows all visits.
		const pie = wrapper.find('.ehs-widget--breakdown');
		expect(pie.find('[data-test=not-compared]').exists()).toBe(true);
		wrapper.unmount();
	});

	it('a widget that cannot take the condition keeps its numbers and says so', async () => {
		const skin = normalizeSkin({
			id: 'style-1',
			label: 'Style #1',
			screens: { overview: { widgets: [{ component: 'DataTable', dimensions: ['page'], metrics: ['pageviews', 'exits'] }] } },
		});
		const { wrapper } = await renderSkin(skin, { screen: 'overview', period: SEPT, override: true });
		const before = wrapper.find('td[data-metric=pageviews]').attributes('data-raw');
		// The page report filters by device only: a channel segment cannot reach it.
		useSegmentsStore().toggle('p-seo');
		await until(wrapper, '[data-test=not-filtered]');
		expect(wrapper.find('[data-test=not-filtered]').exists()).toBe(true);
		expect(wrapper.find('td[data-metric=pageviews]').attributes('data-raw')).toBe(before);
		wrapper.unmount();
	});

	it('a KPI strip filters the metrics it can and marks the others', async () => {
		const { wrapper } = await renderSkin(getSkin('style-1'), { screen: 'overview', period: SEPT });
		const raw = (m) => Number(wrapper.find(`.ehs-kpi[data-metric=${m}] .ehs-kpi__value`).attributes('data-raw'));
		const all = await source.query({ metrics: ['sessions', 'bounce_rate'], period: SEPT });
		const seo = await source.query({ metrics: ['sessions'], filters: [{ dim: 'channel', op: 'eq', value: 'SEO' }], period: SEPT });
		// The page report (bounce rate) cannot be filtered by channel; sessions can.
		useSegmentsStore().toggle('p-seo');
		await vi.waitFor(async () => {
			await settle(wrapper);
			expect(raw('sessions')).toBe(seo.totals.sessions);
		});
		expect(raw('bounce_rate')).toBe(all.totals.bounce_rate);
		expect(wrapper.find('.ehs-kpi[data-metric=bounce_rate] [data-test=kpi-not-filtered]').exists()).toBe(true);
		expect(wrapper.find('.ehs-kpi[data-metric=sessions] [data-test=kpi-not-filtered]').exists()).toBe(false);
		expect(wrapper.find('.ehs-widget--kpi [data-test=not-filtered]').exists()).toBe(false);
		wrapper.unmount();
	});

	it('the panel closes on a press outside it, not inside', async () => {
		const { wrapper } = await renderSkin(getSkin('style-1'), { screen: 'channels', period: SEPT, attach: true });
		const panel = () => wrapper.find('[data-test=segment-panel]');
		await wrapper.find('[data-test=segments-toggle]').trigger('click');
		expect(panel().exists()).toBe(true);
		// Inside: opening the builder re-renders the panel, which stays open.
		await wrapper.find('[data-test=seg-new]').trigger('mousedown');
		await wrapper.find('[data-test=seg-new]').trigger('click');
		await wrapper.find('[data-test=seg-name]').trigger('mousedown');
		expect(panel().exists()).toBe(true);
		// Outside: anywhere else on the page.
		await wrapper.find('.ehs-widget').trigger('mousedown');
		expect(panel().exists()).toBe(false);
		// The toggle still toggles.
		await wrapper.find('[data-test=segments-toggle]').trigger('mousedown');
		await wrapper.find('[data-test=segments-toggle]').trigger('click');
		expect(panel().exists()).toBe(true);
		await wrapper.find('[data-test=segments-toggle]').trigger('mousedown');
		await wrapper.find('[data-test=segments-toggle]').trigger('click');
		expect(panel().exists()).toBe(false);
		wrapper.unmount();
	});

	it('the builder makes a segment from the period values and picks it', async () => {
		const { wrapper } = await renderSkin(getSkin('style-1'), { screen: 'channels', period: SEPT });
		await wrapper.find('[data-test=segments-toggle]').trigger('click');
		await wrapper.find('[data-test=seg-new]').trigger('click');
		await wrapper.find('[data-test=seg-name]').setValue('Tablets');
		await wrapper.find('[data-test=seg-dim]').setValue('device');
		await vi.waitFor(async () => {
			await settle(wrapper);
			if (!wrapper.find('[data-test=seg-value-tablet]').exists()) throw new Error('values not loaded');
		});
		// Saving without a value is refused with a message.
		await wrapper.find('[data-test=segment-form]').trigger('submit');
		expect(wrapper.find('[data-test=segment-form] [role=alert]').exists()).toBe(true);
		await wrapper.find('[data-test=seg-value-tablet]').setValue(true);
		await wrapper.find('[data-test=segment-form]').trigger('submit');
		await until(wrapper, '.ehs-widget--table[data-filters]');

		const store = useSegmentsStore();
		const seg = store.list.at(-1);
		expect(seg).toMatchObject({ name: 'Tablets', conditions: [{ dim: 'device', op: 'is', values: ['tablet'] }] });
		expect(store.selected).toEqual([seg.id]);
		expect(wrapper.find(`[data-test=seg-chip-${seg.id}]`).text()).toContain('Tablets');
		const table = wrapper.find('.ehs-widget--table');
		const tablet = [{ dim: 'device', op: 'eq', value: 'tablet' }];
		expect(JSON.parse(table.attributes('data-filters'))).toEqual(tablet);
		const ref = await source.query({ metrics: ['sessions'], filters: tablet, period: SEPT });
		await vi.waitFor(() => expect(Number(wrapper.find('.ehs-widget--table td[data-metric=sessions]').attributes('data-raw'))).toBe(ref.totals.sessions));
		wrapper.unmount();
	});
});
